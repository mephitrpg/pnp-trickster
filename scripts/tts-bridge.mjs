import { collectMeasurements } from "./tts-measure.mjs";

export function ttsMeasurementBridge(collect = collectMeasurements) {
  let pending;
  async function capture(reset, refreshBounds = []) {
    if (pending) {
      const active = pending;
      if ((!reset || active.reset) && refreshBounds.every(guid => active.refreshBounds.includes(guid))) return active.promise;
      // A reset must not reuse a reading started before the reset request.
      await active.promise.catch(() => {});
      return capture(reset, refreshBounds);
    }
    const active = { reset, refreshBounds };
    active.promise = collect({ reset, ...(refreshBounds.length ? { refreshBounds } : {}) }).finally(() => { if (pending === active) pending = undefined; });
    pending = active;
    return active.promise;
  }
  return {
    name: "tts-measurements",
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const pathname = (req.url || "").split("?")[0];
        if (!/^\/(?:pnp-trickster\/)?api\/tts-measurements$/.test(pathname)) return next();
        const remote = req.socket.remoteAddress;
        const origin = req.headers.origin;
        let sameOrigin = !origin;
        try { if (origin) sameOrigin = new URL(origin).host === req.headers.host; } catch { sameOrigin = false; }
        if (!["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(remote) || !sameOrigin) {
          res.statusCode = 403; res.end(); return;
        }
        if (req.method !== "POST") { res.statusCode = 405; res.end(); return; }
        res.setHeader("Content-Type", "application/json");
        res.setHeader("Cache-Control", "no-store");
        try {
          const params = new URL(req.url, "http://localhost").searchParams;
          const refreshBounds = [...new Set(params.getAll("refreshBounds").flatMap(value => value.split(",")))];
          if (refreshBounds.length > 2048 || refreshBounds.some(guid => !/^[a-zA-Z0-9_-]{1,64}$/.test(guid))) { res.statusCode = 400; res.end(JSON.stringify({ error: "Invalid bounds refresh scope" })); return; }
          const reset = params.get("reset") === "1" || refreshBounds.length > 0;
          const measurements = await capture(reset, refreshBounds);
          res.end(JSON.stringify(measurements));
        } catch (error) {
          res.statusCode = 503;
          res.end(JSON.stringify({ error: error.message }));
        }
      });
    }
  };
}
