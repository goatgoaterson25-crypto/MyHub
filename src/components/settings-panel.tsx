import { ProDeveloperPanel } from "./pro-developer-panel";
import { useEffect, useState, useRef } from "react";
import { AI_PROVIDERS, providerById } from "@/lib/ai/providers";
import { DEPLOY_TARGETS } from "@/lib/deploy-targets";
import { useHubStore } from "@/lib/hub-store";
import { runtimeStatus, testGrok } from "@/lib/hub-fns";
import { Button, Field, inputClass } from "./ui";
import { TermuxBridge, isNativeTermuxAvailable } from "@/lib/termux-bridge";

type Section = "connections" | "ai";

const COMMANDS = [
  ["myhub status", "Masked env, auth files, and which CLIs answer."],
  ["myhub new <name>", "Folder under ~/myhub/projects plus a HANDOFF.md stub."],
  ["myhub brief", "Same handoff the project page copies."],
  ["myhub pull", "Clone or update a repo into ~/myhub/projects."],
  ["myhub deploy --vercel", "Preview deploy from the folder. GitHub is optional."],
  ["myhub deploy --cloudflare", "Pages deploy when that flag is on."],
  ["myhub deploy --fly", "Long-running server. Not the frontend default."],
  ["myhub ship", "Production deploy only after secrets are gitignored."],
  ["myhub env", "Print key names and masked values."],
  ["myhub ai grok", "Chat with the handoff as context."],
];

export function SettingsPanel() {
  const [section, setSection] = useState<Section>("connections");
  return (
    <main className="mx-auto max-w-5xl px-4 py-6 md:px-8 md:py-10">
      <p className="font-mono text-xs tracking-widest text-muted uppercase">Setup once</p>
      <h1 className="mt-2 text-3xl font-semibold tracking-tight">Connections and models</h1>
      <div className="mt-4 flex gap-2 overflow-x-auto">
        {(
          [
            ["connections", "Connections"],
            ["ai", "Models"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setSection(id)}
            className={
              section === id
                ? "min-h-11 shrink-0 border-b-2 border-copper px-3 text-sm font-medium"
                : "min-h-11 shrink-0 border-b-2 border-transparent px-3 text-sm text-muted"
            }
          >
            {label}
          </button>
        ))}
      </div>
      <div className="mt-6">
        {section === "connections" ? <Connections /> : null}
        {section === "ai" ? <Models /> : null}
      </div>
    </main>
  );
}

function Connections() {
  const [status, setStatus] = useState<{ xai: boolean; database: boolean } | null>(null);
  useEffect(() => {
    void runtimeStatus({ data: {} })
      .then(setStatus)
      .catch(() => setStatus({ xai: false, database: false }));
  }, []);

  return (
    <div className="grid gap-3">
      <p className="max-w-2xl text-sm text-muted">
        GitHub public repos are readable from here. Everything else stays disconnected until you sign the CLI in on the phone. This page never stores those secrets.
      </p>
      <TermuxConnection />
      {DEPLOY_TARGETS.map((target) => (
        <article key={target.id} className="border border-line p-4">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="font-medium">{target.name}</h2>
            <span className="font-mono text-xs text-muted">{target.required ? "Core" : "Optional"}</span>
          </div>
          <p className="mt-1 text-sm text-muted">{target.role}</p>
          <p className="mt-2 font-mono text-xs text-muted">{target.envKeys.join(" · ")}</p>
          <p className="mt-2 text-sm">
            {target.id === "github"
              ? "Public index is loaded. Private sync uses a token that is forgotten on refresh."
              : "Not connected in this browser."}
          </p>
        </article>
      ))}
      <article className="border border-line p-4">
        <h2 className="font-medium">This server</h2>
        <p className="mt-2 text-sm">Grok key on server: {status ? (status.xai ? "present" : "missing") : "checking"}</p>
        <p className="mt-1 text-sm">
          Database URL on server: {status ? (status.database ? "present" : "not set") : "checking"}
        </p>
        <p className="mt-2 text-sm text-muted">Values are not shown. A missing database is normal in the preview.</p>
      </article>
    </div>
  );
}


function TermuxConnection() {
  const [device, setDevice] = useState<{
    installed: boolean;
    version: string;
    permissionGranted: boolean;
  } | null>(null);
  const [output, setOutput] = useState("");
  const [busy, setBusy] = useState(false);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [command, setCommand] = useState("");

  async function refresh() {
    if (!isNativeTermuxAvailable()) return;
    try {
      setDevice(await TermuxBridge.getStatus());
    } catch {
      setDevice({ installed: false, version: "", permissionGranted: false });
    }
  }

  async function runShell() {
    if (!command.trim() || busy) return;
    setBusy(true);
    try {
      const result = await TermuxBridge.run({ operation: "shell", command });
      setOutput([`$ ${command}`, result.stdout, result.stderr, `Exit code: ${result.exitCode}`].filter(Boolean).join("\n"));
    } catch (error) {
      setOutput(error instanceof Error ? error.message : "Terminal command failed.");
    } finally {
      setBusy(false);
    }
  }


  function clearTerminal() {
    setCommand("");
    setOutput("");
  }

  function startOutputHold() {
    if (holdTimer.current) clearTimeout(holdTimer.current);
    holdTimer.current = setTimeout(() => {
      holdTimer.current = null;
      if (output) void navigator.clipboard?.writeText(output);
    }, 1000);
  }

  function cancelOutputHold() {
    if (holdTimer.current) clearTimeout(holdTimer.current);
    holdTimer.current = null;
  }

  useEffect(() => { void refresh(); }, []);

  return (
    <article className="grid gap-3 border border-line p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-medium">Termux on this phone</h2>
        <span className="font-mono text-xs text-muted">
          {!isNativeTermuxAvailable() ? "Android app required" :
            device === null ? "Checking" :
            device.installed ? `Termux ${device.version}` : "Not installed"}
        </span>
      </div>
      <p className="text-sm text-muted">
        Run approved MyHub CLI operations directly in your phone's Termux workspace.
        Commands are restricted by the native Android bridge.
      </p>
      {isNativeTermuxAvailable() && device?.installed ? (
        <>
          <p className="text-sm">
            RUN_COMMAND permission: {device.permissionGranted ? "Granted" : "Not granted"}
          </p>
          <div className="grid gap-2">
            <Field label="Termux terminal">
              <div className="flex items-stretch gap-2">
                <textarea className={`${inputClass} min-w-0 flex-1`} rows={3}
                  value={command} onChange={(event) => setCommand(event.target.value)}
                  placeholder="Enter a shell command" />
                <Button variant="ghost" disabled={busy}
                  onClick={clearTerminal}>Clear</Button>
              </div>
            </Field>
            <Button disabled={busy || !device.permissionGranted || !command.trim()}
              onClick={() => void runShell()}>Run command</Button>
          </div>
          {!device.permissionGranted ? (
            <p className="text-sm text-muted">
              Grant MyHub the Termux RUN_COMMAND permission in Android app settings.
              External-app access must also be enabled in Termux after setup.
            </p>
          ) : null}
        </>
      ) : (
        <p className="text-sm text-muted">
          Open the installed MyHub Android app on this phone to connect to Termux.
        </p>
      )}
      {output ? (
        <pre
          className="max-h-64 select-text overflow-auto whitespace-pre-wrap break-words border border-line p-3 font-mono text-xs text-green-400"
          onTouchStart={startOutputHold}
          onTouchEnd={cancelOutputHold}
          onTouchMove={cancelOutputHold}
          onTouchCancel={cancelOutputHold}
          onMouseDown={startOutputHold}
          onMouseUp={cancelOutputHold}
          onMouseLeave={cancelOutputHold}
          onContextMenu={(event) => event.preventDefault()}
          title="Hold for one second to copy all output"
        >{output}</pre>
      ) : null}
      <ProDeveloperPanel />
    </article>
  );
}

function Models() {
  const custom = useHubStore((state) => state.customProviders);
  const addCustomProvider = useHubStore((state) => state.addCustomProvider);
  const removeCustomProvider = useHubStore((state) => state.removeCustomProvider);
  const activeProvider = useHubStore((state) => state.activeProvider);
  const setActiveProvider = useHubStore((state) => state.setActiveProvider);
  const activeModel = useHubStore((state) => state.activeModel);
  const setActiveModel = useHubStore((state) => state.setActiveModel);
  const selectedProvider = providerById(activeProvider) ?? providerById("xai")!;
  const [apiKey, setApiKey] = useState("");
  const [keyStatus, setKeyStatus] = useState("");
  const [test, setTest] = useState("");
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState("");
  const [baseUrl, setBaseUrl] = useState("");
  const [envKeyName, setEnvKeyName] = useState("CUSTOM_AI_API_KEY");
  const [models, setModels] = useState("");
  const [vision, setVision] = useState(false);

  async function ping() {
    setBusy(true);
    setTest("");
    try {
      if (isNativeTermuxAvailable()) {
        const result = await TermuxBridge.run({
          operation: "ai-call",
          provider: activeProvider,
          model: activeModel,
          stdin: JSON.stringify({
            messages: [{ role: "user", content: "Reply with exactly: MyHub connected" }],
            max_tokens: 30,
          }),
        });
        if (result.exitCode !== 0) throw new Error(result.stderr || result.stdout || "Provider test failed");
        const parsed = JSON.parse(result.stdout.trim().split("\n").filter(Boolean).at(-1) || "{}");
        setTest(parsed.ok ? `${activeProvider}/${activeModel} connected.` : parsed.error || "Test failed.");
        return;
      }
      if (activeProvider !== "xai") {
        throw new Error("Other providers require the MyHub Android app and Termux.");
      }
      const result = await testGrok({ data: { model: activeModel } });
      setTest(
        result.ok
          ? `${activeModel} answered in ${result.ms} ms.`
          : result.error || "Test failed.",
      );
    } catch (cause) {
      setTest(cause instanceof Error ? cause.message : "Test failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-4">
      <div className="border border-line p-4">
        <Field label="Model used by chat, audit, and fix">
          <select className={inputClass} value={activeProvider} onChange={(event) => {
            const provider = providerById(event.target.value);
            if (!provider) return;
            setActiveProvider(provider.id);
            setActiveModel(provider.models[0] || "");
          }}>
            {AI_PROVIDERS.filter((item) => item.id !== "custom" && item.id !== "ollama" && item.openaiCompatible).map((provider) => <option key={provider.id} value={provider.id}>{provider.name}</option>)}
          </select>
        </Field>
        <Field label="Model">
          <select className={inputClass} value={activeModel} onChange={(event) => setActiveModel(event.target.value)}>
            {selectedProvider.models.map((model) => <option key={model} value={model}>{model}</option>)}
          </select>
        </Field>
        <Button className="mt-3" variant="ghost" disabled={busy} onClick={() => void ping()}>
          {busy ? "Testing" : `Test ${selectedProvider.name}`}
        </Button>
        {test ? <p className="mt-2 text-sm">{test}</p> : null}
        {isNativeTermuxAvailable() ? (
          <div className="mt-3 grid gap-2">
            <Field label={`${selectedProvider.name} API key (saved only in Termux)`}>
              <input className={inputClass} type="password" autoComplete="off" value={apiKey} onChange={(event) => setApiKey(event.target.value)} placeholder="Paste API key" />
            </Field>
            <div className="flex flex-wrap gap-2">
              <Button variant="ghost" disabled={busy || !apiKey.trim()} onClick={async () => {
                setBusy(true); setKeyStatus("");
                try {
                  const result = await TermuxBridge.run({ operation: "keys-set", provider: activeProvider, stdin: apiKey.trim() + "\n" });
                  if (result.exitCode !== 0) throw new Error(result.stderr || "Save failed");
                  setApiKey(""); setKeyStatus(`${selectedProvider.name} key saved on this phone.`);
                } catch (e) { setKeyStatus(e instanceof Error ? e.message : "Save failed"); }
                finally { setBusy(false); }
              }}>Save key to phone</Button>
              <Button variant="quiet" disabled={busy} onClick={async () => {
                setBusy(true); setKeyStatus("");
                try {
                  const result = await TermuxBridge.run({ operation: "keys-remove", provider: activeProvider });
                  if (result.exitCode !== 0) throw new Error(result.stderr || "Remove failed");
                  setKeyStatus("Key removed from this phone.");
                } catch (e) { setKeyStatus(e instanceof Error ? e.message : "Remove failed"); }
                finally { setBusy(false); }
              }}>Remove key</Button>
            </div>
            {keyStatus ? <p className="text-sm">{keyStatus}</p> : null}
          </div>
        ) : <p className="mt-2 text-sm text-muted">Provider keys are stored locally in Termux, never in Vercel.</p>}
      </div>
      <ul className="grid gap-3">
        {AI_PROVIDERS.filter((item) => item.id !== "custom").map((provider) => (
          <li key={provider.id} className="border border-line p-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="font-medium">{provider.name}</h2>
              <span className="font-mono text-xs text-muted">
                {isNativeTermuxAvailable() ? "Phone key storage" : provider.id === "xai" ? "Server fallback" : "Android required"}
              </span>
            </div>
            <p className="mt-1 text-sm text-muted">{provider.note}</p>
            <p className="mt-2 font-mono text-xs text-muted">
              {provider.envKey} · {provider.models.join(", ") || "user models"}
              {provider.supportsVision ? " · vision" : ""}
            </p>
            <a className="mt-2 inline-flex min-h-11 items-center text-sm underline" href={provider.docsUrl}>
              Where to get the key
            </a>
          </li>
        ))}
      </ul>
      <form
        className="grid gap-3 border border-line p-4"
        onSubmit={(event) => {
          event.preventDefault();
          const trimmed = name.trim();
          if (!trimmed || !baseUrl.startsWith("https://")) return;
          addCustomProvider({
            id: `${Date.now()}`,
            name: trimmed,
            baseUrl: baseUrl.trim(),
            envKeyName: envKeyName.trim() || "CUSTOM_AI_API_KEY",
            models: models
              .split(",")
              .map((item) => item.trim())
              .filter(Boolean),
            supportsVision: vision,
          });
          setName("");
          setBaseUrl("");
          setModels("");
          setVision(false);
        }}
      >
        <h2 className="font-medium">Add a future provider</h2>
        <p className="text-sm text-muted">Metadata only. The key name is recorded. The key value is not.</p>
        <Field label="Name">
          <input className={inputClass} value={name} onChange={(event) => setName(event.target.value)} />
        </Field>
        <Field label="Base URL">
          <input
            className={inputClass}
            value={baseUrl}
            placeholder="https://"
            onChange={(event) => setBaseUrl(event.target.value)}
          />
        </Field>
        <Field label="Env key name">
          <input className={inputClass} value={envKeyName} onChange={(event) => setEnvKeyName(event.target.value)} />
        </Field>
        <Field label="Models, comma separated">
          <input className={inputClass} value={models} onChange={(event) => setModels(event.target.value)} />
        </Field>
        <label className="flex min-h-11 items-center gap-3 text-sm">
          <input type="checkbox" className="size-5" checked={vision} onChange={(event) => setVision(event.target.checked)} />
          Vision
        </label>
        <Button type="submit" disabled={!name.trim() || !baseUrl.startsWith("https://")}>
          Save provider
        </Button>
      </form>
      {custom.length ? (
        <ul className="grid gap-2">
          {custom.map((provider) => (
            <li key={provider.id} className="flex items-center justify-between gap-3 border border-line p-4">
              <span>
                <span className="block font-medium">{provider.name}</span>
                <span className="font-mono text-xs text-muted">
                  {provider.envKeyName} · {provider.baseUrl}
                </span>
              </span>
              <Button variant="quiet" onClick={() => removeCustomProvider(provider.id)}>
                Remove
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
