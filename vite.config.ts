import { defineConfig, type Connect, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { ttsMeasurementBridge } from "./scripts/tts-bridge.mjs";

function redirectBaseWithoutSlash(): Plugin {
  const redirect: Connect.NextHandleFunction = (request, response, next) => {
    const url = (request as unknown as { url?: string }).url || "";
    if (url === "/pnp-trickster" || url.startsWith("/pnp-trickster?")) {
      response.writeHead(308, { Location: `/pnp-trickster/${url.slice("/pnp-trickster".length)}` });
      response.end();
    } else next();
  };
  return {
    name: "redirect-base-without-slash",
    configureServer(server) { server.middlewares.use(redirect); },
    configurePreviewServer(server) { server.middlewares.use(redirect); }
  };
}

export default defineConfig({
  plugins: [redirectBaseWithoutSlash(), react(), ttsMeasurementBridge()],
  server: { watch: { ignored: ["**/output/**"] } },
  base: "/pnp-trickster/"
});
