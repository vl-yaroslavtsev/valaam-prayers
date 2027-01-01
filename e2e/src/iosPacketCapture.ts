import { spawn, type ChildProcess } from "node:child_process";
import { createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { lookup } from "node:dns/promises";
import path from "node:path";
import { createInterface } from "node:readline";

export type ConnectionRole = "native" | "web" | "widget" | "other";

export interface TrackedConnection {
  role: ConnectionRole;
  process: string;
  pid: number;
  localPort: number;
  remoteIp: string;
  sni: string;
  openedAt: string;
  closedAt: string;
  syn: boolean;
}

export interface DomainConcurrency {
  role: ConnectionRole;
  domain: string;
  maxConcurrent: number;
  connections: number;
  peakAt: string;
}

export interface CaptureAnalysis {
  connections: TrackedConnection[];
  concurrency: DomainConcurrency[];
  processes: string[];
}

interface LiveConnection {
  role: ConnectionRole;
  process: string;
  pid: number;
  localPort: number;
  remoteIp: string;
  sni: string;
  openedAt: string;
  closedAt: string;
  syn: boolean;
  open: boolean;
  hello: Buffer;
  helloPackets: number;
}

const VALAAM_HOSTS = ["app.valaam.ru", "valaam.ru", "dev.valaam.ru"];
const FALLBACK_VALAAM_IP = "31.177.111.29";

export function roleOfProcess(processName: string): ConnectionRole {
  if (/ValaamWidget/i.test(processName)) return "widget";
  if (processName === "Valaam" || processName.startsWith("Valaam ")) return "native";
  if (/WebKit/i.test(processName)) return "web";
  return "other";
}

export async function resolveValaamIps(): Promise<Set<string>> {
  const ips = new Set<string>([FALLBACK_VALAAM_IP]);
  for (const host of VALAAM_HOSTS) {
    try {
      const records = await lookup(host, { all: true });
      for (const record of records) ips.add(record.address);
    } catch {
      // Оставляем запасной адрес, если DNS на Mac недоступен.
    }
  }
  return ips;
}

interface CapturedPacket {
  ts: string;
  process: string;
  pid: number;
  buf: Buffer;
}

function parsePacketBlock(lines: string[]): CapturedPacket | null {
  if (lines.length === 0) return null;
  const header = lines[0].match(
    /^(\d{4}-\d{2}-\d{2} [\d:.]+): Process (.+?) \((\d+)\), Interface: ([^,]+), Family: (\S+)/
  );
  if (!header) return null;
  const hexBytes: Buffer[] = [];
  for (const line of lines.slice(1)) {
    if (line.startsWith("0")) {
      const hex = line.slice(10, 58).replace(/ /g, "");
      try {
        hexBytes.push(Buffer.from(hex, "hex"));
      } catch {
        // пропускаем битую строку дампа
      }
    } else if (hexBytes.length > 0) {
      break;
    }
  }
  return {
    ts: header[1],
    process: header[2],
    pid: Number(header[3]),
    buf: Buffer.concat(hexBytes),
  };
}

function* iterPackets(text: string): Generator<CapturedPacket> {
  const parts = text.split(/(?=^\d{4}-\d{2}-\d{2} )/m);
  for (const part of parts) {
    const packet = parsePacketBlock(part.split(/\r?\n/));
    if (packet) yield packet;
  }
}

async function* iterPacketsFromFile(filePath: string): AsyncGenerator<CapturedPacket> {
  const input = createReadStream(filePath, { encoding: "utf8" });
  const lines = createInterface({ input, crlfDelay: Infinity });
  let block: string[] = [];
  for await (const line of lines) {
    if (/^\d{4}-\d{2}-\d{2} /.test(line) && block.length > 0) {
      const packet = parsePacketBlock(block);
      if (packet) yield packet;
      block = [line];
    } else {
      block.push(line);
    }
  }
  const packet = parsePacketBlock(block);
  if (packet) yield packet;
}

function parseTcp(buf: Buffer): {
  src: string;
  dst: string;
  sport: number;
  dport: number;
  flags: number;
  payload: Buffer;
} | null {
  let offset = 0;
  let etherType = 0;
  if (buf.length >= 14) {
    etherType = buf.readUInt16BE(12);
    if (etherType === 0x0800 || etherType === 0x86dd) offset = 14;
  }
  if (offset === 0) {
    const version = buf[0] >> 4;
    if (version === 4) etherType = 0x0800;
    else if (version === 6) etherType = 0x86dd;
    else return null;
  }

  if (etherType === 0x0800) {
    if (buf.length < offset + 20) return null;
    const ihl = (buf[offset] & 0x0f) * 4;
    if (buf[offset + 9] !== 6) return null;
    const src = `${buf[offset + 12]}.${buf[offset + 13]}.${buf[offset + 14]}.${buf[offset + 15]}`;
    const dst = `${buf[offset + 16]}.${buf[offset + 17]}.${buf[offset + 18]}.${buf[offset + 19]}`;
    return readTcp(buf, offset + ihl, src, dst);
  }

  if (etherType === 0x86dd) {
    if (buf.length < offset + 40) return null;
    if (buf[offset + 6] !== 6) return null;
    const src = formatIpv6(buf.subarray(offset + 8, offset + 24));
    const dst = formatIpv6(buf.subarray(offset + 24, offset + 40));
    return readTcp(buf, offset + 40, src, dst);
  }
  return null;
}

function readTcp(
  buf: Buffer,
  tcpOffset: number,
  src: string,
  dst: string
): { src: string; dst: string; sport: number; dport: number; flags: number; payload: Buffer } | null {
  if (buf.length < tcpOffset + 14) return null;
  const sport = buf.readUInt16BE(tcpOffset);
  const dport = buf.readUInt16BE(tcpOffset + 2);
  const flags = buf[tcpOffset + 13];
  const headerLen = (buf[tcpOffset + 12] >> 4) * 4;
  const payload = buf.subarray(tcpOffset + headerLen);
  return { src, dst, sport, dport, flags, payload };
}

function formatIpv6(bytes: Buffer): string {
  const parts: string[] = [];
  for (let i = 0; i < 16; i += 2) parts.push(bytes.readUInt16BE(i).toString(16));
  return parts.join(":");
}

function extractSni(payload: Buffer): string | null {
  let offset = 0;
  while (offset + 5 <= payload.length) {
    const type = payload[offset];
    const length = payload.readUInt16BE(offset + 3);
    const record = payload.subarray(offset + 5, offset + 5 + length);
    offset += 5 + length;
    if (type !== 0x16 || record.length < 4 || record[0] !== 0x01) continue;
    const hello = record.subarray(4);
    if (hello.length < 35) continue;
    let pos = 34;
    const sessionLen = hello[pos];
    pos += 1 + sessionLen;
    if (pos + 2 > hello.length) continue;
    const cipherLen = hello.readUInt16BE(pos);
    pos += 2 + cipherLen;
    if (pos + 1 > hello.length) continue;
    const compressionLen = hello[pos];
    pos += 1 + compressionLen;
    if (pos + 2 > hello.length) continue;
    const extLen = hello.readUInt16BE(pos);
    pos += 2;
    const extEnd = Math.min(hello.length, pos + extLen);
    while (pos + 4 <= extEnd) {
      const extType = hello.readUInt16BE(pos);
      const extSize = hello.readUInt16BE(pos + 2);
      const ext = hello.subarray(pos + 4, pos + 4 + extSize);
      pos += 4 + extSize;
      if (extType !== 0 || ext.length < 5) continue;
      const nameLen = ext.readUInt16BE(3);
      if (ext.length < 5 + nameLen) continue;
      return ext.subarray(5, 5 + nameLen).toString("ascii");
    }
  }
  const fallback = payload.toString("latin1").match(/(?:[a-z0-9-]+\.)+(?:ru|com|net|org)\b/);
  return fallback ? fallback[0] : null;
}

function domainOf(conn: LiveConnection): string {
  if (conn.sni && conn.sni !== "?") return conn.sni;
  return `ip:${conn.remoteIp}`;
}

function createAnalyzer(valaamIps: Set<string>) {
  const live = new Map<string, LiveConnection>();
  const peaks = new Map<string, DomainConcurrency>();
  const processes = new Set<string>();

  const snapshot = (ts: string) => {
    const counts = new Map<string, number>();
    for (const conn of live.values()) {
      if (!conn.open) continue;
      const domain = domainOf(conn);
      const key = `${conn.role}|${domain}`;
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    for (const [key, count] of counts) {
      const [role, domain] = key.split("|") as [ConnectionRole, string];
      const prev = peaks.get(key);
      if (!prev || count > prev.maxConcurrent) {
        peaks.set(key, {
          role,
          domain,
          maxConcurrent: count,
          connections: prev?.connections || 0,
          peakAt: ts,
        });
      }
    }
  };

  const ingest = (packet: CapturedPacket) => {
    const tcp = parseTcp(packet.buf);
    if (!tcp) return;
    const outgoing = tcp.dport === 443 && valaamIps.has(tcp.dst);
    const incoming = tcp.sport === 443 && valaamIps.has(tcp.src);
    if (!outgoing && !incoming) return;

    const localPort = outgoing ? tcp.sport : tcp.dport;
    const remoteIp = outgoing ? tcp.dst : tcp.src;
    const key = `${packet.process}|${packet.pid}|${localPort}`;
    let conn = live.get(key);
    if (!conn) {
      conn = {
        role: roleOfProcess(packet.process),
        process: packet.process,
        pid: packet.pid,
        localPort,
        remoteIp,
        sni: "?",
        openedAt: packet.ts,
        closedAt: "",
        syn: false,
        open: false,
        hello: Buffer.alloc(0),
        helloPackets: 0,
      };
      live.set(key, conn);
    }

    processes.add(packet.process);
    if (outgoing && tcp.flags & 0x02) conn.syn = true;
    if (outgoing && conn.helloPackets < 8 && tcp.payload.length > 0) {
      conn.helloPackets += 1;
      conn.hello = Buffer.concat([conn.hello, tcp.payload]);
      const sni = extractSni(conn.hello);
      if (sni) conn.sni = sni;
    }

    if (tcp.flags & 0x05) {
      conn.open = false;
      conn.closedAt = packet.ts;
    } else if (tcp.flags & 0x02 || (tcp.payload.length > 0 && !conn.closedAt)) {
      conn.open = true;
    }
    snapshot(packet.ts);
  };

  const finish = (): CaptureAnalysis => {
    const connections: TrackedConnection[] = [];
    const totals = new Map<string, number>();
    for (const conn of live.values()) {
      const domain = domainOf(conn);
      connections.push({
        role: conn.role,
        process: conn.process,
        pid: conn.pid,
        localPort: conn.localPort,
        remoteIp: conn.remoteIp,
        sni: domain,
        openedAt: conn.openedAt,
        closedAt: conn.closedAt,
        syn: conn.syn,
      });
      const key = `${conn.role}|${domain}`;
      totals.set(key, (totals.get(key) || 0) + 1);
    }
    for (const [key, total] of totals) {
      const peak = peaks.get(key);
      if (peak) peak.connections = total;
      else {
        const [role, domain] = key.split("|") as [ConnectionRole, string];
        peaks.set(key, { role, domain, maxConcurrent: 0, connections: total, peakAt: "" });
      }
    }
    return {
      connections,
      concurrency: [...peaks.values()].sort((a, b) => `${a.role}${a.domain}`.localeCompare(`${b.role}${b.domain}`)),
      processes: [...processes].sort(),
    };
  };

  return { ingest, finish };
}

export function analyzeCaptureText(text: string, valaamIps: Set<string>): CaptureAnalysis {
  const analyzer = createAnalyzer(valaamIps);
  for (const packet of iterPackets(text)) analyzer.ingest(packet);
  return analyzer.finish();
}

export function formatAnalysis(analysis: CaptureAnalysis): string {
  const lines = ["Соединения к valaam:443:"];
  for (const conn of analysis.connections) {
    lines.push(
      `  ${conn.role.padEnd(6)} ${conn.process}(${conn.pid}) :${conn.localPort} ${conn.sni} ${conn.openedAt} -> ${conn.closedAt || "открыто"}`
    );
  }
  lines.push("Максимум одновременных соединений:");
  for (const row of analysis.concurrency) {
    lines.push(
      `  ${row.role} ${row.domain}: max=${row.maxConcurrent} всего=${row.connections} пик=${row.peakAt}`
    );
  }
  return lines.join("\n");
}

export async function analyzeCaptureFile(filePath: string, valaamIps: Set<string>): Promise<CaptureAnalysis> {
  const analyzer = createAnalyzer(valaamIps);
  for await (const packet of iterPacketsFromFile(filePath)) {
    analyzer.ingest(packet);
  }
  return analyzer.finish();
}

export interface PacketCaptureHandle {
  dir: string;
  textPath: string;
  stop: () => Promise<CaptureAnalysis>;
}

export async function startUsbPacketCapture(udid: string, artifactsDir: string): Promise<PacketCaptureHandle> {
  mkdirSync(artifactsDir, { recursive: true });
  const textPath = path.join(artifactsDir, "capture.pcap.txt");
  const pcapngPath = path.join(artifactsDir, "capture.pcapng");
  const errPath = path.join(artifactsDir, "capture.err");
  const textStream = createWriteStream(textPath);
  const errStream = createWriteStream(errPath);

  const child: ChildProcess = spawn(
    "python3",
    ["-m", "pymobiledevice3", "pcap", "--udid", udid, "--out", pcapngPath],
    { stdio: ["ignore", "pipe", "pipe"] }
  );
  child.stdout?.pipe(textStream);
  child.stderr?.pipe(errStream);

  const started = Date.now();
  while (Date.now() - started < 8000) {
    if (child.exitCode !== null) {
      throw new Error(`Захват пакетов завершился сразу: ${readFileSync(errPath, "utf8")}`);
    }
    if (existsSync(textPath) && statSync(textPath).size > 0) break;
    await new Promise((r) => setTimeout(r, 200));
  }

  const valaamIps = await resolveValaamIps();
  let stopped: CaptureAnalysis | null = null;
  return {
    dir: artifactsDir,
    textPath,
    stop: async () => {
      if (stopped) return stopped;
      if (child.exitCode === null) {
        child.kill("SIGINT");
        await new Promise<void>((resolve) => {
          const timer = setTimeout(() => {
            child.kill("SIGKILL");
            resolve();
          }, 4000);
          child.once("exit", () => {
            clearTimeout(timer);
            resolve();
          });
        });
      }
      textStream.end();
      errStream.end();
      await new Promise((r) => setTimeout(r, 200));
      stopped = await analyzeCaptureFile(textPath, valaamIps);
      writeFileSync(path.join(artifactsDir, "connections.txt"), formatAnalysis(stopped), "utf8");
      return stopped;
    },
  };
}

export function maxConcurrentFor(analysis: CaptureAnalysis, role: ConnectionRole, domain?: string): number {
  return analysis.concurrency
    .filter((row) => row.role === role && (domain ? row.domain === domain : true))
    .reduce((max, row) => Math.max(max, row.maxConcurrent), 0);
}

export function connectionCountFor(analysis: CaptureAnalysis, role: ConnectionRole): number {
  return analysis.connections.filter((conn) => conn.role === role).length;
}
