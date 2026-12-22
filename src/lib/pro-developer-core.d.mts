export type Finding = {
  provider: string;
  severity: string;
  file: string;
  line: string;
  function: string;
  issue: string;
  evidence: string;
  fix: string;
  signature: string;
  providers?: string[];
  duplicates?: number;
};
export function redactSecrets(value: string): string;
export function isSafeProjectPath(value: string): boolean;
export function buildPacket(files: Array<{path: string; content: string}>, question: string, options?: {exclusions?: string[]}): string;
export function parseFindings(input: string, provider?: string): Finding[];
export function compareFindings(responses: Array<{provider: string; text: string}>): {findings: Finding[]; agreements: Finding[]; unique: Finding[]};
export function splitPatchByFile(patch: string): Array<{file: string; text: string}>;
