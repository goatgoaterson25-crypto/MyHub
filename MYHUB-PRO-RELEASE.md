# MyHub Pro — Pro Developer Workspace release

This source update completes the Pro Developer workflow layer and repairs its Termux CLI dependency.

## Included

- Claude-first AI command deck with Audit, Fix Last Error, Explain Error, Review Diff, Build Feature, Security, and Ship.
- Termux CLI for private API-key storage, provider status, and Anthropic/OpenAI-compatible AI requests.
- Manual Claude and Meta AI handoff, clipboard/export, reply import, normalized findings, and cross-provider agreement comparison.
- Source packet collection with path exclusions, secret redaction, size limits, and packet preview/export.
- Per-job artifact folders under `.myhub-jobs/`.
- Per-file patch review, explicit approval, checkpoint snapshots, and rollback.
- Ship validation and a separate Vercel deploy action requiring the user to type `DEPLOY`.
- Restricted Android FileProvider paths; no broad external-storage grant.

## Install into an existing checkout

Extract this archive over the existing `~/myhub-pro` checkout. The archive intentionally omits `.git`, `node_modules`, Android Gradle caches, generated build output, and environment files; extracting over the checkout preserves Git history and local-only configuration.

Then run:

```bash
cd "$HOME/myhub-pro"
npm ci
bash scripts/install-termux-cli.sh
npm test
```

The Termux CLI is installed to `~/myhub/bin/myhub`; provider keys remain in `~/myhub/.env` with mode `0600`.

## Validation performed for this archive

- Pro Developer core tests: 6/6 passed.
- Termux CLI key-store tests: 1/1 passed.
- CLI and shell script syntax checks passed.
- Pro Developer TSX syntax transpilation passed.
- `git diff --check` passed.

A full app typecheck/build and Android device-level bridge test could not be completed in this packaging environment because the uploaded archive did not contain complete installable dependency artifacts. Run the commands above after `npm ci` on Termux before pushing. No Git push or deployment has been performed.
