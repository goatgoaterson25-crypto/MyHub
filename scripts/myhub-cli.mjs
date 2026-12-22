#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';

const HOME = os.homedir();
const ENV_FILE = path.join(HOME, 'myhub', '.env');
const PROVIDERS = {
  openai: ['OPENAI_API_KEY', 'https://api.openai.com/v1/chat/completions', 'openai'],
  anthropic: ['ANTHROPIC_API_KEY', 'https://api.anthropic.com/v1/messages', 'anthropic'],
  gemini: ['GEMINI_API_KEY', 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', 'openai'],
  openrouter: ['OPENROUTER_API_KEY', 'https://openrouter.ai/api/v1/chat/completions', 'openai'],
  groq: ['GROQ_API_KEY', 'https://api.groq.com/openai/v1/chat/completions', 'openai'],
  xai: ['XAI_API_KEY', 'https://api.x.ai/v1/chat/completions', 'openai'],
  mistral: ['MISTRAL_API_KEY', 'https://api.mistral.ai/v1/chat/completions', 'openai'],
  deepseek: ['DEEPSEEK_API_KEY', 'https://api.deepseek.com/v1/chat/completions', 'openai'],
  cohere: ['COHERE_API_KEY', 'https://api.cohere.com/compatibility/v1/chat/completions', 'openai'],
  perplexity: ['PERPLEXITY_API_KEY', 'https://api.perplexity.ai/chat/completions', 'openai'],
  together: ['TOGETHER_API_KEY', 'https://api.together.xyz/v1/chat/completions', 'openai'],
  fireworks: ['FIREWORKS_API_KEY', 'https://api.fireworks.ai/inference/v1/chat/completions', 'openai'],
  llama: ['LLAMA_API_KEY', 'https://api.llama.com/compat/v1/chat/completions', 'openai'],
};

function parseEnv(source) {
  const values = {};
  for (const line of source.split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z][A-Z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!match) continue;
    let value = match[2];
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
    values[match[1]] = value;
  }
  return values;
}

async function readEnv() {
  try { return parseEnv(await fs.readFile(ENV_FILE, 'utf8')); }
  catch (error) { if (error.code === 'ENOENT') return {}; throw error; }
}

async function updateEnv(key, value, remove = false) {
  await fs.mkdir(path.dirname(ENV_FILE), { recursive: true, mode: 0o700 });
  let source = '';
  try { source = await fs.readFile(ENV_FILE, 'utf8'); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  const lines = source.split(/\r?\n/);
  const next = [];
  let replaced = false;
  for (const line of lines) {
    if (new RegExp(`^\\s*${key}\\s*=`).test(line)) {
      if (!replaced && !remove) next.push(`${key}=${String(value).replace(/[\r\n]/g, '')}`);
      replaced = true;
    } else if (line) next.push(line);
  }
  if (!replaced && !remove) next.push(`${key}=${String(value).replace(/[\r\n]/g, '')}`);
  const temp = `${ENV_FILE}.${process.pid}.tmp`;
  await fs.writeFile(temp, next.length ? `${next.join('\n')}\n` : '', { mode: 0o600, flag: 'wx' });
  await fs.rename(temp, ENV_FILE);
  await fs.chmod(ENV_FILE, 0o600);
}

async function stdinText() {
  let value = '';
  for await (const chunk of process.stdin) value += chunk;
  return value;
}

function output(value, code = 0) {
  process.stdout.write(`${JSON.stringify(value)}\n`);
  process.exitCode = code;
}

const [command, arg1, arg2] = process.argv.slice(2);
try {
  if (command === 'keys' && arg1 === 'list') {
    const values = await readEnv();
    output({ ok: true, providers: Object.entries(PROVIDERS).filter(([, [key]]) => Boolean(values[key])).map(([id]) => id) });
  } else if (command === 'keys' && (arg1 === 'set' || arg1 === 'remove')) {
    if (!PROVIDERS[arg2]) throw new Error('Unsupported provider.');
    if (arg1 === 'set') {
      const secret = (await stdinText()).trim();
      if (!secret || secret.length > 8192 || /[\r\n]/.test(secret)) throw new Error('Invalid API key input.');
      await updateEnv(PROVIDERS[arg2][0], secret);
    } else await updateEnv(PROVIDERS[arg2][0], '', true);
    output({ ok: true, provider: arg2, configured: arg1 === 'set' });
  } else if (command === 'ai-call') {
    if (!PROVIDERS[arg1]) throw new Error('Unsupported provider.');
    const model = String(arg2 || '');
    if (!model || model.length > 180) throw new Error('Invalid model.');
    let input;
    try { input = JSON.parse(await stdinText()); } catch { throw new Error('Input must be valid JSON.'); }
    if (!Array.isArray(input.messages) || !input.messages.length || input.messages.length > 40) throw new Error('Provide 1–40 chat messages.');
    const [keyName, endpoint, kind] = PROVIDERS[arg1];
    const secret = (await readEnv())[keyName];
    if (!secret) throw new Error(`No ${arg1} API key is saved on this phone.`);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 110000);
    try {
      const headers = { 'content-type': 'application/json', authorization: `Bearer ${secret}` };
      let body;
      if (kind === 'anthropic') {
        delete headers.authorization;
        headers['x-api-key'] = secret;
        headers['anthropic-version'] = '2023-06-01';
        const messages = input.messages.filter((m) => m.role !== 'system');
        const system = input.messages.filter((m) => m.role === 'system').map((m) => String(m.content)).join('\n\n');
        body = { model, max_tokens: Math.min(Number(input.max_tokens) || 4096, 8192), messages, ...(system ? { system } : {}) };
      } else body = { model, messages: input.messages, max_tokens: Math.min(Number(input.max_tokens) || 4096, 8192), temperature: 0.1 };
      const response = await fetch(endpoint, { method: 'POST', headers, body: JSON.stringify(body), signal: controller.signal });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error?.message || payload.message || `Provider returned HTTP ${response.status}.`);
      const content = kind === 'anthropic'
        ? (payload.content || []).filter((part) => part.type === 'text').map((part) => part.text).join('\n')
        : payload.choices?.[0]?.message?.content;
      if (typeof content !== 'string' || !content.trim()) throw new Error('Provider returned an empty response.');
      output({ ok: true, provider: arg1, model, content, usage: payload.usage || null });
    } finally { clearTimeout(timer); }
  } else if (command === 'status') {
    const values = await readEnv();
    output({ ok: true, configuredProviders: Object.entries(PROVIDERS).filter(([, [key]]) => Boolean(values[key])).map(([id]) => id) });
  } else {
    throw new Error('Usage: myhub status | keys list | keys set <provider> | keys remove <provider> | ai-call <provider> <model>');
  }
} catch (error) {
  output({ ok: false, error: error instanceof Error ? error.message : String(error) }, 1);
}
