const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const path = require("node:path");
const { spawn } = require("node:child_process");
const { once } = require("node:events");

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test("local UI, request isolation, and queue recovery when Edge is unavailable", { timeout: 20000 }, async () => {
  // Reserve a port for a mock Edge that consistently returns an error.
  const edge = http.createServer((request, response) => {
    response.writeHead(503, { "Content-Type": "application/json" });
    response.end("{}");
  });
  edge.listen(0, "127.0.0.1");
  await once(edge, "listening");

  const probe = http.createServer();
  probe.listen(0, "127.0.0.1");
  await once(probe, "listening");
  const port = probe.address().port;
  await new Promise((resolve) => probe.close(resolve));

  const serverPath = path.resolve(__dirname, "..", "gui-server.js");
  const child = spawn(process.execPath, [serverPath,
    "--port", String(port), "--edge-port", String(edge.address().port),
    "--profile-dir", path.join(__dirname, "unused profile with spaces"),
    "--download-dir", path.join(__dirname, "unused downloads with spaces")
  ], { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
  const stopped = once(child, "exit");
  let output = "";
  child.stdout.on("data", (chunk) => { output += chunk; });
  child.stderr.on("data", (chunk) => { output += chunk; });
  const base = `http://127.0.0.1:${port}`;

  const post = (route, body, headers = {}) => fetch(`${base}${route}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body)
  });

  async function settledJobs(count) {
    for (let attempt = 0; attempt < 100; attempt++) {
      const state = await (await fetch(`${base}/api/state`)).json();
      if (!state.running && state.jobs.length === count) return state.jobs;
      await delay(30);
    }
    assert.fail("Queue failed to finish after Edge connection error");
  }

  try {
    let ready = false;
    for (let attempt = 0; attempt < 100; attempt++) {
      if (child.exitCode !== null) assert.fail(output);
      try {
        ready = (await fetch(base)).ok;
        if (ready) break;
      } catch {}
      await delay(30);
    }
    assert.ok(ready, output);
    assert.match(await (await fetch(base)).text(), /id="login"/);
    for (const asset of ["/gui.js", "/gui.css"]) {
      assert.equal((await fetch(base + asset)).status, 200);
    }
    assert.deepEqual(await (await fetch(`${base}/api/state`)).json(), { jobs: [], running: false });

    assert.equal((await post("/api/shutdown", {}, { Origin: "https://example.com" })).status, 403);
    assert.equal((await post("/api/shutdown", {}, { Origin: "null" })).status, 403);
    const foreignHostStatus = await new Promise((resolve, reject) => {
      const request = http.get(base, { headers: { Host: "untrusted.example" } }, (response) => {
        response.resume();
        resolve(response.statusCode);
      });
      request.on("error", reject);
    });
    assert.equal(foreignHostStatus, 403);
    assert.equal((await post("/api/enqueue", { urls: ["https://example.com/goods.html"] })).status, 400);
    assert.equal((await post("/api/enqueue", { urls: ["file://mobile.yangkeduo.com/goods.html"] })).status, 400);

    const firstUrl = "https://mobile.yangkeduo.com/mall_quality_assurance.html?review_id=123";
    const wrappedUrl = `https://mobile.yangkeduo.com/login.html?from=${encodeURIComponent(firstUrl)}`;
    const queued = await post("/api/enqueue", { urls: [firstUrl, wrappedUrl] }, { Origin: base });
    assert.deepEqual(await queued.json(), { ok: true, count: 1 });
    const first = await settledJobs(1);
    assert.equal(first[0].url, firstUrl);
    assert.equal(first[0].status, "error");

    await post("/api/enqueue", { urls: ["https://mobile.yangkeduo.com/goods.html?ps=test"] });
    const jobs = await settledJobs(2);
    assert.ok(jobs.every((job) => job.status === "error"));
    assert.equal((await post("/api/clear", {})).status, 200);
    assert.deepEqual(await (await fetch(`${base}/api/state`)).json(), { jobs: [], running: false });

    assert.equal((await post("/api/shutdown", {})).status, 200);
    const result = await Promise.race([stopped, delay(3000).then(() => null)]);
    assert.ok(result, "Server did not exit after shutdown");
    assert.equal(result[0], 0, output);
  } finally {
    if (child.exitCode === null) child.kill();
    await new Promise((resolve) => edge.close(resolve));
  }
});
