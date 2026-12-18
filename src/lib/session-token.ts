/** Browser-only. Never persisted, never rendered, never sent to logs. */
let memoryToken: string | null = null;

export function setMemoryToken(token: string | null) {
  memoryToken = token && token.trim() ? token.trim() : null;
}

export function getMemoryToken(): string | null {
  return memoryToken;
}
