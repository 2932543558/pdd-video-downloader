const urlsInput = document.querySelector("#urls");
const queue = document.querySelector("#queue");
const count = document.querySelector("#count");
const overall = document.querySelector("#overall");
const error = document.querySelector("#error");
const start = document.querySelector("#start");
const clear = document.querySelector("#clear");
const clipboard = document.querySelector("#clipboard");
const shutdown = document.querySelector("#shutdown");
const login = document.querySelector("#login");

async function request(url, options) {
  const response = await fetch(url, options);
  const data = await response.json();
  if (!data.ok && data.error) throw new Error(data.error);
  return data;
}

function render(state) {
  count.textContent = state.jobs.length;
  const done = state.jobs.filter((job) => job.status === "done").length;
  const active = state.jobs.filter((job) => job.status === "processing").length;
  overall.textContent = state.running ? `正在处理 ${done + active}/${state.jobs.length}` :
    state.jobs.length ? `${done}/${state.jobs.length} 已完成` : "等待添加链接";
  start.disabled = state.running;
  clear.disabled = state.running;
  if (!state.jobs.length) {
    queue.innerHTML = '<div class="empty"><span class="empty-icon">↓</span><p>还没有下载任务</p><span>添加链接后，任务会显示在这里</span></div>';
    return;
  }
  queue.innerHTML = state.jobs.map((job, index) => {
    const label = job.status === "done" ? "已完成" : job.status === "processing" ? job.message : job.status === "error" ? job.message : "等待下载";
    return `<div class="job"><span class="job-index">${index + 1}</span><span class="job-url" title="${escapeHtml(job.url)}">${escapeHtml(job.url)}</span><span class="job-status ${job.status}">${escapeHtml(label)}</span></div>`;
  }).join("");
}

function escapeHtml(value) { return value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char])); }

async function refresh() {
  try { render(await request("/api/state")); } catch (err) { error.textContent = err.message; }
}

start.addEventListener("click", async () => {
  error.textContent = "";
  const urls = urlsInput.value.split(/\r?\n/).map((value) => value.trim()).filter(Boolean);
  if (!urls.length) { error.textContent = "请先添加至少一个拼多多评价链接"; return; }
  try {
    await request("/api/enqueue", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ urls }) });
    urlsInput.value = "";
    await refresh();
  } catch (err) { error.textContent = err.message; }
});

clipboard.addEventListener("click", async () => {
  try { urlsInput.value = await navigator.clipboard.readText(); urlsInput.focus(); }
  catch { error.textContent = "浏览器不允许读取剪贴板，请手动粘贴链接"; }
});

clear.addEventListener("click", async () => { error.textContent = ""; try { await request("/api/clear", { method: "POST" }); await refresh(); } catch (err) { error.textContent = err.message; } });
login.addEventListener("click", async () => {
  error.textContent = "";
  try { await request("/api/login", { method: "POST" }); }
  catch (err) { error.textContent = err.message; }
});
setInterval(refresh, 800);
refresh();

shutdown.addEventListener("click", async () => {
  shutdown.disabled = true;
  shutdown.textContent = "正在退出…";
  try { await request("/api/shutdown", { method: "POST" }); }
  catch { shutdown.textContent = "可以关闭此窗口"; }
});
