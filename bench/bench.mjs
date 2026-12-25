// The Blood server against Sanguine's Node server: same requests, same folder, one after the other.
// node bench/bench.mjs /path/to/sanguine ./sanguine-core   (Linux only)
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { Worker } from "node:worker_threads"
import { spawn } from "node:child_process"
import { createRequire } from "node:module"

const [home, core] = process.argv.slice(2).map(p => path.resolve(p)), rounds = +(process.env.ROUNDS || 3), sleep = ms => new Promise(r => setTimeout(r, ms))
const { WebSocket } = createRequire(path.join(home, "package.json"))("ws")
const median = a => a.toSorted((x, y) => x - y)[a.length >> 1]
const kinds = { node: [process.execPath, "--no-warnings", path.join(home, "server/main.mjs")], blood: [core] }
let port = 17400

const work = fs.mkdtempSync(path.join(os.tmpdir(), "sanguine-bench-"))
for (let i = 0; i < 200; i++) fs.writeFileSync(path.join(work, `file ${i}.txt`), "x".repeat(i))

async function up(kind) {
  const [cmd, ...args] = kinds[kind], dir = fs.mkdtempSync(path.join(os.tmpdir(), "sanguine-bench-")), p = ++port, t = performance.now()
  fs.cpSync(work, dir, { recursive: true }); const begin = performance.now()
  const srv = spawn(cmd, [...args, dir], { env: { ...process.env, SANGUINE_HOME: home, PORT: p, SHELL: "/bin/sh", ENV: "", HOME: dir }, stdio: "ignore" })
  const url = `http://127.0.0.1:${p}`
  for (;;) { try { await (await fetch(url)).text(); break } catch { await sleep(1) } }
  const start = performance.now() - begin; let info; while (!info) { try { info = JSON.parse(fs.readFileSync(dir + "/.sanguine/server.json")) } catch { await sleep(1) } }
  const proc = f => fs.readFileSync(`/proc/${srv.pid}/${f}`, "utf8")
  return { url, start, token: info.token, port: p, memory: () => +/^Pss:\s+(\d+)/m.exec(proc("smaps_rollup"))[1] / 1024, cpu: () => { const f = proc("stat").split(") ")[1].split(" "); return (+f[11] + +f[12]) * 10 },
    stop: async () => { const end = new Promise(r => srv.once("exit", r)); srv.kill(); await end; fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }) } }
}
// HTTP/1.1 on kept connections, as a browser does, from two other processors: load.mjs.
async function load(s, route, n, clients) {
  const cpu = s.cpu(), each = await Promise.all([1, 2].slice(0, Math.min(2, clients)).map((_, i, a) => new Promise((ok, no) => { const w = new Worker(new URL("load.mjs", import.meta.url), { workerData: { port: s.port, token: s.token, route, n: n / a.length, clients: clients / a.length } }); w.once("message", ok); w.once("error", no) })))
  const times = each.flatMap(e => e.times).sort((x, y) => x - y)
  return { perSecond: n / (Math.max(...each.map(e => e.end)) - Math.min(...each.map(e => e.begin))) * 1000, p99: times[Math.floor(times.length * .99)], cpu: (s.cpu() - cpu) / n * 1000 }
}
// A program writes 60 MB as fast as the server takes it, with one browser reading. The text is not decoded here, to time the server and not this script.
async function terminal(s) {
  const ws = new WebSocket(`ws://127.0.0.1:${s.port}/ws`, { origin: s.url, headers: { Cookie: `sanguine=${s.token}` } }), send = m => ws.send(JSON.stringify(m))
  let id, done, bytes = 0; const end = new Promise((ok, no) => { done = ok; ws.once("close", () => no(new Error("connection lost"))) })
  ws.on("message", d => { if (!id) id = JSON.parse(d).windows?.find(w => w.app === "terminal").id; bytes += d.length; if (d.includes("end-42")) done() })
  while (!id) await sleep(5); send({ type: "attach", id }); await sleep(200)
  const cpu = s.cpu(), t = performance.now(); send({ type: "input", id, data: "yes 'The quick brown fox jumps over the lazy dog, again.' | head -c 60000000; echo; echo end-$((40+2))\r" })
  await end; const seconds = (performance.now() - t) / 1000; ws.removeAllListeners("close"); ws.terminate(); if (bytes < 60e6) throw new Error("output lost"); return { mbPerSecond: 60 / seconds, cpu: s.cpu() - cpu }
}

const got = { node: [], blood: [] }
for (let r = 0; r < rounds; r++) for (const kind of r % 2 ? ["blood", "node"] : ["node", "blood"]) {
  const s = await up(kind); await sleep(1500); const idle = s.memory(), c0 = s.cpu(); await sleep(2000); const idleCpu = (s.cpu() - c0) / 2
  const page = await load(s, "/app.js", 20000, 16), list = await load(s, "/api/files?path=", 2000, 16), state = await load(s, "/api/agent/state", 4000, 16), one = await load(s, "/api/journal", 5000, 1), loaded = s.memory(), term = await terminal(s)
  got[kind].push({ "start to first answer (ms)": s.start, "memory at rest (MB)": idle, "memory after 31,000 requests (MB)": loaded, "processor at rest (ms per second)": idleCpu,
    "app.js, 16 clients (requests/s)": page.perSecond, "app.js, slowest 1% (ms)": page.p99, "app.js, processor per request (µs)": page.cpu, "list of 200 files (requests/s)": list.perSecond, "list of 200 files, processor per request (µs)": list.cpu,
    "desktop state (requests/s)": state.perSecond, "one client, small answer (requests/s)": one.perSecond, "terminal output (MB/s)": term.mbPerSecond, "processor for 60 MB of terminal (ms)": term.cpu })
  await s.stop()
}
fs.rmSync(work, { recursive: true }); const out = { machine: `${os.cpus()[0].model}, ${os.cpus().length} threads, Linux ${os.release()}`, node: process.version, rounds, results: {} }
for (const k of Object.keys(got.node[0])) out.results[k] = { node: +median(got.node.map(x => x[k])).toFixed(1), blood: +median(got.blood.map(x => x[k])).toFixed(1), all: { node: got.node.map(x => +x[k].toFixed(1)), blood: got.blood.map(x => +x[k].toFixed(1)) } }
fs.writeFileSync(path.join(import.meta.dirname, "results.json"), JSON.stringify(out, null, 1) + "\n")
console.log(out.machine, out.node); console.table(Object.fromEntries(Object.entries(out.results).map(([k, v]) => [k, { node: v.node, blood: v.blood, "blood/node": +(v.blood / v.node).toFixed(2) }])))
