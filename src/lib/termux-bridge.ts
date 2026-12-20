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

type TermuxPlugin = {
  getStatus(): Promise<TermuxStatus>;
  run(options: {
    operation: "status" | "env" | "brief" | "backup" | "new";
    name?: string;
  }): Promise<TermuxResult>;
};

export const TermuxBridge = registerPlugin<TermuxPlugin>("TermuxBridge");
export const isNativeTermuxAvailable = () => Capacitor.isNativePlatform();
