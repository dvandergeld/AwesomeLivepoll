// Servergezondheid voor beheerders: de server meet zichzelf elke 2 s en bewaart 15 minuten geschiedenis,
// zodat de pagina Serverstatus ook terugkijkt en meerdere kijkers elkaars cijfers niet beïnvloeden.
import fs from 'node:fs';
import os from 'node:os';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import { live } from './realtime.js';

export const SAMPLE_INTERVAL_MS = 2000;
const HISTORY = (15 * 60 * 1000) / SAMPLE_INTERVAL_MS;

const loop = monitorEventLoopDelay({ resolution: 2 });
loop.enable();
let lastCpu = process.cpuUsage();
let lastTime = process.hrtime.bigint();
const samples = [];

const mb = (n) => Math.round((n / 1024 / 1024) * 10) / 10;
const ms = (ns) => Math.round((ns / 1e6) * 10) / 10;

/** Geheugenlimiet van de container (cgroup v2 of v1), of null als er geen limiet is. */
function readMemoryLimit() {
  for (const file of ['/sys/fs/cgroup/memory.max', '/sys/fs/cgroup/memory/memory.limit_in_bytes']) {
    try {
      const raw = fs.readFileSync(file, 'utf8').trim();
      const n = Number(raw);
      if (raw !== 'max' && Number.isFinite(n) && n > 0 && n < os.totalmem() * 2) return mb(n);
    } catch { /* niet beschikbaar */ }
  }
  return null;
}
const memoryLimitMB = readMemoryLimit();

function takeSample() {
  const t = process.hrtime.bigint();
  const cpu = process.cpuUsage(lastCpu);
  const elapsedUs = Number(t - lastTime) / 1000;
  lastCpu = process.cpuUsage();
  lastTime = t;
  const mem = process.memoryUsage();
  const sample = {
    t: Date.now(),
    cpuPercent: elapsedUs > 0 ? Math.round(((cpu.user + cpu.system) / elapsedUs) * 1000) / 10 : 0, // van één core
    memory: { rssMB: mb(mem.rss), heapUsedMB: mb(mem.heapUsed) },
    eventLoopDelayMs: { p50: ms(loop.percentile(50)), p99: ms(loop.percentile(99)), max: ms(loop.max) },
    ...live.stats(),
  };
  loop.reset();
  samples.push(sample);
  if (samples.length > HISTORY) samples.shift();
  return sample;
}

setInterval(takeSample, SAMPLE_INTERVAL_MS).unref();

/** Laatste meting (vorm die tools/loadtest.mjs gebruikt). */
export function serverStats(extra = {}) {
  const latest = samples[samples.length - 1] || takeSample();
  return { ...latest, uptimeS: Math.round(process.uptime()), memoryLimitMB, ...extra };
}

/** Metingen nieuwer dan `since` (ms), plus vaste gegevens over de server. */
export function statusSince(since = 0) {
  if (!samples.length) takeSample();
  return {
    samples: samples.filter((s) => s.t > since),
    intervalMs: SAMPLE_INTERVAL_MS,
    memoryLimitMB,
    uptimeS: Math.round(process.uptime()),
    node: process.version,
  };
}
