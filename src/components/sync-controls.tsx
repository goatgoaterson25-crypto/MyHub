import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { syncOwner } from "@/lib/hub-fns";
import { useHubStore } from "@/lib/hub-store";
import { getMemoryToken, setMemoryToken } from "@/lib/session-token";
import { ago } from "@/lib/repo";
import { Button, Field, inputClass } from "./ui";

let autoSyncStarted = false;

export function SyncControls() {
  const owner = useHubStore((state) => state.owner);
  const lastSync = useHubStore((state) => state.lastSync);
  const hydrated = useHubStore((state) => state.hydrated);
  const setOwner = useHubStore((state) => state.setOwner);
  const mergeRepos = useHubStore((state) => state.mergeRepos);
  const [draft, setDraft] = useState(owner);
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState<"public" | "private" | null>(null);
  const [message, setMessage] = useState("");
  const [sessionOn, setSessionOn] = useState(false);

  useEffect(() => {
    setDraft(owner);
  }, [owner]);

  useEffect(() => {
    setSessionOn(Boolean(getMemoryToken()));
  }, []);

  useEffect(() => {
    if (!hydrated || lastSync || autoSyncStarted) return;
    autoSyncStarted = true;
    let cancelled = false;
    setBusy("public");
    void syncOwner({ data: { owner, token: null } })
      .then((result) => {
        if (cancelled) return;
        if (result.ok && result.repos.length) {
          mergeRepos(result.repos, result.owner);
          setMessage(`Synced ${result.repos.length} public repositories.`);
        } else if (!result.ok) {
          setMessage(result.error);
        }
      })
      .catch(() => {
        if (!cancelled) setMessage("Using the saved public index. Live sync did not answer.");
      })
      .finally(() => {
        if (!cancelled) setBusy(null);
      });
    return () => {
      cancelled = true;
    };
  }, [hydrated, lastSync, mergeRepos, owner]);

  async function run(withToken: boolean) {
    const nextOwner = draft.trim() || owner;
    setBusy(withToken ? "private" : "public");
    setMessage("");
    try {
      const secret = withToken ? token.trim() : null;
      const result = await syncOwner({ data: { owner: nextOwner, token: secret } });
      if (!result.ok) {
        setMessage(result.error);
        return;
      }
      if (secret) {
        setMemoryToken(secret);
        setSessionOn(true);
        setToken("");
      }
      setOwner(result.owner);
      mergeRepos(result.repos, result.owner);
      setMessage(
        result.mode === "authenticated"
          ? `Synced ${result.repos.length} repositories for ${result.owner}. The token was not saved.`
          : `Synced ${result.repos.length} public repositories.`,
      );
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Sync failed.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="border border-line bg-paper-2 p-4">
      <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_auto_auto] md:items-end">
        <Field label="GitHub owner">
          <input
            className={inputClass}
            value={draft}
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            onChange={(event) => setDraft(event.target.value)}
          />
        </Field>
        <Button variant="ghost" disabled={busy !== null} onClick={() => void run(false)}>
          <RefreshCw className={busy === "public" ? "size-4 animate-spin" : "size-4"} aria-hidden="true" />
          Sync public
        </Button>
        <p className="font-mono text-xs text-muted md:pb-3">
          {lastSync ? `Live ${ago(lastSync)}` : "Public index"}
          {sessionOn ? " · private session on" : ""}
        </p>
      </div>
      <div className="mt-3 grid gap-3 md:grid-cols-[minmax(0,1fr)_auto] md:items-end">
        <Field label="Token for private repos, used once">
          <input
            className={inputClass}
            type="password"
            value={token}
            autoComplete="off"
            placeholder="Not stored"
            onChange={(event) => setToken(event.target.value)}
          />
        </Field>
        <Button variant="primary" disabled={busy !== null || token.trim().length < 20} onClick={() => void run(true)}>
          {busy === "private" ? "Syncing" : "Sync private"}
        </Button>
      </div>
      <p className="mt-2 text-sm text-muted">
        Public repositories load without a token. A token stays in this browser tab only until you refresh, and it is never written into the hub.
      </p>
      {message ? <p className="mt-2 text-sm text-ink">{message}</p> : null}
    </div>
  );
}
