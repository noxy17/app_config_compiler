"use strict";

const http = require("http");
const fs = require("fs");
const path = require("path");
const { generateConfig } = require("./pipeline");
const { dataset } = require("./evaluate");

const BUILT_PUBLIC_DIR = path.join(__dirname, "..", "web", "dist");
const SOURCE_PUBLIC_DIR = path.join(__dirname, "..", "web");
const PUBLIC_DIR = fs.existsSync(BUILT_PUBLIC_DIR) ? BUILT_PUBLIC_DIR : SOURCE_PUBLIC_DIR;
const DEFAULT_PORT = Number(process.env.PORT || 3000);

function createServer() {
  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, `http://${req.headers.host}`);

      if (req.method === "POST" && url.pathname === "/api/generate") {
        const body = await readJson(req);
        if (!body.prompt || typeof body.prompt !== "string") {
          return sendJson(res, 400, { error: "prompt is required" });
        }
        return sendJson(res, 200, generateConfig(body.prompt));
      }

      if (req.method === "GET" && url.pathname === "/api/evaluate") {
        return sendJson(res, 200, evaluateDataset());
      }

      if (req.method === "GET") {
        return serveStatic(url.pathname, res);
      }

      return sendJson(res, 405, { error: "method not allowed" });
    } catch (err) {
      return sendJson(res, 500, { error: err.message });
    }
  });
}

function evaluateDataset() {
  const startedAt = Date.now();
  const results = dataset.map((item, index) => {
    const caseStart = Date.now();
    const config = generateConfig(item.prompt);
    return {
      id: index + 1,
      kind: item.kind,
      prompt: item.prompt,
      success: config.validation.status === "passed" && config.runtime.ok,
      retries: config.validation.retryCount,
      repairs: config.validation.repairs.length,
      latencyMs: Date.now() - caseStart,
      pages: config.ui.pages.length,
      endpoints: config.api.endpoints.length,
      tables: config.db.tables.length
    };
  });
  const successCount = results.filter((item) => item.success).length;
  return {
    summary: {
      totalCases: results.length,
      successCount,
      successRate: Number((successCount / results.length).toFixed(2)),
      averageRetries: average(results.map((item) => item.retries)),
      averageRepairs: average(results.map((item) => item.repairs)),
      averageLatencyMs: average(results.map((item) => item.latencyMs)),
      totalLatencyMs: Date.now() - startedAt
    },
    results
  };
}

function serveStatic(urlPath, res) {
  const requested = urlPath === "/" ? "/index.html" : urlPath;
  const safePath = path.normalize(requested).replace(/^(\.\.[/\\])+/, "");
  const filePath = path.join(PUBLIC_DIR, safePath);

  if (!filePath.startsWith(PUBLIC_DIR)) {
    return sendJson(res, 403, { error: "forbidden" });
  }

  fs.readFile(filePath, (err, content) => {
    if (err) {
      const indexPath = path.join(PUBLIC_DIR, "index.html");
      fs.readFile(indexPath, (indexErr, indexContent) => {
        if (indexErr) {
          res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
          res.end("Not found");
          return;
        }
        res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
        res.end(indexContent);
      });
      return;
    }
    res.writeHead(200, { "content-type": contentType(filePath) });
    res.end(content);
  });
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let data = "";
    req.on("data", (chunk) => {
      data += chunk;
      if (data.length > 1024 * 1024) {
        reject(new Error("request body too large"));
        req.destroy();
      }
    });
    req.on("end", () => {
      try {
        resolve(data ? JSON.parse(data) : {});
      } catch (err) {
        reject(new Error(`invalid JSON: ${err.message}`));
      }
    });
    req.on("error", reject);
  });
}

function sendJson(res, status, value) {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(value, null, 2));
}

function contentType(filePath) {
  const ext = path.extname(filePath);
  return {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8"
  }[ext] || "application/octet-stream";
}

function average(values) {
  return Number((values.reduce((sum, value) => sum + value, 0) / values.length).toFixed(2));
}

if (require.main === module) {
  const server = createServer();
  server.listen(DEFAULT_PORT, () => {
    console.log(`Web app running at http://localhost:${DEFAULT_PORT}`);
  });
}

module.exports = {
  createServer
};
