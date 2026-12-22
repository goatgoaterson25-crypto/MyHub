# MyHub Pro Developer Workspace

## Android / Termux setup

The Pro Developer panel uses the Android Termux RUN_COMMAND bridge. Install the small local CLI once from the project root in Termux:

```bash
cd "$HOME/myhub-pro" && bash scripts/install-termux-cli.sh
```

The installer places `myhub` at `~/myhub/bin/myhub`, matching the native Android bridge. It creates `~/myhub/.env` with owner-only permissions if needed. Provider keys are stored only in that file; they are never printed by `keys list` or included in review packets.

## Configure Claude

In MyHub Settings → AI Provider, save the Anthropic key to the phone. The Pro Developer panel defaults to Claude (`anthropic` / `claude-sonnet-4`). You can switch to OpenRouter or another supported provider in the panel. The CLI supports Anthropic Messages and OpenAI-compatible chat-completions endpoints.

## Workflows

- Audit, Fix Last Error, Explain Error, Review Diff, Build Feature, Security: collect tracked source files, redact secrets, and request a provider analysis.
- Ship: run local release checks and request a readiness assessment. It does not push, deploy, or run migrations.
- Claude and Meta AI manual handoff: copy the packet, open the provider website, and paste the provider reply back into the panel.
- Compare Mode: normalize and deduplicate findings from the selected AI, Claude, and Meta AI.
- Patch review: inspect each proposed file patch, approve it explicitly, then apply it with a pre-change snapshot under `.myhub-checkpoints/`. Rollback restores the snapshot or removes a file that did not exist before the patch.

## Safety boundaries

- Packet collection uses `git ls-files`; it does not scrape websites or extract browser cookies/tokens.
- `.env`, key/certificate files, dependencies, build outputs, VCS internals, and checkpoint data are excluded from packets.
- Patches are restricted to safe relative project paths; deletes, renames, and symlink targets are not accepted by the apply UI.
- AI-proposed changes are never applied automatically.
- The Ship workflow validates locally. The Vercel deploy control stays disabled until the Ship checks pass and then requires typing `DEPLOY`; it runs `vercel --prod` and never pushes Git commits. Git push remains user-controlled.

Each workflow writes a job folder under `.myhub-jobs/<job-id>/` containing `packet.md`, `result.md` (after an AI run), and `metadata.json`. Recent job summaries and checkpoint references are kept in local app storage.
