import net from "node:net";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

// Universal handlers available in Global and existing Object script contexts.
// Precondition/try handlers are deliberately left alone: they can veto actions.
export const MEASUREMENT_EVENTS = [
  "onLoad", "onObjectSpawn", "onObjectDestroy", "onObjectStateChange",
  "onObjectEnterContainer", "onObjectLeaveContainer", "onObjectPickUp", "onObjectDrop",
  "onObjectRotate", "onObjectRandomize", "onObjectFlick", "onObjectNumberTyped",
  "onObjectEnterZone", "onObjectLeaveZone", "onObjectEnterScriptingZone", "onObjectLeaveScriptingZone",
  "onObjectCollisionEnter", "onObjectCollisionExit", "onObjectSearchStart", "onObjectSearchEnd",
  "onObjectLoopingEffect", "onObjectTriggerEffect", "onObjectPageChange", "onPlayerAction",
  "onScriptingButtonDown", "onScriptingButtonUp"
];
export function measurementScript(requestId, { reset = false, refreshBounds = [] } = {}) {
  if (!Array.isArray(refreshBounds) || refreshBounds.length > 2048 || refreshBounds.some(guid => typeof guid !== "string" || !/^[a-zA-Z0-9_-]{1,64}$/.test(guid))) throw new Error("Invalid bounds refresh scope");
  const refresh = refreshBounds.length > 0;
  const refreshScript = refresh ? `local boundsRefreshGuids = {${[...new Set(refreshBounds)].map(guid => `[${JSON.stringify(guid)}] = true`).join(",")}}\nlocal boundsRefreshSeen = {}\n` + readFileSync(new URL("./tts-refresh-bounds.lua", import.meta.url), "utf8") : "";
  return readFileSync(new URL("./tts-observer.lua", import.meta.url), "utf8").replace("__REQUEST_ID__", JSON.stringify(requestId))
    .replace("__EVENT_NAMES__", "{" + MEASUREMENT_EVENTS.map(name => JSON.stringify(name)).join(",") + "}")
    .replace("__RESET__", reset || refresh ? "true" : "false")
    .replace("__REFRESH_BOUNDS__", refreshScript);
}

export function collectMeasurements({ timeoutMs = 10000, ttsPort = 39999, editorPort = 39998, scriptFactory = measurementScript, reset = false, refreshBounds = [] } = {}) {
  return new Promise((resolve, reject) => {
    const requestId = randomUUID();
    const sockets = new Set();
    let querySent = false;
    let timer, finished = false;
    function receive(socket) {
      sockets.add(socket);
      let buffer = "";
      socket.setEncoding("utf8");
      socket.on("error", () => {});
      socket.on("close", () => sockets.delete(socket));
      socket.on("data", chunk => {
        buffer += chunk;
        if (buffer.length > 8 * 1024 * 1024) { socket.destroy(); return; }
        // TTS JSON messages may be split across TCP chunks.
        let message;
        try { message = JSON.parse(buffer); } catch { return; }
        buffer = "";
        if (message.messageID === 1 && !querySent) {
          // An empty Global script may not have an initialized Lua context.
          // Execute in an existing scripted object instead, without changing its script.
          const contexts = (message.scriptStates || []).filter(state => typeof state.script === "string" && state.script.trim().length > 8);
          const context = contexts.find(state => state.guid === "-1") || contexts[0];
          if (!context) { finish(new Error("TTS_NO_SCRIPT_CONTEXT")); return; }
          querySent = true;
          setTimeout(() => { if (!finished) send({ messageID: 3, guid: context.guid, script: scriptFactory(requestId, { reset, refreshBounds }), returnID: 1 }); }, 150);
        }
        let data = message.customMessage;
        if (typeof data?.payload === "string") { try { data = JSON.parse(data.payload); } catch { return; } }
        if (message.messageID === 3 && querySent) finish(Object.assign(new Error("TTS_SCRIPT_ERROR"), { detail: message.error || message.errorMessagePrefix || "" }));
        if (message.messageID === 4 && data?.requestId === requestId && data.source === "pnp-trickster-tts-bounds-v1") {
          finish(null, { source: data.source, capturedAt: new Date().toISOString(), objects: Array.isArray(data.objects) ? data.objects : [],
            observed: Array.isArray(data.observed) ? data.observed : [],
            contained: Array.isArray(data.contained) ? data.contained : [],
            errors: Array.isArray(data.errors) ? data.errors : [],
            runtimeObjects: Array.isArray(data.runtimeObjects) ? data.runtimeObjects : [],
            events: data.events && typeof data.events === "object" ? data.events : {} });
        }
      });
    }
    function send(message) {
      const client = net.createConnection({ host: "127.0.0.1", port: ttsPort });
      receive(client);
      client.on("error", error => { if (error.code !== "ECONNRESET") finish(Object.assign(new Error("TTS_NOT_RUNNING"), { cause: error })); });
      client.on("connect", () => client.write(JSON.stringify(message)));
    }
    const server = net.createServer(receive);
    function finish(error, data) {
      if (finished) return;
      finished = true; clearTimeout(timer);
      sockets.forEach(socket => socket.destroy());
      server.close();
      error ? reject(error) : resolve(data);
    }
    server.on("error", error => finish(Object.assign(new Error(error.code === "EADDRINUSE" ? "TTS_EDITOR_BUSY" : "TTS_CONNECTION_ERROR"), { cause: error })));
    server.listen(editorPort, "127.0.0.1", () => {
      send({ messageID: 0 });
    });
    timer = setTimeout(() => finish(new Error("TTS_TIMEOUT")), timeoutMs);
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const result = await collectMeasurements();
    const output = process.argv[2] || "artifacts/local/tts-measurements.json";
    if (!process.argv[2]) await mkdir("artifacts/local", { recursive: true });
    await writeFile(output, JSON.stringify(result, null, 2) + "\n");
    console.log(`Saved ${result.objects.length} asset measurements to ${output}`);
  } catch (error) { console.error(error.message, error.detail || ""); process.exitCode = 1; }
}
