// Emo engine connection store (R0 engine on port 48000 only).
//
// Why this exists: the connection state used to live in the /emo route component, so every
// navigation unmounted it. That reset the status to "Not connected", discarded any in-flight
// inspection result, and let a late-finishing connect() re-save a token the user had just
// disconnected. The state now lives at module level, so it outlives route changes.
// This module never touches port 47831 and cannot send anything except R0 requests.

export const ENGINE_BASE_URL = "http://127.0.0.1:48000";
export const TOKEN_STORAGE_KEY = "myhub-emo-engine-token";
const DEFAULT_RETRY_DELAYS_MS = [400, 1200, 3000];

/**
 * @typedef {{ busy: boolean, result: Record<string, unknown> | null, error: string }} RunState
 * @typedef {{
 *   token: string,
 *   status: "idle" | "connecting" | "connected" | "failed",
 *   detail: string,
 *   error: string,
 *   authFailed: boolean,
 *   run: RunState
 * }} EngineState
 * @typedef {{
 *   task: string, target: string, risk: string, criteria: string[],
 *   budgets: { minutes: number, toolCalls: number }
 * }} InspectionPlan
 */

/** @type {EngineState} */
export const EMO_ENGINE_SERVER_STATE = Object.freeze({
  token: "",
  status: "idle",
  detail: "Not connected",
  error: "",
  authFailed: false,
  run: Object.freeze({ busy: false, result: null, error: "" }),
});

class PairingError extends Error {}

/** @param {unknown} error */
function describe(error) {
  return error instanceof Error ? error.message : String(error);
}

/**
 * @param {{
 *   fetchImpl?: typeof fetch,
 *   storage?: Pick<Storage, "getItem" | "setItem" | "removeItem"> | null,
 *   baseUrl?: string,
 *   retryDelays?: number[],
 *   sleep?: (ms: number) => Promise<void>
 * }} [options]
 */
export function createEngineConnection(options = {}) {
  const fetchImpl = options.fetchImpl ?? ((...args) => fetch(...args));
  const storage = options.storage ?? null;
  const baseUrl = options.baseUrl ?? ENGINE_BASE_URL;
  const retryDelays = options.retryDelays ?? DEFAULT_RETRY_DELAYS_MS;
  const sleep =
    options.sleep ?? ((/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms)));

  /** @type {EngineState} */
  let state = { ...EMO_ENGINE_SERVER_STATE, run: { ...EMO_ENGINE_SERVER_STATE.run } };
  /** @type {Set<() => void>} */
  const listeners = new Set();
  // Bumped by disconnect() and by every new connect(); late results from older generations are dropped.
  let generation = 0;
  // Bumped only by disconnect(); an inspection result is dropped only if the user disconnected meanwhile.
  let session = 0;
  /** @type {{ token: string, promise: Promise<EngineState> } | null} */
  let inflightConnect = null;
  /** @type {AbortController | null} */
  let runController = null;
  /** @type {Promise<void> | null} */
  let runPromise = null;

  /** @param {Partial<EngineState>} patch */
  function emit(patch) {
    state = { ...state, ...patch };
    for (const listener of [...listeners]) listener();
  }

  function readSaved() {
    try {
      return (storage?.getItem(TOKEN_STORAGE_KEY) || "").trim();
    } catch {
      return null;
    }
  }

  /** @param {string} token */
  function persist(token) {
    try {
      storage?.setItem(TOKEN_STORAGE_KEY, token);
    } catch {
      /* storage unavailable: stay connected for this session only */
    }
  }

  /** @param {string} token */
  async function probe(token) {
    const health = await fetchImpl(`${baseUrl}/api/health`, { cache: "no-store" });
    if (!health.ok) throw new Error(`Local engine health check failed: HTTP ${health.status}`);
    const response = await fetchImpl(`${baseUrl}/api/status`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    /** @type {Record<string, unknown>} */
    const data = await response.json().catch(() => ({}));
    const detail = String(data.error || `HTTP ${response.status}`);
    if (response.status === 401) throw new PairingError(detail);
    if (!response.ok) throw new Error(detail);
    return data;
  }

  /** @param {unknown} error */
  function explain(error) {
    const detail = describe(error);
    return error instanceof PairingError || /pairing token/i.test(detail)
      ? `${detail} Check that the token was copied from the currently running Emo engine's pairing file.`
      : `Could not reach the local engine. ${detail} If this is the deployed HTTPS site, the browser may block HTTP loopback access; try the local MyHub development URL on port 8080 or 8081.`;
  }

  /**
   * @param {string} rawToken
   * @param {{ retry?: boolean }} [opts]
   * @returns {Promise<EngineState>}
   */
  function connect(rawToken, opts = {}) {
    const token = String(rawToken ?? "").trim();
    if (!token) return Promise.resolve(state);
    if (inflightConnect && inflightConnect.token === token) return inflightConnect.promise;

    const mine = ++generation;
    emit({ token, status: "connecting", detail: "Connecting...", error: "", authFailed: false });

    const promise = (async () => {
      for (let attempt = 0; ; attempt++) {
        try {
          const data = await probe(token);
          if (mine !== generation) return state;
          persist(token);
          emit({
            status: "connected",
            detail: `Connected · ${String(data.engine || "Emo engine")} · ${String(data.node || "")}`,
            error: "",
            authFailed: false,
          });
          return state;
        } catch (error) {
          if (mine !== generation) return state;
          const pairing = error instanceof PairingError;
          if (!pairing && opts.retry && attempt < retryDelays.length) {
            emit({ detail: `Reconnecting (${attempt + 1}/${retryDelays.length})...` });
            await sleep(retryDelays[attempt]);
            if (mine !== generation) return state;
            continue;
          }
          emit({
            status: "failed",
            detail: "Connection failed",
            error: explain(error),
            authFailed: pairing,
          });
          return state;
        }
      }
    })().finally(() => {
      if (inflightConnect && inflightConnect.promise === promise) inflightConnect = null;
    });
    inflightConnect = { token, promise };
    return promise;
  }

  /** Called when /emo mounts. A live connection is left untouched, so navigating back never flickers. */
  function restore() {
    if (state.status === "connected") return Promise.resolve(state);
    if (inflightConnect) return inflightConnect.promise;
    const saved = readSaved();
    if (saved === null) {
      emit({ detail: "Browser storage unavailable" });
      return Promise.resolve(state);
    }
    if (!saved) return Promise.resolve(state);
    // A token the engine already rejected is not retried on every navigation.
    if (state.status === "failed" && state.authFailed && state.token === saved)
      return Promise.resolve(state);
    return connect(saved, { retry: true });
  }

  function disconnect() {
    generation++;
    session++;
    inflightConnect = null;
    runController?.abort();
    runController = null;
    runPromise = null;
    try {
      storage?.removeItem(TOKEN_STORAGE_KEY);
    } catch {
      /* ignore */
    }
    state = { ...EMO_ENGINE_SERVER_STATE, run: { ...EMO_ENGINE_SERVER_STATE.run } };
    for (const listener of [...listeners]) listener();
  }

  /**
   * R0 inspection. The request is deliberately NOT tied to the component lifecycle: leaving /emo
   * does not abort it, and the result is kept here for the next mount. Only disconnect() cancels it.
   * @param {InspectionPlan} plan
   * @param {string} [fallbackToken]
   */
  function run(plan, fallbackToken = "") {
    if (plan.risk !== "R0") {
      emit({
        run: {
          busy: false,
          result: null,
          error: "Only R0 read-only plans can execute. R1–R3 are currently disabled.",
        },
      });
      return Promise.resolve();
    }
    const token = (state.token || fallbackToken).trim();
    if (!token) return Promise.resolve();
    if (state.run.busy && runPromise) return runPromise;

    const mine = session;
    const controller = new AbortController();
    runController = controller;
    emit({ run: { busy: true, result: null, error: "" } });

    const promise = (async () => {
      try {
        const response = await fetchImpl(`${baseUrl}/api/emo/run`, {
          method: "POST",
          headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            task: plan.task,
            target: plan.target,
            criteria: plan.criteria,
            budgets: { minutes: plan.budgets.minutes, toolCalls: plan.budgets.toolCalls },
            permission: "R0",
          }),
          signal: controller.signal,
        });
        /** @type {Record<string, unknown>} */
        const data = await response.json();
        if (!response.ok) throw new Error(String(data.error || `HTTP ${response.status}`));
        if (mine !== session) return;
        emit({
          detail: "Connected · last inspection completed",
          run: { busy: false, result: data, error: "" },
        });
      } catch (error) {
        if (mine !== session) return;
        emit({
          run: {
            busy: false,
            result: null,
            error:
              error instanceof Error
                ? error.message
                : "The R0 inspection failed. Check the local engine and browser permissions.",
          },
        });
      } finally {
        if (runController === controller) {
          runController = null;
          runPromise = null;
        }
      }
    })();
    runPromise = promise;
    return promise;
  }

  return {
    getState: () => state,
    /** @param {() => void} listener */
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getSavedToken: () => readSaved() || "",
    connect,
    restore,
    disconnect,
    run,
  };
}

/** @type {ReturnType<typeof createEngineConnection> | null} */
let shared = null;

/** One store per browser page load; survives client-side route changes. */
export function getEmoEngine() {
  if (!shared) {
    /** @type {Storage | null} */
    let storage = null;
    try {
      storage = typeof localStorage === "undefined" ? null : localStorage;
    } catch {
      storage = null;
    }
    shared = createEngineConnection({ storage });
  }
  return shared;
}
