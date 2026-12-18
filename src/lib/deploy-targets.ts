export type DeployTarget = {
  id: string;
  name: string;
  role: string;
  envKeys: string[];
  required: boolean;
  command: string;
};

export const DEPLOY_TARGETS: DeployTarget[] = [
  {
    id: "github",
    name: "GitHub",
    role: "Source of truth for these repos. Local folders still work without it.",
    envKeys: ["GITHUB_TOKEN"],
    required: true,
    command: "gh auth login",
  },
  {
    id: "neon",
    name: "Neon",
    role: "Primary Postgres. Branch per preview when the CLI is signed in.",
    envKeys: ["DATABASE_URL", "NEON_API_KEY"],
    required: false,
    command: "neonctl",
  },
  {
    id: "vercel",
    name: "Vercel",
    role: "Default web deploy from the project folder. No GitHub required.",
    envKeys: ["VERCEL_TOKEN"],
    required: true,
    command: "npx vercel deploy",
  },
  {
    id: "supabase",
    name: "Supabase",
    role: "Optional auth, storage, and tables beside Neon.",
    envKeys: ["SUPABASE_URL", "SUPABASE_ANON_KEY"],
    required: false,
    command: "npx supabase login",
  },
  {
    id: "cloudflare",
    name: "Cloudflare",
    role: "Optional Pages, Workers, R2, and D1.",
    envKeys: ["CLOUDFLARE_API_TOKEN"],
    required: false,
    command: "npx wrangler login",
  },
  {
    id: "fly",
    name: "Fly.io",
    role: "Optional long-running server. Vercel is the frontend.",
    envKeys: ["FLY_API_TOKEN"],
    required: false,
    command: "flyctl auth login",
  },
  {
    id: "forgejo",
    name: "Forgejo",
    role: "Optional self-hosted git. Same flow as GitHub, different host.",
    envKeys: ["FORGEJO_TOKEN"],
    required: false,
    command: "forgejo",
  },
];
