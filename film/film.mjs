// Films the real desktop served by sanguine-core, then the figures of bench/results.json.
//   node film/film.mjs /path/to/sanguine ./sanguine-core      needs google-chrome and ffmpeg
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import http from "node:http"
import net from "node:net"
import { spawn, execFileSync } from "node:child_process"
import { createRequire } from "node:module"

const [home, core] = process.argv.slice(2).map(p => path.resolve(p)), here = import.meta.dirname, sleep = ms => new Promise(r => setTimeout(r, ms))
const need = createRequire(path.join(home, "package.json")), { WebSocket } = need("ws")
const bench = JSON.parse(fs.readFileSync(path.join(here, "../bench/results.json"))), of = k => { const r = bench.results[k]; if (!r) throw new Error("not measured: " + k); return r }
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sanguine-film-")), work = path.join(tmp, "workshop"), port = 17390

// ---- a small project, and the server under it
fs.mkdirSync(work + "/data", { recursive: true }); fs.mkdirSync(tmp + "/home")
fs.writeFileSync(tmp + "/home/.bashrc", "PS1='workshop $ '; unset HISTFILE\n"); fs.writeFileSync(tmp + "/home/.sudo_as_admin_successful", "")
fs.writeFileSync(work + "/README.md", "# Workshop\n\nOrders and stock of a small ceramics workshop.\n")
fs.writeFileSync(work + "/check.sh", "for f in glaze kiln orders stock; do sleep 0.25; echo \"ok  $f\"; done; echo '4 checks passed'\n")
const { DatabaseSync } = await import("node:sqlite"), db = new DatabaseSync(work + "/data/workshop.db"); db.exec("create table orders(id integer primary key, city text, piece text, price real)")
const put = db.prepare("insert into orders(city, piece, price) values (?, ?, ?)"), pick = (a, i) => a[i % a.length]
for (let i = 0; i < 60; i++) put.run(pick(["Lyon", "Porto", "Gent", "Turin", "Graz"], i * 3), pick(["bowl", "vase", "plate", "teapot", "cup", "lamp", "tile"], i * 5), 12 + (i * 37 % 90)); db.close()
const srv = spawn(core, [work], { env: { ...process.env, SANGUINE_HOME: home, PORT: port, SHELL: "/bin/bash", HOME: tmp + "/home" }, stdio: "ignore" })
let info; for (let i = 0; i < 100 && !info; i++) { try { info = JSON.parse(fs.readFileSync(work + "/.sanguine/server.json")) } catch { await sleep(20) } }
const agent = (route, body) => fetch(`${info.url}/api/agent/${route}`, { method: "POST", headers: { Authorization: `Bearer ${info.token}`, "X-Agent": "claude" }, body: JSON.stringify(body) }).then(r => r.json())

// ---- the stage: the desktop in a frame, words above it. The proxy only lets the frame exist.
const rows = [["Starts in", "start to first answer (ms)", "ms"], ["Memory at rest", "memory at rest (MB)", "MB"], ["Memory after 31,000 requests", "memory after 31,000 requests (MB)", "MB"], ["Terminal output", "terminal output (MB/s)", "MB/s"]]
const round = v => v >= 10 ? Math.round(v) : v.toFixed(1)
const stage = `<!doctype html><meta charset="utf-8"><style>
@font-face { font-family: UI; src: url(/vendor/ui.woff2); font-weight: 400 900; } @font-face { font-family: Mono; src: url(/vendor/mono.woff2); font-weight: 100 800; } * { box-sizing: border-box; }
body { margin: 0; width: 1920px; height: 1080px; overflow: hidden; background: #dcd8dd; color: #2b1a20; font-family: UI; }
#say { position: absolute; left: 120px; right: 120px; top: 36px; font-size: 46px; font-weight: 750; letter-spacing: -.02em; transition: opacity .25s; }
iframe { position: absolute; left: 120px; top: 128px; width: 1200px; height: 654px; transform: scale(1.4); transform-origin: 0 0; border: 1px solid #8d7b84; border-radius: 9px; }
.full { position: absolute; inset: 0; z-index: 5; background: #dcd8dd; display: flex; flex-direction: column; justify-content: center; padding: 0 160px; gap: 28px; transition: opacity .5s; }
.full.off { opacity: 0; pointer-events: none; } #card h1 { font-size: 132px; line-height: 1; letter-spacing: -.04em; margin: 0; max-width: 13ch; } #card p { font-size: 44px; margin: 0; color: #5f4d55; max-width: 46ch; line-height: 1.3; } #card img { width: 110px; }
#chart { gap: 0; justify-content: flex-start; padding-top: 96px; } #chart h2 { font-size: 64px; letter-spacing: -.03em; margin: 0 0 40px; }
.row { height: 178px; opacity: 0; transition: opacity .4s; } .row.on { opacity: 1; } .row h3 { font-size: 32px; margin: 0 0 12px; font-weight: 650; }
.bar { display: grid; grid-template-columns: 110px 1fr; align-items: center; font-size: 30px; height: 50px; } .bar span { color: #5f4d55; } .bar div { display: flex; align-items: center; gap: 18px; }
.bar i { display: block; height: 34px; border-radius: 0 5px 5px 0; width: 0; background: #a3929b; transition: width 1.1s cubic-bezier(.2,.7,.2,1); } .bar.b i { background: #a8321f; } .bar b { font-variant-numeric: tabular-nums; font-weight: 700; white-space: nowrap; } .bar.b span { color: #a8321f; font-weight: 700; }
#chart footer { position: absolute; left: 160px; right: 160px; bottom: 56px; font-size: 24px; color: #5f4d55; }
#hand { position: absolute; left: 0; top: 0; width: 30px; z-index: 4; transition: transform .45s cubic-bezier(.3,.1,.2,1); pointer-events: none; }
</style><iframe src="/"></iframe><div id="say"></div><svg id="hand" viewBox="0 0 24 24"><path d="M4 2l15 11-7 1-4 7z" fill="#2b1a20" stroke="#fff" stroke-width="1.6"/></svg>
<div id="chart" class="full off"><h2>Same desktop, same tests, two servers</h2>${rows.map(([name, k, unit]) => { const r = of(k), top = Math.max(r.node, r.blood); return `<div class="row"><h3>${name}</h3>${[["Node", "n", r.node], ["Blood", "b", r.blood]].map(([w, c, v]) => `<div class="bar ${c}"><span>${w}</span><div><i data-w="${(v / top * 1180).toFixed(1)}"></i><b>${round(v)} ${unit}</b></div></div>`).join("")}</div>` }).join("")}
<footer>Median of ${bench.rounds} runs, ${bench.machine.split(",")[0].replace(/\(.\)|\(TM\)|11th Gen |@.*/g, "").replace(/\s+/g, " ").trim()}, Linux, Node ${bench.node.slice(1)}, Blood 0.0.22. Terminal output: longer is better.</footer></div>
<div id="card" class="full"><img src="/icon.svg"><h1></h1><p></p></div>`
const up = h => ({ ...h, host: `127.0.0.1:${port}`, ...(h.origin && { origin: info.url }), cookie: `sanguine=${info.token}` })
const proxy = http.createServer((q, r) => {
  if (q.url === "/stage") return r.writeHead(200, { "Content-Type": "text/html" }).end(stage)
  q.pipe(http.request({ port, host: "127.0.0.1", path: q.url, method: q.method, headers: up(q.headers) }, a => { const h = { ...a.headers }; delete h["content-security-policy"]; r.writeHead(a.statusCode, h); a.pipe(r) }))
})
proxy.on("upgrade", (q, sock) => { const c = net.connect(port, "127.0.0.1", () => { c.write(`GET ${q.url} HTTP/1.1\r\n${Object.entries(up(q.headers)).map(([k, v]) => `${k}: ${v}\r\n`).join("")}\r\n`); c.pipe(sock); sock.pipe(c) }); c.on("error", () => sock.destroy()); sock.on("error", () => c.destroy()) })
await new Promise(r => proxy.listen(0, "127.0.0.1", r)); const site = `http://127.0.0.1:${proxy.address().port}`

const chrome = spawn("google-chrome", ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${tmp}/chrome`, "--no-first-run", "--hide-scrollbars", "--window-size=1920,1080", "about:blank"], { stdio: ["ignore", "ignore", "pipe"] })
const quit = code => { chrome.kill(); srv.kill(); proxy.close(); setTimeout(() => { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 }); process.exit(code) }, 600) }
const limit = setTimeout(() => { console.error("too long, stopping"); quit(1) }, 100e3)
try {
  const debug = await new Promise((ok, no) => { let b = ""; chrome.stderr.on("data", d => { b += d; const m = /ws:\/\/[^/]+/.exec(b); if (m) ok(m[0].replace("ws", "http")) }); chrome.on("exit", () => no(new Error("Chrome stopped"))) })
  const ws = new WebSocket((await (await fetch(debug + "/json")).json()).find(t => t.type === "page").webSocketDebuggerUrl, { maxPayload: 1e9 }); await new Promise(r => ws.on("open", r))
  let n = 0, filming = false; const wait = new Map(), frames = [], problems = []
  const cdp = (method, params = {}) => new Promise((ok, no) => { wait.set(++n, [ok, no]); ws.send(JSON.stringify({ id: n, method, params })) })
  ws.on("message", raw => {
    const m = JSON.parse(raw)
    if (m.id) { const [ok, no] = wait.get(m.id); wait.delete(m.id); return m.error ? no(new Error(m.error.message)) : ok(m.result) }
    if (m.method === "Page.screencastFrame") {
      cdp("Page.screencastFrameAck", { sessionId: m.params.sessionId }).catch(() => {})
      if (filming) { const f = path.join(tmp, `f${String(frames.length).padStart(5, "0")}.jpg`); fs.writeFileSync(f, Buffer.from(m.params.data, "base64")); frames.push([f, m.params.metadata.timestamp]) }
    }
    if (m.method === "Runtime.exceptionThrown") problems.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text)
  })
  const js = async expression => { const r = await cdp("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || expression); return r.result.value }
  const doc = `document.querySelector("iframe").contentDocument`, screen = `[...d.querySelectorAll(".xterm-rows")].map(e => e.textContent).join("")`
  const until = async (test, what) => { for (let i = 0; i < 120; i++) { if (await js(`(() => { const d = ${doc}; try { return !!(${test}) } catch { return false } })()`)) return; await sleep(80) } throw new Error("never seen: " + what) }
  const find = (css, text) => `[...d.querySelectorAll(${JSON.stringify(css)})].filter(e => e.getClientRects().length).find(e => e.textContent.trim().startsWith(${JSON.stringify(text)}))`
  const key = async (k, code, mod, keyCode, text) => { for (const type of ["keyDown", "keyUp"]) await cdp("Input.dispatchKeyEvent", { type, key: k, code, modifiers: mod, windowsVirtualKeyCode: keyCode, ...(type === "keyDown" && text ? { text } : {}) }) }
  const enter = () => key("Enter", "Enter", 0, 13, "\r"), digit = x => key(x, "Digit" + x, 1, 48 + +x), type = async text => { for (const c of text) { await cdp("Input.insertText", { text: c }); await sleep(26) } }
  const click = async (css, text, times = 1) => {
    await until(find(css, text), text)
    const [x, y] = await js(`(() => { const d = ${doc}, r = ${find(css, text)}.getBoundingClientRect(); return [(r.x + Math.min(r.width / 2, 90)) * 1.4 + 120, (r.y + r.height / 2) * 1.4 + 128] })()`)
    await js(`{ document.querySelector("#hand").style.transform = "translate(${x}px, ${y}px)" }`); await sleep(520)
    for (let c = 1; c <= times; c++) for (const t of ["mousePressed", "mouseReleased"]) await cdp("Input.dispatchMouseEvent", { type: t, x, y, button: "left", clickCount: c })
  }
  const say = t => js(`{ const s = document.querySelector("#say"); s.style.opacity = 0; setTimeout(() => { s.textContent = ${JSON.stringify(t)}; s.style.opacity = 1 }, 250) }`)
  const card = (h, p) => js(`{ const c = document.querySelector("#card"); c.querySelector("h1").textContent = ${JSON.stringify(h)}; c.querySelector("p").textContent = ${JSON.stringify(p)}; c.classList.remove("off") }`), hide = id => js(`{ document.querySelector("${id}").classList.add("off") }`)

  await cdp("Page.enable"); await cdp("Runtime.enable"); await cdp("Emulation.setDeviceMetricsOverride", { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false }); await cdp("Page.navigate", { url: site + "/stage" }); await sleep(1500)
  await card("Sanguine now has a heart of Blood", `The same desktop, on a new server: one ${(fs.statSync(core).size / 1e6).toFixed(1)}\u00a0MB program.`); await until(`${screen}.includes("workshop $")`, "prompt")
  await cdp("Page.startScreencast", { format: "jpeg", quality: 92, everyNthFrame: 1 }); filming = true
  await sleep(3200); await say("Everything on this screen is served by it"); await hide("#card"); await sleep(900)
  await click(".term", ""); await type(`ps -o comm,rss,etime -p ${srv.pid}`); await sleep(250); await enter(); await until(`${screen}.includes("sanguine-core")`, "ps"); await sleep(2600)
  await say("Files and databases, read in Blood"); await click(".rows .n", "data", 2); await sleep(500); await click(".rows .n", "workshop.db", 2); await until(`d.querySelector(".sql td")`, "table"); await sleep(900); await key("z", "KeyZ", 1, 90); await sleep(2400); await key("z", "KeyZ", 1, 90); await sleep(400)
  await say("Agents get their own terminals, in plain sight"); await digit("5"); await sleep(900)
  const ran = agent("run", { command: "sh check.sh", wait: 10 }); await until(`${screen}.includes("4 checks passed")`, "checks"); await ran; await sleep(2300)
  await say("And they tell you what they did"); await digit("1"); await sleep(500); await agent("say", { text: "I ran check.sh: 4 checks passed." }); await until(find("*", "I ran check.sh"), "message"); await sleep(3000)
  await js(`{ document.querySelector("#chart").classList.remove("off") }`); await sleep(900)
  for (let i = 0; i < rows.length; i++) { await js(`{ const r = document.querySelectorAll(".row")[${i}]; r.classList.add("on"); r.querySelectorAll("i").forEach(b => b.style.width = b.dataset.w + "px") }`); await sleep(1900) }
  await sleep(2600); await card("Node is still there when you need it", "It runs the Store and the bridge to your agents, and takes over where Blood is not installed."); await sleep(4200)
  await js(`{ document.querySelector("#card h1").textContent = "sanguine-core"; document.querySelector("#card p").textContent = "Written in Blood. Tested by Sanguine's own tests." }`); await sleep(3000)
  filming = false; const end = Date.now() / 1000; await cdp("Page.stopScreencast"); if (frames.length < 100) throw new Error(`only ${frames.length} frames`)
  fs.writeFileSync(path.join(tmp, "list.txt"), frames.map(([f, t], i) => `file '${f}'\nduration ${Math.max(.001, (frames[i + 1]?.[1] ?? end) - t).toFixed(4)}`).join("\n") + `\nfile '${frames.at(-1)[0]}'\n`)
  const out = path.join(here, "sanguine-core.mp4"); execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", path.join(tmp, "list.txt"), "-vf", "fps=30,format=yuv420p", "-c:v", "libx264", "-preset", "medium", "-crf", "21", "-movflags", "+faststart", out], { stdio: "inherit" })
  console.log(`${out}: ${frames.length} frames, ${(end - frames[0][1]).toFixed(0)} s, ${(fs.statSync(out).size / 1048576).toFixed(1)} MB`); if (problems.length) console.warn("Page errors:\n" + problems.join("\n"))
  clearTimeout(limit); quit(0)
} catch (e) { console.error(e); quit(1) }
