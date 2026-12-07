import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { ttsMeasurementBridge } from "./scripts/tts-bridge.mjs";

export default defineConfig({
  plugins: [react(), ttsMeasurementBridge()],
  server: { watch: { ignored: ["**/output/**"] } },
  base: "/pnp-trickster/"
});
