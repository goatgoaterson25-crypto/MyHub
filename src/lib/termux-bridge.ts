import { Capacitor, registerPlugin } from "@capacitor/core";

export type TermuxStatus = {
  installed: boolean;
  version: string;
  permissionGranted: boolean;
};

export type TermuxResult = {
  stdout: string;
  stderr: string;
  exitCode: number;
};

export type TermuxOperation =
  | "status" | "env" | "brief" | "backup" | "new"
  | "shell" | "keys-list" | "keys-set" | "keys-remove" | "ai-call";

type TermuxPlugin = {
  getStatus(): Promise<TermuxStatus>;
  run(options: {
    operation: TermuxOperation;
    name?: string;
    command?: string;
    provider?: string;
    model?: string;
    stdin?: string;
  }): Promise<TermuxResult>;
};

export const TermuxBridge = registerPlugin<TermuxPlugin>("TermuxBridge");
export const isNativeTermuxAvailable = () => Capacitor.isNativePlatform();
