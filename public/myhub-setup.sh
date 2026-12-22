#!/data/data/com.termux/files/usr/bin/bash
# MyHub Pro — one-time Termux setup.
# Keys are written only to ~/myhub/.env with mode 600. Nothing is committed.
set -eu

pkg update -y
pkg install -y git nodejs python

mkdir -p "$HOME/myhub/projects" "$HOME/.config"
ENV_FILE="$HOME/myhub/.env"
touch "$ENV_FILE"
chmod 600 "$ENV_FILE"

upsert() {
  key="$1"
  value="$2"
  if grep -q "^${key}=" "$ENV_FILE"; then
    return 0
  fi
  printf '%s=%s\n' "$key" "$value" >> "$ENV_FILE"
}

prompt_secret() {
  key="$1"
  printf '%s (hidden, Enter to skip): ' "$key"
  stty -echo
  IFS= read -r value || value=""
  stty echo
  printf '\n'
  if [ -n "$value" ]; then
    upsert "$key" "$value"
  fi
}

for key in \
  GITHUB_TOKEN NEON_API_KEY VERCEL_TOKEN \
  SUPABASE_URL SUPABASE_ANON_KEY SUPABASE_SERVICE_ROLE_KEY \
  CLOUDFLARE_API_TOKEN CLOUDFLARE_ACCOUNT_ID FLY_API_TOKEN \
  OPENAI_API_KEY ANTHROPIC_API_KEY GEMINI_API_KEY OPENROUTER_API_KEY \
  GROQ_API_KEY XAI_API_KEY MISTRAL_API_KEY DEEPSEEK_API_KEY \
  COHERE_API_KEY PERPLEXITY_API_KEY TOGETHER_API_KEY FIREWORKS_API_KEY \
  LLAMA_API_KEY CUSTOM_AI_API_KEY CUSTOM_AI_BASE_URL CUSTOM_AI_MODEL
do
  prompt_secret "$key"
done

upsert OLLAMA_BASE_URL "http://127.0.0.1:11434"

MARK='# myhub env'
if ! grep -q "$MARK" "$HOME/.bashrc" 2>/dev/null; then
  printf '\n%s\nset -a\n[ -f "$HOME/myhub/.env" ] && . "$HOME/myhub/.env"\nset +a\n' "$MARK" >> "$HOME/.bashrc"
fi

if [ ! -f "$HOME/myhub/.gitignore" ]; then
  printf '.env\n' > "$HOME/myhub/.gitignore"
fi

if [ -f "$HOME/myhub-pro/scripts/myhub-cli.mjs" ]; then
  bash "$HOME/myhub-pro/scripts/install-termux-cli.sh"
else
  echo "After placing the MyHub Pro project in ~/myhub-pro, run: bash ~/myhub-pro/scripts/install-termux-cli.sh"
fi

echo "MyHub env is ready at ~/myhub/.env"
echo "Next, in this Termux session: gh auth login"
echo "Then: npx vercel login"
echo "Optional: npx wrangler login && flyctl auth login && npx supabase login"
