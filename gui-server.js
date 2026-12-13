const http = require("http");
const fs = require("fs");
const path = require("path");
const { spawn } = require("child_process");

const args = Object.fromEntries(process.argv.slice(2).reduce((pairs, value, index, values) => {
  if (value.startsWith("--")) pairs.push([value.slice(2), values[index + 1]]);
  return pairs;
}, []));
const port = Number(args.port || 8765);
const edgePort = Number(args["edge-port"] || 9223);
const profileDir = args["profile-dir"];
const downloadDir = args["download-dir"];
const rootDir = __dirname;
const jobs = [];
let running = false;
let edgePid = null;
let shuttingDown = false;

if (!profileDir || !downloadDir) throw new Error("Missing GUI server paths");

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function stopEdge() {
  if (!edgePid) return Promise.resolve();
  return new Promise((resolve) => {
    const killer = spawn("taskkill.exe", ["/PID", String(edgePid), "/T", "/F"], { windowsHide: true });
    killer.on("close", resolve);
    killer.on("error", resolve);
  });
}

async function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  await stopEdge();
  server.closeAllConnections?.();
  server.close(() => { process.exitCode = 0; });
  setTimeout(() => process.exit(0), 1000).unref();
}

function normalizeReviewUrl(value) {
  const url = new URL(value.trim());
  if (url.pathname.endsWith("/login.html") && url.searchParams.has("from")) {
    const nested = new URL(url.searchParams.get("from"));
    if (isReviewUrl(nested.href)) return nested.href;
  }
  return url.href.split("#")[0];
}

function isReviewUrl(value) {
  try {
    const url = new URL(value);
    const hostOk = ["http:", "https:"].includes(url.protocol) && ["yangkeduo.com", "pinduoduo.com"].some((host) =>
      url.hostname === host || url.hostname.endsWith(`.${host}`));
    return hostOk && (
      url.pathname.includes("mall_quality_assurance") ||
      url.pathname.endsWith("/goods.html") ||
      url.searchParams.has("review_id")
    );
  } catch {
    return false;
  }
}

async function listTargets() {
  const response = await fetch(`http://127.0.0.1:${edgePort}/json/list`);
  return response.json();
}

async function browserSocket() {
  const response = await fetch(`http://127.0.0.1:${edgePort}/json/version`);
  const version = await response.json();
  const socket = new WebSocket(version.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve, { once: true });
    socket.addEventListener("error", () => reject(new Error("Cannot connect to Edge")), { once: true });
  });
  return socket;
}

function command(socket, method, params = {}) {
  const id = Math.floor(Math.random() * 1e9);
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${method} timed out`)), 10000);
    const onMessage = (event) => {
      const message = JSON.parse(event.data);
      if (message.id !== id) return;
      socket.removeEventListener("message", onMessage);
      clearTimeout(timer);
      if (message.error) reject(new Error(message.error.message));
      else resolve(message.result);
    };
    socket.addEventListener("message", onMessage);
    socket.send(JSON.stringify({ id, method, params }));
  });
}

async function createReviewTarget(url) {
  const socket = await browserSocket();
  const result = await command(socket, "Target.createTarget", { url, background: true });
  socket.close();
  return result.targetId;
}

async function closeTarget(targetId) {
  try {
    const socket = await browserSocket();
    await command(socket, "Target.closeTarget", { targetId });
    socket.close();
  } catch {
    // The tab may already have been closed by Edge.
  }
}

async function evaluatePage(wsUrl) {
  const socket = new WebSocket(wsUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve, { once: true });
    socket.addEventListener("error", () => reject(new Error("Cannot connect to review page")), { once: true });
  });
  const expression = `(() => {
    const scripts = [...document.scripts].map((item) => item.textContent || "");
    for (const script of scripts) {
      const specific = script.match(/"video"\\s*:\\s*\\{\\s*"url"\\s*:\\s*"((?:\\\\.|[^"])*)"/);
      if (specific) {
        try { return JSON.parse('"' + specific[1] + '"'); } catch {}
      }
      const urls = script.match(/https?:\\\\u002F\\\\u002F[^"'\\\\s]+?\\\\.mp4(?:\\\\?[^"'\\\\s]*)?/g) || [];
      if (urls.length) return urls[0].replace(/\\\\u002F/g, "/");
    }
    return null;
  })()`;
  const result = await command(socket, "Runtime.evaluate", {
    expression,
    returnByValue: true,
    awaitPromise: true
  });
  socket.close();
  return result?.result?.value || null;
}

async function waitForVideo(targetId, timeoutMs = 120000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const page = (await listTargets()).find((target) => target.id === targetId);
    if (page?.webSocketDebuggerUrl) {
      try {
        const url = await evaluatePage(page.webSocketDebuggerUrl);
        if (url) return url;
      } catch {
        // The document may still be loading.
      }
    }
    await sleep(600);
  }
  return null;
}

function downloadVideo(url, destination) {
  return new Promise((resolve, reject) => {
    const curl = spawn("curl.exe", ["--fail", "--location", "--output", destination, url], { windowsHide: true });
    let errorText = "";
    curl.stderr.on("data", (chunk) => { errorText += chunk; });
    curl.on("error", () => reject(new Error("找不到 curl.exe")));
    curl.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(errorText.trim() || `curl exit ${code}`));
    });
  });
}

async function processJob(job) {
  job.status = "processing";
  job.message = "正在读取视频地址";
  let targetId;
  try {
    targetId = await createReviewTarget(job.url);
    const videoUrl = await waitForVideo(targetId);
    if (!videoUrl || !/\.mp4(?:$|\?)/i.test(videoUrl)) throw new Error("没有找到视频，可能需要重新登录");
    const suppliedId = new URL(job.url).searchParams.get("review_id") || "";
    const reviewId = /^\d+$/.test(suppliedId) ? suppliedId : Date.now();
    const destination = path.join(downloadDir, `pinduoduo-review-${reviewId}.mp4`);
    job.message = "正在保存视频";
    await downloadVideo(videoUrl, destination);
    job.status = "done";
    job.message = destination;
  } catch (error) {
    job.status = "error";
    job.message = error.message;
  } finally {
    if (targetId) await closeTarget(targetId);
  }
}

async function processQueue() {
  if (running) return;
  running = true;
  for (const job of jobs) {
    if (job.status !== "queued") continue;
    await processJob(job);
  }
  running = false;
}

function jsonResponse(response, value, status = 200) {
  const body = JSON.stringify(value);
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  response.end(body);
}

function readBody(request) {
  return new Promise((resolve, reject) => {
    let body = "";
    request.on("data", (chunk) => { body += chunk; if (body.length > 1000000) reject(new Error("请求过大")); });
    request.on("end", () => resolve(body));
    request.on("error", reject);
  });
}

const server = http.createServer(async (request, response) => {
  try {
    const localHost = `127.0.0.1:${port}`;
    if (request.headers.host !== localHost ||
        (request.headers.origin && request.headers.origin !== `http://${localHost}`)) {
      jsonResponse(response, { ok: false, error: "Only the local tool page may access this service" }, 403);
      return;
    }
    if (request.method === "GET" && request.url === "/") {
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      response.end(fs.readFileSync(path.join(rootDir, "gui.html")));
      return;
    }
    if (request.method === "GET" && request.url === "/gui.css") {
      response.writeHead(200, { "Content-Type": "text/css; charset=utf-8" });
      response.end(fs.readFileSync(path.join(rootDir, "gui.css")));
      return;
    }
    if (request.method === "GET" && request.url === "/gui.js") {
      response.writeHead(200, { "Content-Type": "text/javascript; charset=utf-8" });
      response.end(fs.readFileSync(path.join(rootDir, "gui.js")));
      return;
    }
    if (request.method === "GET" && request.url === "/api/state") {
      jsonResponse(response, { jobs, running });
      return;
    }
    if (request.method === "POST" && request.url === "/api/enqueue") {
      const body = JSON.parse(await readBody(request));
      const incoming = [...new Set((body.urls || []).map((value) => normalizeReviewUrl(value)).filter(isReviewUrl))];
      if (!incoming.length) throw new Error("没有识别到拼多多商品或评价链接");
      incoming.forEach((url) => jobs.push({ id: `${Date.now()}-${Math.random()}`, url, status: "queued", message: "等待下载" }));
      processQueue();
      jsonResponse(response, { ok: true, count: incoming.length });
      return;
    }
    if (request.method === "POST" && request.url === "/api/edge") {
      const body = JSON.parse(await readBody(request));
      edgePid = Number(body.pid) || null;
      jsonResponse(response, { ok: Boolean(edgePid) });
      return;
    }
    if (request.method === "POST" && request.url === "/api/shutdown") {
      jsonResponse(response, { ok: true });
      setImmediate(shutdown);
      return;
    }
    if (request.method === "POST" && request.url === "/api/clear") {
      if (running) throw new Error("下载进行中，暂时不能清空");
      jobs.splice(0);
      jsonResponse(response, { ok: true });
      return;
    }
    if (request.method === "POST" && request.url === "/api/login") {
      await createReviewTarget("https://mobile.yangkeduo.com/");
      jsonResponse(response, { ok: true });
      return;
    }
    response.writeHead(404);
    response.end("Not found");
  } catch (error) {
    jsonResponse(response, { ok: false, error: error.message }, 400);
  }
});

server.listen(port, "127.0.0.1", () => {
  console.log(`GUI ready: http://127.0.0.1:${port}`);
});
