import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.myhubpro.app",
  appName: "MyHub Pro",
  webDir: "www",
  server: {
    url: "https://myhub-pro.vercel.app",
    cleartext: false
  }
};

export default config;
