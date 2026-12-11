import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

function attachTraffic(server) {
  const script = fileURLToPath(new URL("./backend/server.py", import.meta.url));
  const executable = process.platform === "win32" ? "py" : "python3";
  const child = spawn(executable, [script, "--port", "0"], { windowsHide: true });
  let backend;
  let failure;
  const lines = createInterface({ input: child.stdout });
  const ready = new Promise((resolve) => {
    lines.once("line", (value) => {
      const port = Number(value);
      if (Number.isInteger(port) && port > 0 && port < 65536) backend = `http://127.0.0.1:${port}`;
      else failure = "Python did not provide a listening port";
      resolve();
    });
    child.once("error", (error) => { failure = error.message; resolve(); });
    child.once("exit", () => { failure = "Python service has stopped"; resolve(); });
  });
  child.stderr.on("data", (chunk) => server.config.logger.error(String(chunk).trim()));
  server.httpServer?.once("close", () => child.kill());

  server.middlewares.use(async (request, response, next) => {
    const path = new URL(request.url, "http://localhost").pathname;
    if (path !== "/api/traffic" && path !== "/api/benchmark") return next();
    if (request.method !== "GET") {
      response.writeHead(405, { Allow: "GET" }).end();
      return;
    }
    try {
      await ready;
      if (failure || !backend) throw new Error(failure);
      const query = new URL(request.originalUrl ?? request.url, backend).search;
      const result = await fetch(backend + path + query);
      response.writeHead(result.status, {
        "Content-Type": result.headers.get("Content-Type") ?? "application/json",
        "Cache-Control": "no-store",
      }).end(await result.text());
    } catch (error) {
      server.config.logger.error(`SkyShift Python API: ${error.message}`);
      response.writeHead(503, { "Content-Type": "application/json" })
        .end(JSON.stringify({ error: "Traffic engine unavailable" }));
    }
  });
}

export default defineConfig({
  plugins: [{
    name: "skyshift-python-traffic",
    configureServer: attachTraffic,
    configurePreviewServer: attachTraffic,
  }],
});
