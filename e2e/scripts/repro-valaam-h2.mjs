import http2 from "node:http2";
import net from "node:net";
import tls from "node:tls";
import { appendFileSync, writeFileSync } from "node:fs";

const UA =
  "Mozilla/5.0 (Linux; Android 8.0.0; Android SDK built for x86_64 Build/OSR1.180418.026; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/106.0.5249.126 Mobile Safari/537.36";

const args = process.argv.slice(2);
const mode = (args.find((a) => a.startsWith("--mode=")) || "--mode=coldstart").split("=")[1];
const timeoutMs = Number((args.find((a) => a.startsWith("--timeout=")) || "--timeout=6000").split("=")[1]);
const delayMs = Number((args.find((a) => a.startsWith("--delay=")) || "--delay=500").split("=")[1]);
const rounds = Number((args.find((a) => a.startsWith("--rounds=")) || "--rounds=1").split("=")[1]);
const concurrency = Number((args.find((a) => a.startsWith("--concurrency=")) || "--concurrency=0").split("=")[1]);
const pauseMs = Number((args.find((a) => a.startsWith("--pause=")) || "--pause=1000").split("=")[1]);
const nowTag = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
const logFile = `repro-valaam-h2-${mode}-${nowTag}.log`;

writeFileSync(logFile, "", "utf8");
const log = (line) => {
  console.log(line);
  appendFileSync(logFile, `${line}\n`, "utf8");
};

const APP_PATHS = [
  "/api/saints",
  "/api/prayers",
  "/api/days/calendar",
  "/api/days/20261210",
];

const DEV_DIR_PATHS = [
  "/api/rites/statuses",
  "/api/rites/valaamGid?referer1=valaam.prayers.android",
  "/api/rites/types",
  "/api/rites/typeRestrictions",
  "/api/rites/explanations?type=health",
  "/api/rites/explanations?type=repose",
  "/api/rites/names",
];

const DEV_LIST_PATHS = [
  "/api/rites?clientId=prayers-repro000&email=&perPage=50&page=1&order=ASC&orderBy=date&status%5B0%5D=17",
  "/api/rites?clientId=prayers-repro000&email=&perPage=20&page=1&order=DESC&orderBy=paymentDate&status%5B0%5D=18&status%5B1%5D=19&status%5B2%5D=20&status%5B3%5D=21",
  "/api/rites/filter?clientId=prayers-repro000&email=&status%5B0%5D=18&status%5B1%5D=19&status%5B2%5D=20&status%5B3%5D=21",
];

function probeTlsAndGet(host, path) {
  return new Promise((resolve) => {
    const startTs = new Date().toISOString().slice(11, 23);
    const t0 = Date.now();
    let tTcp = 0;
    let tTls = 0;
    let done = false;
    const finish = (info) => {
      if (done) return;
      done = true;
      resolve({ startTs, host, path, tcpMs: tTcp, tlsMs: tTls, totalMs: Date.now() - t0, ...info });
    };

    const socket = net.connect({ host, port: 443 });
    const timer = setTimeout(() => {
      socket.destroy();
      finish({ status: 0, alpn: "", error: "TIMEOUT" });
    }, timeoutMs);

    socket.on("error", (err) => {
      clearTimeout(timer);
      finish({ status: 0, alpn: "", error: err.message });
    });

    socket.on("connect", () => {
      tTcp = Date.now() - t0;
      const tlsSock = tls.connect({ socket, servername: host, ALPNProtocols: ["h2", "http/1.1"] });
      tlsSock.on("error", (err) => {
        clearTimeout(timer);
        finish({ status: 0, alpn: "", error: err.message });
      });
      tlsSock.on("secureConnect", () => {
        tTls = Date.now() - t0;
        const alpn = tlsSock.alpnProtocol || "";
        if (alpn !== "h2") {
          tlsSock.write(`GET ${path} HTTP/1.1\r\nHost: ${host}\r\nConnection: close\r\n\r\n`);
          tlsSock.once("data", (chunk) => {
            clearTimeout(timer);
            const m = chunk.toString("ascii").match(/^HTTP\/\d\.\d\s+(\d+)/);
            tlsSock.destroy();
            finish({ status: m ? Number(m[1]) : 0, alpn, error: "" });
          });
          return;
        }
        const client = http2.connect(`https://${host}`, { createConnection: () => tlsSock });
        client.on("error", (err) => {
          clearTimeout(timer);
          client.close();
          finish({ status: 0, alpn, error: err.message });
        });
        const req = client.request({ ":path": path, referer: "https://app.valaam.ru/", "user-agent": UA });
        let status = 0;
        req.on("response", (h) => {
          status = Number(h[":status"] || 0);
        });
        req.on("data", () => {});
        req.on("end", () => {
          clearTimeout(timer);
          client.close();
          finish({ status, alpn, error: "" });
        });
        req.on("error", (err) => {
          clearTimeout(timer);
          client.close();
          finish({ status, alpn, error: err.message });
        });
        req.end();
      });
    });
  });
}

function sendH2Batch(host, paths) {
  return new Promise((resolve) => {
    const t0 = Date.now();
    const client = http2.connect(`https://${host}`, { ALPNProtocols: ["h2"] });
    const results = [];
    let pending = paths.length;
    const doneOne = (entry) => {
      results.push(entry);
      pending -= 1;
      if (pending === 0) {
        client.close();
        resolve(results);
      }
    };
    const timer = setTimeout(() => {
      client.destroy();
      while (pending > 0) doneOne({ host, path: "(timeout)", status: 0, ms: Date.now() - t0, error: "SESSION_TIMEOUT" });
    }, timeoutMs);
    client.on("error", (err) => {
      clearTimeout(timer);
      client.destroy();
      while (pending > 0) doneOne({ host, path: "(session-error)", status: 0, ms: Date.now() - t0, error: err.message });
    });

    for (const p of paths) {
      const req = client.request({
        ":method": "GET",
        ":path": p,
        referer: "https://app.valaam.ru/",
        "user-agent": UA,
      });
      let status = 0;
      req.on("response", (h) => {
        status = Number(h[":status"] || 0);
      });
      req.on("data", () => {});
      req.on("end", () => {
        if (pending === 1) clearTimeout(timer);
        doneOne({ host, path: p, status, ms: Date.now() - t0, error: "" });
      });
      req.on("error", (err) => {
        if (pending === 1) clearTimeout(timer);
        doneOne({ host, path: p, status, ms: Date.now() - t0, error: err.message });
      });
      req.end();
    }
  });
}

function fmtProbe(label, r) {
  const ts = r.startTs || new Date().toISOString().slice(11, 23);
  return `[${ts}] ${label} https://${r.host}${r.path} -> http=${r.status} alpn=${r.alpn || "-"} tcp=${r.tcpMs}ms tls=${r.tlsMs}ms total=${r.totalMs}ms${r.error ? ` err=${r.error}` : ""}`;
}

function expandPaths(paths, targetCount) {
  if (!targetCount || targetCount <= paths.length) return paths;
  const out = [];
  for (let i = 0; i < targetCount; i++) out.push(paths[i % paths.length]);
  return out;
}

log(`=== Valaam HTTP/2 repro (mode=${mode}, rounds=${rounds}, concurrency=${concurrency || "default"}, delay=${delayMs}ms, pause=${pauseMs}ms, timeout=${timeoutMs}ms) ===`);
log(`Started: ${new Date().toISOString()}`);

const b1 = await probeTlsAndGet("dev.valaam.ru", "/api/rites/types");
const b2 = await probeTlsAndGet("app.valaam.ru", "/api/days/20261210");
log(fmtProbe("BEFORE", b1));
log(fmtProbe("BEFORE", b2));
if (b1.status === 0 || b2.status === 0) {
  log("ABORT: Already blocked before test. Wait until unblocked and re-run.");
  process.exit(2);
}

const devPaths = expandPaths([...DEV_DIR_PATHS, ...DEV_LIST_PATHS], concurrency);
for (let round = 1; round <= rounds; round++) {
  log(`--- Firing burst round ${round}/${rounds} (${mode}) ---`);
  const tasks = [];
  if (mode === "dev-only") {
    tasks.push(sendH2Batch("dev.valaam.ru", DEV_DIR_PATHS));
  } else if (mode === "separate") {
    for (const p of APP_PATHS) tasks.push(probeTlsAndGet("app.valaam.ru", p).then((r) => [r]));
    await new Promise((r) => setTimeout(r, delayMs));
    for (const p of devPaths) tasks.push(probeTlsAndGet("dev.valaam.ru", p).then((r) => [r]));
  } else {
    // coldstart: app.valaam.ru h2 session first, then dev.valaam.ru h2 session ~delayMs later
    tasks.push(sendH2Batch("app.valaam.ru", APP_PATHS));
    await new Promise((r) => setTimeout(r, delayMs));
    tasks.push(sendH2Batch("dev.valaam.ru", devPaths));
  }

  const batches = await Promise.all(tasks);
  let timeouts = 0;
  for (const batch of batches) {
    for (const r of batch) {
      if (r.status === 0) timeouts += 1;
      if ("tcpMs" in r) log(fmtProbe(`R${round}`, r));
      else log(`[${new Date().toISOString().slice(11, 23)}] R${round} https://${r.host}${r.path} -> http=${r.status} ms=${r.ms}ms${r.error ? ` err=${r.error}` : ""}`);
    }
  }
  log(`Round ${round} summary: timeouts=${timeouts}`);
  if (round < rounds && pauseMs > 0) await new Promise((r) => setTimeout(r, pauseMs));
}

await new Promise((r) => setTimeout(r, 1000));
log("--- AFTER burst (+1s) ---");
const a1 = await probeTlsAndGet("dev.valaam.ru", "/api/rites/types");
const a2 = await probeTlsAndGet("app.valaam.ru", "/api/days/20261210");
log(fmtProbe("AFTER+1s", a1));
log(fmtProbe("AFTER+1s", a2));

if (a1.status === 0 || a2.status === 0) {
  for (const waitSec of [20, 60]) {
    log(`--- Waiting ${waitSec}s to verify long ban ---`);
    await new Promise((r) => setTimeout(r, waitSec * 1000));
    log(fmtProbe(`AFTER+${waitSec}s`, await probeTlsAndGet("dev.valaam.ru", "/api/rites/types")));
  }
}
log(`Saved to: ${logFile}`);
