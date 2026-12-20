import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.myhubpro.app",
  appName: "MyHub Pro",
  webDir: "www",
  server: {
    url: "https://myhub-6arhyrsdp-h-db0f.vercel.app",
    cleartext: false
  }
};

export default config;
