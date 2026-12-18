import type { Project } from "./types";
import { SHIP_STEPS } from "./types";
import { hostOf, isLive } from "./repo";

export function buildHandoff(project: Project): string {
  const findings =
    project.audit?.findings
      .map((item) => `- [${item.severity}] ${item.title}\n  Fix: ${item.fix}`)
      .join("\n") || "- Audit has not been run.";
  const todos =
    project.todos.map((item) => `- [${item.done ? "x" : " "}] ${item.text}`).join("\n") ||
    "- none yet";
  const files = project.signals?.files.join(", ") || "not loaded — run an audit";
  const issues =
    project.signals?.issues.map((issue) => `- #${issue.number} ${issue.title}`).join("\n") ||
    (project.openIssues ? `- ${project.openIssues} open (titles not loaded)` : "- none");
  const optional = [
    project.flags.supabase ? "Supabase" : null,
    project.flags.cloudflare ? "Cloudflare" : null,
    project.flags.fly ? "Fly.io" : null,
    project.flags.forgejo ? "Forgejo" : null,
  ]
    .filter(Boolean)
    .join(", ");

  return `# HANDOFF — ${project.name}

Any model can resume this project from this file alone. Do not rebuild it.

## State
- Repo: ${project.fullName}
- URL: ${project.htmlUrl}
- Branch: ${project.defaultBranch}
- Language: ${project.language || "unknown"}
- Last push: ${project.pushedAt}
- Visibility: ${project.visibility}
- Open issues: ${project.openIssues}
- Live URL: ${isLive(project) ? project.homepage : "none"}
- Status in MyHub: ${project.status}
- Description: ${project.description || "none on GitHub"}

## Stack signals
- Root: ${files}
- Languages: ${project.signals?.languages.join(", ") || project.language || "unknown"}
- Archive size: ${project.sizeKb} KB

## Env key names
Names only. Values stay in Termux ~/myhub/.env and must never be committed.
- GITHUB_TOKEN
- DATABASE_URL
- NEON_API_KEY
- VERCEL_TOKEN
- XAI_API_KEY
${optional ? `- Optional for this project: ${optional}` : "- No optional integrations flagged"}

## Open issues
${issues}

## Notes
${project.notes || "none"}
${project.handoffExtra ? `\n${project.handoffExtra}` : ""}

## TODOs
${todos}

## Audit
${project.audit?.summary || "Not run."}

${findings}

## Next
${SHIP_STEPS.map((step, index) => `${index + 1}. ${step.label}${project.ship[step.id] ? " (checked)" : ""} — ${step.detail}`).join("\n")}

## Rules
- Finish ${project.name} in place.
- Never commit .env or print a full key.
- Deploy from the repo folder. GitHub is optional for Vercel.
`;
}

export function cloneCommands(project: Project, target: "vercel" | "cloudflare" | "fly"): string {
  const deploy =
    target === "vercel"
      ? "npx vercel deploy"
      : target === "cloudflare"
        ? "npx wrangler pages deploy ."
        : "flyctl deploy";
  return [
    "mkdir -p ~/myhub/projects && cd ~/myhub/projects",
    `git clone ${project.htmlUrl}.git "${project.name}" || (cd "${project.name}" && git pull)`,
    `cd "${project.name}"`,
    deploy,
  ].join("\n");
}

export function apkPlan(project: Project): string {
  const live = isLive(project) ? project.homepage : "https://YOUR_DOMAIN";
  return [
    `# Android plan — ${project.name}`,
    `# package ${project.apk.packageName}  version ${project.apk.version}  targetSdk ${project.apk.sdk}`,
    "# Build this on device. This page does not accept photo or file uploads.",
    "",
    "cd ~/myhub/projects",
    `git clone ${project.htmlUrl}.git "${project.name}" || true`,
    `cd "${project.name}"`,
    "npm install @capacitor/core @capacitor/cli @capacitor/android",
    `npx cap init "${project.name}" ${project.apk.packageName} --web-dir dist`,
    "npx cap add android",
    `npx cap sync`,
    `cd android && ./gradlew assembleRelease`,
    "",
    "# Trusted Web Activity, after the site is on HTTPS:",
    `bubblewrap init --manifest ${live}/manifest.webmanifest`,
    "bubblewrap build",
    "adb install -r app-release.apk",
    "",
    `# Live host today: ${hostOf(project.homepage) || "none"}`,
  ].join("\n");
}
