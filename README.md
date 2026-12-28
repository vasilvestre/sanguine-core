# sanguine-core

The server of [Sanguine](https://github.com/vasilvestre/sanguine), a browser desktop shared between you and your coding agents, written in [Blood](https://github.com/anomalyco/blood). It replaces the Node server without changing anything in the interface: same addresses, same messages, same files on disk.

[Watch the film](film/sanguine-core.mp4) (40 seconds, no sound).

## Use it

You need Linux and Blood 0.0.25.

```sh
blood build core.main -o sanguine-core
```

Put the program in your `PATH`, or in the `bin/` folder of Sanguine. `npm start` then uses it, and Node gives it its place: no Node process stays in memory. `SANGUINE_SERVER=node npm start` goes back to the other one.

To start it without npm: `SANGUINE_HOME=/path/to/sanguine ./sanguine-core ~/my-project`.

### For agents

`sanguine-core --mcp` gives an agent its seat at the desktop, in place of `node server/mcp.mjs`. `SANGUINE_AGENT` is its name, and `SANGUINE_WORKSPACE` the folder, the current one by default:

```sh
claude mcp add sanguine -e SANGUINE_AGENT=claude -- sanguine-core --mcp
```

## Compared with Node

| | Node | Blood | |
| --- | ---: | ---: | --- |
| Start to first answer | 107 ms | **5.7 ms** | 19× less |
| Memory at rest | 54 MB | **4.7 MB** | 11× less |
| Memory after 31,000 requests | 155 MB | **6.3 MB** | 25× less |
| A page file, 16 clients | 18,166 requests/s | **57,201 requests/s** | 3.1× more |
| List of 200 files | 815 requests/s | **3,363 requests/s** | 4× more |
| State of the desktop | 623 requests/s | **5,008 requests/s** | 8× more |
| Small answer, one client | 28,240 requests/s | **54,787 requests/s** | 1.9× more |
| Terminal output | 40 MB/s | **109 MB/s** | 2.7× more |
| Processor time for that output | 1,660 ms | **460 ms** | 3.6× less |

Median of 3 alternating runs on an i7-11800H laptop, Linux, Node 26.13.1.

HTTP goes through a client that keeps its connections open, as browsers do. The terminal figure is a program writing 60 MB with one browser reading. Memory is the server's own share (PSS). Run it yourself with `node bench/bench.mjs /path/to/sanguine ./sanguine-core`; every run is in `bench/results.json`.

What these figures do not say:

- **This compares two programs, not two languages.** The first run showed 14 times more file listings per second. Much of that was a slow sort in the Node server: once fixed, 4 times remained. Other parts of it may also be improvable.
- For one person on their own machine, both answer faster than anyone can see. The start, the memory and long terminal output are what you may notice.
- Node wins on the rest: it runs on macOS, its SQLite is complete, its libraries have years of use behind them, and its server takes about 570 dense lines where this one takes about 2,100.

## What still runs on Node

The rule is Blood wherever it can do the job. This is not all Blood yet:

- **The Store**, on purpose: it downloads and installs programs, and Blood's TLS has had no audit yet. It runs as a separate process, started the first time you open it.
- **Some SQL.** Queries go to Blood's SQLite first. When it refuses one (`WITH RECURSIVE`, for example), Node's answers instead.

Without Node, the desktop, files, terminals, journal, notes and ordinary queries work; the Store says what is missing.

## How it works

One process, one thread, one loop that waits for the system to say what is ready. No web framework: Blood's official packages read HTTP and WebSocket messages (`http`), open terminals (`pty`), keep their screens (`vt`) and read databases (`bsqlite`).

| File | Role |
| --- | --- |
| `main.blood` | Start, loop, connections, stop |
| `server.blood` | Requests, access checks, live link with the browser |
| `desk.blood` | Windows, terminals, journal, commands typed by agents |
| `engines.blood` | Notes, Store and SQLite processes |
| `mcp.blood` | The bridge to the agents (`--mcp`) |
| `files.blood`, `apps.blood`, `terms.blood`, `sql.blood` | One subject each |

When a browser falls behind, the program writing to the terminal waits for it. After five seconds the browser is disconnected and reconnects by itself.

## Tests

```sh
blood test
cd /path/to/sanguine
SANGUINE_CORE=/path/to/sanguine-core/sanguine-core node --test test/run.mjs test/windows.mjs test/store.mjs test/blood.mjs
```

`run.mjs`, `windows.mjs` and `store.mjs` are Sanguine's own tests, the same for both servers.

## Limits

- Linux only for now: it reads `/proc` to know whether a command has ended. It has not been built on macOS.
- Requests without a `Content-Length` are refused. Browsers always send one here.
- Blood is young. This is pinned to 0.0.25.

MIT license.
