# MyHub Pro — Cursor Handoff v2 COMPLETE
## Build this exactly. Do not ask clarifying questions. Ship it.

You are building **MyHub Pro**: a self-hosted GitHub replacement + pro developer dream flow for a phone-first developer who works in Termux and Cursor.

**Core stack:** GitHub + Neon + Vercel + Termux
**AI layer:** ALL providers, extensible for future providers
**Optional integrations:** Supabase, Cloudflare, Fly.io — included, not required
**Goal:** Idea -> AI/Cursor builds -> Termux pushes -> Vercel deploys -> Neon branches. Setup once, never re-enter keys/auth again. Any AI can resume any unfinished project from HANDOFF.md alone.

---

## 1. Paste This Into Cursor First

```
Build MyHub Pro from MYHUB_CURSOR_HANDOFF.md in this repo.
Follow stack, file structure, data model, AI provider registry, and build order exactly.
Clean professional UI, no emojis, no fake/mock data in production paths.
Never commit .env or secrets. Use .env.example only.
Start Phase 1, then 2, then 3, then 4. Verify pnpm build after each phase.
```

Put this file at repo root as `MYHUB_CURSOR_HANDOFF.md`, open in Cursor, paste prompt in Composer/Agent.

---

## 2. Stack — Locked

- Next.js 15 App Router, TypeScript, Tailwind, shadcn/ui, lucide-react only, no emojis
- Neon Postgres via Drizzle + @neondatabase/serverless (primary DB)
- NextAuth GitHub provider for MyHub login
- Octokit for GitHub, Vercel REST API, Neon API
- Zod env/input validation, pnpm
- Termux: Bash + Node CLI `myhub` in ~/myhub/, persistent .env chmod 600

Optional, behind feature flags: Supabase, Cloudflare, Fly.io, Forgejo (self-hosted git). Do not make them required for core ship flow.

---

## 3. AI OPTIONS — ALL OF THEM + FUTURE-PROOF

### 3.1 Provider Registry — Extensible By Design
Cursor must build `src/lib/ai/providers.ts` as a registry. Adding a new AI = one entry, no UI rewrite.

```ts
type AIProvider = {
  id: string;              // 'openai'
  name: string;            // 'OpenAI / ChatGPT'
  envKey: string;          // 'OPENAI_API_KEY'
  baseUrl: string;
  models: string[];        // default models, user can override
  authType: 'api_key';     // AI providers have NO device-code auth, paste key in Termux .env
  docsUrl: string;         // where to get key
  supportsVision: boolean; // screenshot fix-it
  supportsStreaming: boolean;
  openaiCompatible: boolean;
}
```

### 3.2 Providers To Include Day One

| Provider | Env Key | Models (defaults) | Vision | Notes |
|---|---|---|---|---|
| OpenAI / ChatGPT | OPENAI_API_KEY | gpt-4o, gpt-4o-mini, o1 | Yes | Screenshot debugging, code |
| Anthropic / Claude | ANTHROPIC_API_KEY | claude-sonnet-4, claude-opus-4 | Yes | Long context, Cursor alternative |
| Google / Gemini | GEMINI_API_KEY | gemini-2.0-flash, gemini-1.5-pro | Yes | Free tier, oversight key user asked for |
| OpenRouter | OPENROUTER_API_KEY | openrouter/auto + any model | Depends | One key, 200+ models, fallback router |
| Groq | GROQ_API_KEY | llama-3.3-70b, mixtral | No | Fastest inference |
| xAI / Grok | XAI_API_KEY | grok-2, grok-beta | Yes | Real-time |
| Mistral | MISTRAL_API_KEY | mistral-large, codestral | No | Code specialist Codestral |
| DeepSeek | DEEPSEEK_API_KEY | deepseek-chat, deepseek-coder | No | Cheap, strong code |
| Cohere | COHERE_API_KEY | command-r-plus | No | RAG / embeddings |
| Perplexity | PERPLEXITY_API_KEY | sonar-pro | No | Search-grounded answers |
| Together AI | TOGETHER_API_KEY | meta-llama/Llama-3.3-70B | No | Open models hosted |
| Fireworks | FIREWORKS_API_KEY | llama-v3p3-70b | No | Fast open models |
| Meta Llama API | LLAMA_API_KEY | llama-4 | Yes | When available, registry-ready |
| Ollama / Local | OLLAMA_BASE_URL | llama3, codellama, qwen2.5-coder | Depends | Local/offline, no key, http://localhost:11434 |
| Custom / Future | CUSTOM_AI_API_KEY + CUSTOM_AI_BASE_URL | user-defined | Configurable | Any OpenAI-compatible endpoint |

**Potential new ones:** Registry must allow user to add custom provider in UI: name, base URL, env key name, model list, vision toggle. Store in DB `ai_providers` table, key encrypted. No code change needed for new AI launch.

### 3.3 AI Features In MyHub
- **AI Chat per project:** Pick provider + model, chat with full project context auto-injected (README, file tree, HANDOFF.md, recent errors, deploy logs). User never re-explains repo.
- **Screenshot Fix-It:** Upload/paste screenshot of error/broken UI -> vision model (OpenAI/Claude/Gemini/Grok) diagnoses -> proposes fix -> apply diff or generate Cursor prompt. This was core request.
- **Auto-Detect Error:** Paste terminal/deploy log or connect Vercel logs -> AI detects root cause, file, line, fix steps.
- **Handoff Generator:** One click -> HANDOFF.md with project state, stack, env keys present (masked names only), TODOs, errors, next steps. Any AI (Cursor/Claude/ChatGPT/Gemini/new AI) resumes from this alone.
- **Brief Generator:** `myhub brief` in Termux + UI button, same output.
- **Model Router:** If primary provider fails / rate limited, fallback via OpenRouter. Show cost/latency per provider.
- **Key Oversight:** Settings/AI page shows each provider: connected/missing, masked key, last used, test connection button. Gemini key oversight explicitly requested — same for all.

Rule: AI keys live in Termux ~/myhub/.env and encrypted in Neon. Never in git, never full key in UI/logs/screenshots. Mask always.

---

## 4. EVERYTHING ELSE FROM CONVERSATION — INCLUDED

### 4.1 Core Integrations
**GitHub:** gh device-code auth in Termux, Octokit repos/PRs/issues, push/pull, create repo. Works without GitHub too — local ~/myhub/projects/ is source of truth.
**Neon:** Primary Postgres, branch per Vercel preview, Drizzle migrations, SQL runner, masked connection strings.
**Vercel:** vercel login in Termux, deploy preview/prod without GitHub (`vercel deploy` from folder), env sync, logs, domains.
**Termux:** Permanent setup, ~/myhub/.env auto-loaded in .bashrc, auth tokens in ~/.config survive close/reboot, myhub CLI, backup, status, env masked.

### 4.2 Optional Integrations (include, feature-flagged)
**Supabase:** SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY. Auth, storage, realtime, tables UI. User interrupted to add Supabase — keep it as option alongside Neon. Project can use Neon, Supabase, or both.
**Cloudflare:** CLOUDFLARE_API_TOKEN, wrangler login, Pages deploy alternative to Vercel, Workers, R2, D1. `myhub deploy --cloudflare`
**Fly.io:** flyctl auth login, backend/full-stack containers, WebSockets, 24/7 servers. `myhub deploy --fly`. Explain in UI: Vercel=frontend, Neon/Supabase=database, Fly.io=server.
**Forgejo / Self-Hosted Git:** Option to self-host git (Forgejo/Gitea) on VPS/Pi/phone, no GitHub/GitLab required. MyHub UI talks to Forgejo API same as GitHub.
**Railway / Render / Netlify:** Registry-style deploy providers, same pattern as Vercel/Fly. Add via config, not rewrite.

### 4.3 Phone / APK / SDK Builder
- **Pull repos from phone:** Termux `myhub pull` + UI import from ~/myhub/projects/, Files app via termux-setup-storage, zip upload.
- **APK Builder:** Capacitor + Bubblewrap (TWA) flows. MyHub page: select web project -> generate Android project -> build instructions for Termux/Android Studio -> signed APK/AAB download. Include SDK version picker, app icon, package name, permissions checklist.
- **Install on device:** ADB / direct APK install guide, Termux commands.
- Rule: Apps from this system cannot take user photo/file uploads in artifact preview — do not promise that in MyHub UI copy. APK native build is separate.

### 4.4 Ship Flow — Fresh Project To Launched, Painless
7-step ship run Cursor must implement as UI wizard + CLI:
1. Setup (auth/keys once)
2. Resume/Scan/Brief/Handoff (scan project, generate HANDOFF.md)
3. Finish (AI/Cursor builds remaining TODOs)
4. Database (Neon/Supabase tables + migrations)
5. Deploy (Vercel default, Cloudflare/Fly optional, from Termux, no GitHub required)
6. Verify (live URL check, logs, screenshot)
7. Release (git tag, GitHub push safe/redacted, production deploy)

First ships: chatwithme first, JAILBREAK second, MyHub dogfoods itself third.

### 4.5 Safety / Pro Rules
- Never push real keys to GitHub. .gitignore .env, redacted export, .env.example only.
- Clean UI, no emojis, professional, human/developer-friendly.
- Setup once, never re-enter keys/auth.
- Unfinished projects resumable by different AI via handoff.
- 10x developer approach: automate repetitive, one command ship, sensible defaults, no config hell.

---

## 5. Dream Flow

PHONE Termux -> CURSOR Desktop -> CLOUD
myhub new -> Cursor reads HANDOFF.md -> builds with any AI provider
myhub push -> GitHub
myhub deploy -> Vercel Preview + Neon branch
myhub ship -> Vercel Production + Neon main + GitHub release

AI can be swapped mid-project: start Claude, continue Gemini, finish Cursor — handoff carries context.

---

## 6. Data Model Additions

users, projects, deployments, databases, env_vars, handoffs (as v1) PLUS:
ai_providers: id, user_id, provider_id, name, base_url, env_key_name, models_json, supports_vision, is_custom, created_at
ai_chats: id, project_id, provider_id, model, messages_json, created_at
ai_keys: id, user_id, provider_id, key_encrypted, last_tested_at, status
integrations: id, project_id, type (github|neon|vercel|supabase|cloudflare|fly|forgejo), config_json, status
apk_builds: id, project_id, package_name, version, sdk_version, status, artifact_url, created_at

Encrypt all secrets with ENCRYPTION_KEY. Mask in API responses.

---

## 7. Env Vars — Complete .env.example

```bash
NEXTAUTH_URL=http://localhost:3000
NEXTAUTH_SECRET=
ENCRYPTION_KEY=
# GitHub
GITHUB_TOKEN=
GITHUB_CLIENT_ID=
GITHUB_CLIENT_SECRET=
# Neon
DATABASE_URL=
DATABASE_URL_UNPOOLED=
NEON_API_KEY=
NEON_PROJECT_ID=
# Vercel
VERCEL_TOKEN=
VERCEL_TEAM_ID=
# Supabase (optional)
SUPABASE_URL=
SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=
# Cloudflare (optional)
CLOUDFLARE_API_TOKEN=
CLOUDFLARE_ACCOUNT_ID=
# Fly.io (optional)
FLY_API_TOKEN=
# AI — all providers, paste in Termux only
OPENAI_API_KEY=
ANTHROPIC_API_KEY=
GEMINI_API_KEY=
OPENROUTER_API_KEY=
GROQ_API_KEY=
XAI_API_KEY=
MISTRAL_API_KEY=
DEEPSEEK_API_KEY=
COHERE_API_KEY=
PERPLEXITY_API_KEY=
TOGETHER_API_KEY=
FIREWORKS_API_KEY=
LLAMA_API_KEY=
OLLAMA_BASE_URL=http://localhost:11434
CUSTOM_AI_API_KEY=
CUSTOM_AI_BASE_URL=
CUSTOM_AI_MODEL=
```

---

## 8. UI Pages

/ Dashboard, /projects, /projects/[slug] overview/deploy/database/env/handoff
/projects/[slug]/ai — chat, provider/model picker, screenshot upload, log analyzer
/settings/connections — GitHub/Neon/Vercel/Supabase/Cloudflare/Fly status + reconnect
/settings/ai — all AI providers, masked keys, test connection, add custom/future provider
/settings/termux — setup.sh download, device-code auth guide, myhub CLI commands
/projects/[slug]/apk — Capacitor/Bubblewrap builder, SDK picker, build history

No emojis, lucide icons, dark sidebar, Inter, shadcn.

---

## 9. Termux CLI — Complete

myhub status | new <name> | brief | push | deploy [--vercel|--cloudflare|--fly] | ship
myhub env (masked) | backup | pull | ai <provider> | fix (screenshot/log) | apk

setup.sh: pkg git/node/python, npm wrangler/vercel/supabase, flyctl, gh, prompts for ALL keys above (hidden, Enter to skip), auth logins gh/wrangler/vercel/flyctl/supabase, .bashrc auto-load idempotent, chmod 600 .env, .gitignore.

Auth reality: GitHub/Vercel/Cloudflare/Fly/Supabase CLI = browser/device auth in Termux, token in ~/.config permanent. AI/Neon API keys = paste into .env in Termux, no device code exists for them.

---

## 10. Build Order

Phase 1 Foundation: Next/Tailwind/shadcn, Neon/Drizzle, GitHub auth, Projects CRUD
Phase 2 Dream Flow: Vercel + Neon branching, Env sync, Handoff generator
Phase 3 AI Layer: Provider registry all providers above, AI chat with project context, screenshot fix-it, auto-detect error, custom provider
Phase 4 Termux + Optional: setup.sh, myhub CLI, Supabase/Cloudflare/Fly integrations, APK builder, Forgejo option

pnpm build clean after each phase.

---

## 11. Acceptance

- Build passes, Vercel prod live, GitHub login + real repos
- Create project -> GitHub + Neon + Vercel linked
- All AI providers listed in Settings/AI, test connection works, custom provider can be added
- Screenshot fix-it + log auto-detect work with vision provider
- myhub status/deploy/ship from Termux, persistence after close/reopen
- Supabase/Cloudflare/Fly optional toggles work or show clear not-connected state
- APK builder generates Capacitor/Bubblewrap project
- Handoff resumes in different AI without re-explaining
- No .env in git history, no full secrets in UI/logs, no emojis

Cursor: build it all. Core first, AI registry extensible, optional integrations flagged, ship chatwithme then JAILBREAK.
