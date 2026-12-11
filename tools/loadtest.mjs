#!/usr/bin/env node
// AwesomeLivepoll load test: simulates many participants who join a presentation on their phones, answer
// every question and send reactions, while a presenter moves through the slides. Reports response times
// plus the server's CPU, memory and event loop delay.
//
//   node tools/loadtest.mjs --url https://poll.example.com --email admin@example.com --password '…' --participants 200
//
// With Docker (no Node needed on your computer):
//   docker run --rm -it --entrypoint node <image> tools/loadtest.mjs --url https://poll.example.com …
//
// It creates a temporary presentation called "Load test", plays it and deletes it afterwards.
import { io } from 'socket.io-client';
import { REACTIONS } from '../shared/slides.js';

// ---------------------------------------------------------------- options
const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(`--${name}`);
  if (i >= 0 && args[i + 1] !== undefined && !args[i + 1].startsWith('--')) return args[i + 1];
  if (i >= 0) return true;
  return process.env[`LP_${name.toUpperCase().replace(/-/g, '_')}`] ?? def;
};
if (args.includes('--help') || args.includes('-h')) {
  console.log(`AwesomeLivepoll load test

Options (or environment variables LP_URL, LP_EMAIL, LP_PASSWORD, ...):
  --url <url>              server address                     (default http://localhost:3000)
  --email <email>          account to log in with             (an administrator, to see server figures)
  --password <pw>          password of that account           (required)
  --participants <n>       number of simulated participants   (default 100)
  --join-rate <n>          participants joining per second    (default 10)
  --answer-time <s>        participants answer within … s     (default 8)
  --reactions <share>      share of participants that react   (default 0.3)
  --transport <t>          auto | websocket | polling         (default auto, like browsers)
  --keep                   keep the test presentation afterwards`);
  process.exit(0);
}
const URL_ = String(opt('url', 'http://localhost:3000')).replace(/\/+$/, '');
const EMAIL = String(opt('email', ''));
const PASSWORD = opt('password', '');
const PARTICIPANTS = Number(opt('participants', 100));
const JOIN_RATE = Number(opt('join-rate', 10));
const ANSWER_TIME = Number(opt('answer-time', 8));
const REACT_SHARE = Number(opt('reactions', 0.3));
const TRANSPORT = String(opt('transport', 'auto'));
const KEEP = args.includes('--keep') || process.env.LP_KEEP === '1';
if (!EMAIL || EMAIL === 'true' || !PASSWORD || PASSWORD === true) { console.error('Missing --email or --password (or LP_EMAIL / LP_PASSWORD). Use --help for all options.'); process.exit(2); }
if (!(PARTICIPANTS > 0 && JOIN_RATE > 0 && ANSWER_TIME > 0 && REACT_SHARE >= 0 && REACT_SHARE <= 1)) { console.error('Invalid numbers. Use --help.'); process.exit(2); }
if (PARTICIPANTS > 2000) console.warn('Note: the server accepts at most 2000 new participants per IP address per 10 minutes.\n');

const transports = TRANSPORT === 'websocket' ? ['websocket'] : TRANSPORT === 'polling' ? ['polling'] : undefined;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const now = () => performance.now();
const t0Run = now();
const elapsed = () => `${String(Math.round((now() - t0Run) / 1000)).padStart(4)}s`;

// ---------------------------------------------------------------- HTTP API
let cookie = '';
const cookieOf = (res) => (res.headers.getSetCookie?.() || []).map((c) => c.split(';')[0]).join('; ');
async function api(method, path, body, { auth = true } = {}) {
  const res = await fetch(`${URL_}/api${path}`, {
    method,
    headers: { 'X-LivePoll': '1', ...(body ? { 'Content-Type': 'application/json' } : {}), ...(auth && cookie ? { cookie } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) { const e = new Error(`${method} ${path}: HTTP ${res.status} ${json?.error || ''}`); e.status = res.status; e.code = json?.error; throw e; }
  return { json, res };
}

// ---------------------------------------------------------------- statistics helpers
const pct = (arr, p) => {
  if (!arr.length) return null;
  const s = [...arr].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)];
};
const fmt = (v) => (v == null ? '   –' : `${Math.round(v)}`.padStart(4));
const latencyRow = (label, arr) => `  ${label.padEnd(44)} ${fmt(pct(arr, 50))} ${fmt(pct(arr, 95))} ${fmt(pct(arr, 99))} ${fmt(arr.length ? Math.max(...arr) : null)}   (${arr.length})`;

const server = { samples: [] };
async function pollStats() {
  try { const { json } = await api('GET', '/admin/stats'); server.samples.push(json); return json; } catch { return null; }
}

// ---------------------------------------------------------------- measurements
const errors = {};
const countError = (code) => { errors[code] = (errors[code] || 0) + 1; };
const L = { join: [], slide: [], answer: [], presenter: [] };
const LABELS = {
  join: 'join (code → first screen)',
  slide: 'new slide on all phones (after Next)',
  answer: 'answer accepted',
  presenter: 'answer visible on presenter screen',
};
const waiters = new Set();
const notify = () => { for (const w of waiters) w(); };
let playing = true;

// ---------------------------------------------------------------- simulated participants
const bots = [];
function makeBot(i, code, pid) {
  const bot = { id: i, joined: false, arrivals: new Map(), slides: new Map(), disconnects: 0 };
  bot.join = async () => {
    const t = now();
    let token = '';
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        const { res } = await api('POST', '/join', { code }, { auth: false });
        token = cookieOf(res);
        break;
      } catch (e) {
        if (e.status === 429) { countError('join_rate_limited (retried)'); await sleep(3000); continue; }
        countError(`join_${e.code || e.status || 'failed'}`);
        return false;
      }
    }
    if (!token) { countError('join_rate_limited'); return false; }
    return new Promise((resolve) => {
      const socket = io(URL_, {
        forceNew: true, reconnection: true, auth: { role: 'audience', presentationId: pid },
        extraHeaders: { cookie: token }, ...(transports ? { transports } : {}),
      });
      bot.socket = socket;
      const timer = setTimeout(() => { countError('join_timeout'); resolve(false); }, 20000);
      socket.on('connect_error', (e) => countError(`connect_error ${e.message}`));
      socket.on('disconnect', () => { if (bot.joined && playing) bot.disconnects += 1; });
      socket.on('state', (s) => {
        if (!bot.joined) { bot.joined = true; clearTimeout(timer); L.join.push(now() - t); resolve(true); }
        if (s.slide) {
          if (!bot.arrivals.has(s.slide.id)) bot.arrivals.set(s.slide.id, now());
          bot.slides.set(s.slide.id, s.slide);
        }
        notify();
      });
    });
  };
  bot.answer = (slide) => {
    const d = slide.data;
    const pick = (list) => list[Math.floor(Math.random() * list.length)];
    const value = slide.type === 'multiple_choice' ? { choices: [pick(d.options).id] }
      : slide.type === 'wordcloud' ? { words: [pick(['Energy', 'Teamwork', 'Focus', 'Fun', 'Growth', 'Coffee', 'Ideas', 'Speed'])] }
        : slide.type === 'open' ? { text: `Answer from participant ${i + 1}` }
          : { ratings: Object.fromEntries(d.statements.map((st) => [st.id, d.min + Math.floor(Math.random() * (d.max - d.min + 1))])) };
    const t = now();
    return new Promise((resolve) => {
      bot.socket.timeout(15000).emit('answer', { slideId: slide.id, value }, (err, r) => {
        if (err) { countError('answer_timeout'); return resolve(null); }
        if (r?.error) { countError(`answer_${r.error}`); return resolve(null); }
        L.answer.push(now() - t);
        resolve(now());
      });
    });
  };
  return bot;
}

/** Wait until every joined participant shows `slideId`, and record how long that took. */
function waitForSlide(slideId, since, timeoutMs = 30000) {
  return new Promise((resolve) => {
    const check = () => {
      const active = bots.filter((b) => b.joined);
      if (active.every((b) => b.arrivals.has(slideId))) { done(); return true; }
      return false;
    };
    const done = () => {
      waiters.delete(check);
      clearTimeout(timer);
      for (const b of bots) if (b.arrivals.has(slideId)) L.slide.push(Math.max(0, b.arrivals.get(slideId) - since));
      resolve();
    };
    const timer = setTimeout(() => { countError('missed_slide'); done(); }, timeoutMs);
    waiters.add(check);
    check();
  });
}

// ---------------------------------------------------------------- the test presentation
async function createPresentation() {
  const { json: { id } } = await api('POST', '/presentations', { title: 'Load test' });
  const get = async () => (await api('GET', `/presentations/${id}`)).json;
  let { presentation, slides } = await get();
  for (const type of ['wordcloud', 'open', 'scale']) {
    slides = (await api('POST', `/presentations/${id}/slides`, { type, afterId: slides[slides.length - 1].id })).json.slides;
  }
  const put = (s, data) => api('PUT', `/slides/${s.id}`, { data: { ...s.data, ...data } });
  const [, mc, wc, open, scale] = slides;
  await put(mc, { title: 'Load test: multiple choice', options: mc.data.options.map((o, i) => ({ ...o, label: `Option ${'ABC'[i]}` })), showResultsOnPhones: true });
  await put(wc, { title: 'Load test: word cloud' });
  await put(open, { title: 'Load test: open question', moderation: false, resultsMode: 'live' });
  await put(scale, { title: 'Load test: scale', statements: scale.data.statements.map((s, i) => ({ ...s, label: `Statement ${i + 1}` })) });
  ({ presentation, slides } = await get());
  return { id, code: presentation.joinCode, slides };
}

// ---------------------------------------------------------------- run
async function main() {
  console.log(`AwesomeLivepoll load test → ${URL_}`);
  console.log(`${PARTICIPANTS} participants · join rate ${JOIN_RATE}/s · answers within ${ANSWER_TIME}s · transport ${TRANSPORT}\n`);

  const { json: login, res } = await api('POST', '/auth/login', { email: EMAIL, password: PASSWORD }).catch((e) => {
    throw new Error(e.status === 401 ? 'login failed: wrong email or password' : e.message);
  });
  cookie = cookieOf(res);
  if (login.user.mustChangePassword) throw new Error('this account still has a temporary password: log in once in the browser and choose your own password first');
  const settings = (await api('GET', '/settings')).json;
  const first = await pollStats();
  console.log(`Server version ${settings.version?.version || '?'}${first ? '' : ' · server figures unavailable (log in as an administrator to see CPU and memory)'}`);

  // Netwerk-rondreis tussen deze computer en de server: die zit in elke responstijd hieronder.
  const rttSamples = [];
  for (let i = 0; i < 10; i++) {
    const t = now();
    await fetch(`${URL_}/healthz`).then((r) => r.arrayBuffer()).catch(() => {});
    rttSamples.push(now() - t);
  }
  const RTT = Math.round(pct(rttSamples, 50));
  console.log(`Network round trip to the server: ~${RTT} ms (included in every response time below)`);

  const pres = await createPresentation();
  const stopStats = { stop: false };
  const statsLoop = (async () => {
    while (!stopStats.stop) {
      await sleep(2000);
      const s = await pollStats();
      const joined = bots.filter((b) => b.joined).length;
      if (s) console.log(`${elapsed()}  participants ${String(joined).padStart(4)}/${PARTICIPANTS}  |  server CPU ${String(s.cpuPercent).padStart(5)}%  RAM ${String(s.memory.rssMB).padStart(6)} MB  event-loop p99 ${String(s.eventLoopDelayMs.p99).padStart(5)} ms  sockets ${s.sockets}`);
      else console.log(`${elapsed()}  participants ${joined}/${PARTICIPANTS}`);
    }
  })();

  let presenter;
  let reactionsSent = 0;
  let reactionsSeen = 0;
  try {
    // Presenter: the presentation screen (display), so participants can answer.
    presenter = io(URL_, { forceNew: true, auth: { role: 'presenter', presentationId: pres.id, display: true }, extraHeaders: { cookie }, ...(transports ? { transports } : {}) });
    let hostState = null;
    const results = new Map(); // slideId -> latest total
    const resultListeners = new Set();
    presenter.on('state', (s) => { hostState = s.state; });
    presenter.on('results', (r) => { results.set(r.slideId, r.results?.total ?? 0); for (const f of resultListeners) f(r); });
    presenter.on('reaction', () => { reactionsSeen += 1; });
    await new Promise((resolve, reject) => {
      presenter.once('connect', resolve);
      presenter.once('connect_error', (e) => reject(new Error(`presenter could not connect: ${e.message}`)));
    });

    // Ramp up
    console.log(`\nJoining ${PARTICIPANTS} participants…`);
    const joins = [];
    for (let i = 0; i < PARTICIPANTS; i++) {
      const bot = makeBot(i, pres.code, pres.id);
      bots.push(bot);
      joins.push(bot.join());
      await sleep(1000 / JOIN_RATE);
    }
    await Promise.all(joins);
    const joinedCount = bots.filter((b) => b.joined).length;
    console.log(`${joinedCount} of ${PARTICIPANTS} participants joined.\n`);
    if (!joinedCount) throw new Error('no participants could join');
    await sleep(1500);

    // Play every question slide
    const questions = pres.slides.slice(1);
    for (const [q, slide] of questions.entries()) {
      console.log(`${elapsed()}  slide ${q + 1}/${questions.length}: ${slide.type}`);
      const t = now();
      presenter.emit('next');
      await waitForSlide(slide.id, t);
      if (hostState?.slideId !== slide.id) await sleep(200);

      // Answers at random moments; some participants also react.
      const acks = [];
      const active = bots.filter((b) => b.joined);
      let pending = 0;
      const seen = { n: 0 };
      const onResults = (r) => {
        if (r.slideId !== slide.id) return;
        const total = r.results?.total ?? 0;
        const sorted = acks.slice().sort((a, b) => a - b);
        const at = now();
        while (seen.n < Math.min(total, sorted.length)) { L.presenter.push(at - sorted[seen.n]); seen.n += 1; }
      };
      resultListeners.add(onResults);
      await Promise.all(active.map((b) => new Promise((resolve) => {
        const s = b.slides.get(slide.id) || slide;
        if (Math.random() < REACT_SHARE) setTimeout(() => { b.socket.emit('react', { emoji: REACTIONS[Math.floor(Math.random() * REACTIONS.length)] }); reactionsSent += 1; }, Math.random() * ANSWER_TIME * 1000);
        pending += 1;
        setTimeout(async () => { const at = await b.answer(s); if (at) acks.push(at); pending -= 1; resolve(); }, Math.random() * ANSWER_TIME * 1000);
      })));
      // Wait until the presenter screen shows every accepted answer.
      const deadline = now() + 15000;
      while ((results.get(slide.id) ?? 0) < acks.length && now() < deadline) await sleep(50);
      if ((results.get(slide.id) ?? 0) < acks.length) countError('presenter_missing_answers');
      resultListeners.delete(onResults);
      await sleep(500);
    }
    playing = false;
  } finally {
    playing = false;
    stopStats.stop = true;
    await statsLoop;
    presenter?.close();
    bots.forEach((b) => b.socket?.close());
    if (!KEEP) await api('DELETE', `/presentations/${pres.id}`).catch(() => {});
  }

  // ---------------------------------------------------------------- report
  const joined = bots.filter((b) => b.joined).length;
  const disconnects = bots.reduce((s, b) => s + b.disconnects, 0);
  console.log('\n================ RESULTS ================');
  console.log(`Participants joined: ${joined}/${PARTICIPANTS}    disconnects during the test: ${disconnects}    reactions: ${reactionsSeen}/${reactionsSent} arrived`);
  console.log(`\n${'Response times in ms'.padEnd(46)} p50  p95  p99  max   (count)`);
  for (const k of Object.keys(LABELS)) console.log(latencyRow(LABELS[k], L[k]));
  const peaks = server.samples.slice(1);
  if (peaks.length) {
    const max = (f) => Math.max(...peaks.map(f));
    console.log('\nServer (peak during the test)');
    console.log(`  CPU            ${max((s) => s.cpuPercent)} % of one core`);
    console.log(`  RAM            ${max((s) => s.memory.rssMB)} MB  (at start ${server.samples[0].memory.rssMB} MB)`);
    console.log(`  event loop p99 ${max((s) => s.eventLoopDelayMs.p99)} ms  (max ${max((s) => s.eventLoopDelayMs.max)} ms)`);
  }
  const errList = Object.entries(errors);
  console.log(`\nErrors: ${errList.length ? errList.map(([k, v]) => `${k} ×${v}`).join(', ') : 'none'}`);
  console.log(`\nNetwork round trip to the server: ~${RTT} ms. "New slide", "answer accepted" and "presenter screen" include one round trip;`);
  console.log('joining also includes setting up the (secure) connection, which takes extra round trips. The verdict on the Server status page subtracts the network.');
  console.log('How to read this: response times under ~250 ms feel instant; under ~1000 ms is fine for a live poll.');
  console.log('The presenter screen updates at most every 300 ms, so ~300–600 ms there is expected.');
  console.log('Event loop p99 above ~100 ms or CPU near 100 % means the server is at its limit.');
  const passed = joined === PARTICIPANTS && !errList.some(([k]) => !k.includes('retried'));

  // Store the result on the server, so it appears under Server status.
  const summarise = (arr) => ({ p50: pct(arr, 50), p95: pct(arr, 95), p99: pct(arr, 99), max: arr.length ? Math.max(...arr) : null, count: arr.length });
  const peakOf = (f) => (peaks.length ? Math.max(...peaks.map(f)) : null);
  const summary = {
    participantsRequested: PARTICIPANTS, participantsJoined: joined, slides: pres.slides.length - 1, transport: TRANSPORT, rttMs: RTT,
    durationS: Math.round((now() - t0Run) / 1000), disconnects, reactions: reactionsSeen, passed,
    latencies: Object.fromEntries(Object.keys(LABELS).map((k) => [k, summarise(L[k])])), errors,
    server: {
      cpuPeak: peakOf((s) => s.cpuPercent), rssStartMB: server.samples[0]?.memory.rssMB ?? null, rssPeakMB: peakOf((s) => s.memory.rssMB),
      loopP99Peak: peakOf((s) => s.eventLoopDelayMs.p99), loopMaxPeak: peakOf((s) => s.eventLoopDelayMs.max),
    },
  };
  try {
    await api('POST', '/admin/loadtests', summary);
    console.log('\nSaved: see Server status in the app for this result.');
  } catch {
    console.log('\n(Result not saved on the server: an administrator account is needed for that.)');
  }
  console.log(passed ? '\nPASSED' : '\nFAILED');
  process.exit(passed ? 0 : 1);
}

main().catch((e) => {
  console.error(`\nLoad test failed: ${e.message}`);
  process.exit(1);
});
