import crypto from "node:crypto";
import net from "node:net";
import tls from "node:tls";
import { appendFileSync, writeFileSync } from "node:fs";

const HOST_IP = process.argv.find((a) => a.startsWith("--ip="))?.split("=")[1] || "31.177.111.29";
const TARGET_HOST = process.argv.find((a) => a.startsWith("--host="))?.split("=")[1] || "dev.valaam.ru";
const APP_COUNT = Number(process.argv.find((a) => a.startsWith("--app="))?.split("=")[1] || "2");
const DEV_COUNT = Number(process.argv.find((a) => a.startsWith("--dev="))?.split("=")[1] || "6");
const DELAY_MS = Number(process.argv.find((a) => a.startsWith("--delay="))?.split("=")[1] || "720");
const HOLD_MS = Number(process.argv.find((a) => a.startsWith("--hold="))?.split("=")[1] || "1200");
const TIMEOUT_MS = Number(process.argv.find((a) => a.startsWith("--timeout="))?.split("=")[1] || "6000");

// Exact 517-byte Chrome 106 (Android 8.0 WebView / BoringSSL) ClientHello templates captured from coldstart.pcap
const CH_APP_B64 =
  "FgMBAgABAAH8AwORPMZi/Cn2aaKafp259HpboMXChhTR5H/0YgrPtOuP/iALk3Hl8O4csJtNsDAA4FizmCMJqPwg3menA9Z6XLeV/gAgmpoTARMCEwPAK8AvwCzAMMypzKjAE8AUAJwAnQAvADUBAAGTGhoAAAAAABIAEAAADWFwcC52YWxhYW0ucnUAFwAA/wEAAQAACgAKAAg6OgAdABcAGAALAAIBAAAjAAAAEAAOAAwCaDIIaHR0cC8xLjEABQAFAQAAAAAADQASABAEAwgEBAEFAwgFBQEIBgYBABIAAAAzACsAKTo6AAEAAB0AIBFzFuwE0PEyzcIma0PBFICd2yvPMJkENMzJAfXSRm0vAC0AAgEBACsABwaqqgMEAwMAGwADAgACRGkABQADAmgyuroAAQAAFQDKAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==";
const CH_DEV_B64 =
  "FgMBAgABAAH8AwMSYRF6XXAX/Sljku7vGXKtQS5OqbgFy+2FDjOzg6rBUiBrjANBv5lfceRTd9Myoh2QqTBrJ9rvTo+gL0eKOEUmEwAgKioTARMCEwPAK8AvwCzAMMypzKjAE8AUAJwAnQAvADUBAAGTOjoAAAAAABIAEAAADWRldi52YWxhYW0ucnUAFwAA/wEAAQAACgAKAAi6ugAdABcAGAALAAIBAAAjAAAAEAAOAAwCaDIIaHR0cC8xLjEABQAFAQAAAAAADQASABAEAwgEBAEFAwgFBQEIBgYBABIAAAAzACsAKbq6AAEAAB0AIDKesIhVhpk0bOYzDhHrDbJ320rIQojmwjUo124iMh1GAC0AAgEBACsABwbq6gMEAwMAGwADAgACRGkABQADAmgy2toAAQAAFQDKAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==";

const nowTag = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
const logFile = `repro-valaam-clienthello-${nowTag}.log`;
writeFileSync(logFile, "", "utf8");
const log = (line) => {
  console.log(line);
  appendFileSync(logFile, `${line}\n`, "utf8");
};

function patchSni(buf, newHost) {
  const hostBuf = Buffer.from(newHost, "ascii");
  let i = 43;
  i += 1 + buf[i]; // session id
  i += 2 + buf.readUInt16BE(i); // cipher suites
  i += 1 + buf[i]; // compression methods
  const extLenOff = i;
  const extEnd = i + 2 + buf.readUInt16BE(extLenOff);
  i += 2;
  let sni = null;
  let pad = null;
  while (i + 4 <= extEnd) {
    const type = buf.readUInt16BE(i);
    const len = buf.readUInt16BE(i + 2);
    if (type === 0x0000) sni = { off: i, len };
    if (type === 0x0015) pad = { off: i, len };
    i += 4 + len;
  }
  if (!sni) throw new Error("SNI extension not found in ClientHello template");
  const newSniLen = 5 + hostBuf.length;
  const delta = newSniLen - sni.len;
  if (delta === 0 && Buffer.from(buf.subarray(sni.off + 9, sni.off + 4 + sni.len)).equals(hostBuf)) {
    return buf;
  }
  const sniExt = Buffer.alloc(4 + newSniLen);
  sniExt.writeUInt16BE(0x0000, 0);
  sniExt.writeUInt16BE(newSniLen, 2);
  sniExt.writeUInt16BE(3 + hostBuf.length, 4);
  sniExt[6] = 0x00; // host_name
  sniExt.writeUInt16BE(hostBuf.length, 7);
  hostBuf.copy(sniExt, 9);

  // Keep total ClientHello size at 517 bytes by adjusting trailing padding (ext 0x0015) when possible
  const keepSize = pad && pad.off + 4 + pad.len === buf.length && pad.len - delta >= 0;
  let out;
  if (keepSize) {
    const newPadLen = pad.len - delta;
    const newPadExt = Buffer.alloc(4 + newPadLen);
    newPadExt.writeUInt16BE(0x0015, 0);
    newPadExt.writeUInt16BE(newPadLen, 2);
    out = Buffer.concat([
      buf.subarray(0, sni.off),
      sniExt,
      buf.subarray(sni.off + 4 + sni.len, pad.off),
      newPadExt,
    ]);
  } else {
    out = Buffer.concat([buf.subarray(0, sni.off), sniExt, buf.subarray(sni.off + 4 + sni.len)]);
    out.writeUInt16BE(out.readUInt16BE(3) + delta, 3); // TLS record length
    const hsLen = ((out[6] << 16) | (out[7] << 8) | out[8]) + delta; // Handshake length (uint24)
    out[6] = (hsLen >> 16) & 0xff;
    out[7] = (hsLen >> 8) & 0xff;
    out[8] = hsLen & 0xff;
    out.writeUInt16BE(out.readUInt16BE(extLenOff) + delta, extLenOff); // Extensions length
  }
  return out;
}

function makeClientHello(b64, sniHost) {
  let buf = Buffer.from(b64, "base64");
  if (sniHost) buf = patchSni(buf, sniHost);
  // Randomize 32-byte ClientHello.random (offset 11..43) and 32-byte SessionID (offset 44..76)
  crypto.randomBytes(32).copy(buf, 11);
  crypto.randomBytes(32).copy(buf, 44);
  return buf;
}

function sendRawCh(label, b64, sniHost) {
  return new Promise((resolve) => {
    const startTs = new Date().toISOString().slice(11, 23);
    const t0 = Date.now();
    let tcpMs = 0;
    let firstRxMs = 0;
    let rxBytes = 0;
    let done = false;
    const sock = net.connect({ host: HOST_IP, port: 443 });
    const finish = (err = "") => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      sock.destroy();
      resolve({ startTs, label, tcpMs, firstRxMs, rxBytes, err });
    };
    const timer = setTimeout(() => finish(""), HOLD_MS);
    sock.on("error", (e) => finish(e.message));
    sock.on("connect", () => {
      tcpMs = Date.now() - t0;
      sock.write(makeClientHello(b64, sniHost));
    });
    sock.on("data", (chunk) => {
      if (!firstRxMs) firstRxMs = Date.now() - t0;
      rxBytes += chunk.length;
    });
    sock.on("end", () => finish("EOF"));
  });
}

function probe(label, host, path) {
  return new Promise((resolve) => {
    const startTs = new Date().toISOString().slice(11, 23);
    const t0 = Date.now();
    let tcpMs = 0;
    let tlsMs = 0;
    let done = false;
    const finish = (status, err = "") => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve(`[${startTs}] ${label} https://${host}${path} -> http=${status} tcp=${tcpMs}ms tls=${tlsMs}ms total=${Date.now() - t0}ms${err ? ` err=${err}` : ""}`);
    };
    const sock = net.connect({ host: HOST_IP, port: 443 });
    const timer = setTimeout(() => {
      sock.destroy();
      finish(0, "TIMEOUT");
    }, TIMEOUT_MS);
    sock.on("error", (e) => finish(0, e.message));
    sock.on("connect", () => {
      tcpMs = Date.now() - t0;
      const ts = tls.connect({ socket: sock, servername: host, ALPNProtocols: ["http/1.1"] });
      ts.on("error", (e) => finish(0, e.message));
      ts.on("secureConnect", () => {
        tlsMs = Date.now() - t0;
        ts.write(`GET ${path} HTTP/1.1\r\nHost: ${host}\r\nConnection: close\r\n\r\n`);
        ts.once("data", (c) => {
          const m = c.toString("ascii").match(/^HTTP\/\d\.\d\s+(\d+)/);
          ts.destroy();
          finish(m ? Number(m[1]) : 0);
        });
      });
    });
  });
}

log(`=== Valaam Chrome 106 ClientHello burst repro (ip=${HOST_IP}, host=${TARGET_HOST}, app=${APP_COUNT}, target=${DEV_COUNT}, delay=${DELAY_MS}ms, hold=${HOLD_MS}ms) ===`);
log(`Started: ${new Date().toISOString()}`);

const b1 = await probe("BEFORE", TARGET_HOST, "/api/rites/types");
const b2 = await probe("BEFORE", "app.valaam.ru", "/api/days/20261210");
log(b1);
log(b2);
if (b1.includes("http=0 ") || b2.includes("http=0 ")) {
  log("ABORT: Already blocked before test. Wait until unblocked and re-run.");
  process.exit(2);
}

log(`--- Replaying coldstart.pcap ClientHello burst (target=${TARGET_HOST}) ---`);
const tasks = [];
for (let i = 1; i <= APP_COUNT; i++) tasks.push(sendRawCh(`APP#${i}`, CH_APP_B64, "app.valaam.ru"));
await new Promise((r) => setTimeout(r, DELAY_MS));
for (let i = 1; i <= DEV_COUNT; i++) tasks.push(sendRawCh(`${TARGET_HOST}#${i}`, CH_DEV_B64, TARGET_HOST));

const results = await Promise.all(tasks);
for (const r of results) {
  log(`[${r.startTs}] ${r.label} tcp=${r.tcpMs}ms firstRx=${r.firstRxMs}ms rx=${r.rxBytes}B${r.rxBytes === 0 ? " [DROPPED]" : " [SH]"}${r.err ? ` err=${r.err}` : ""}`);
}

await new Promise((r) => setTimeout(r, 2000));
log("--- AFTER burst (+2s) ---");
const a1 = await probe("AFTER+2s", TARGET_HOST, "/api/rites/types");
const a2 = await probe("AFTER+2s", "app.valaam.ru", "/api/days/20261210");
log(a1);
log(a2);

if (a1.includes("http=0 ") || a2.includes("http=0 ")) {
  for (const waitSec of [20, 60]) {
    log(`--- Waiting ${waitSec}s to verify long ban ---`);
    await new Promise((r) => setTimeout(r, waitSec * 1000));
    log(await probe(`AFTER+${waitSec}s`, TARGET_HOST, "/api/rites/types"));
  }
}
log(`Saved to: ${logFile}`);
