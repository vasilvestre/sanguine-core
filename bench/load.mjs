import net from "node:net"
import { parentPort, workerData } from "node:worker_threads"
const { port, token, route, n, clients } = workerData
const ask = `GET ${route} HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\nAuthorization: Bearer ${token}\r\n\r\n`, times = []
let left = n, open = clients; const begin = performance.timeOrigin + performance.now()
for (let i = 0; i < clients; i++) {
  const c = net.connect(port, "127.0.0.1"); let need = -1, chunked, buf = "", t; c.setNoDelay(); c.setEncoding("latin1")
  const next = () => { if (left-- > 0) { t = performance.now(); c.write(ask) } else { c.destroy(); if (!--open) parentPort.postMessage({ begin, end: performance.timeOrigin + performance.now(), times }) } }
  c.on("connect", next); c.on("error", e => { throw e }); c.on("end", () => { throw new Error("closed by the server") })
  c.on("data", d => {
    buf += d
    if (need < 0) { const h = buf.indexOf("\r\n\r\n"); if (h < 0) return; const head = buf.slice(0, h).toLowerCase(); if (!head.startsWith("http/1.1 200")) throw new Error(head); const l = /content-length: (\d+)/.exec(head); chunked = !l; need = h + 4 + (l ? +l[1] : 0) }
    if (chunked ? buf.endsWith("0\r\n\r\n") : buf.length >= need) { times.push(performance.now() - t); buf = ""; need = -1; next() }
  })
}
