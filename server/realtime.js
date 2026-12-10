import { Server } from 'socket.io';
import { db, now, parseJson } from './db.js';
import { userFromCookieHeader } from './auth.js';
import { parseCookies, sha256, sameOrigin, audienceCookie } from './security.js';
import * as M from './model.js';
import * as S from './sessions.js';
import { isQuestion, REACTIONS } from '../shared/slides.js';

let io = null;
const states = new Map(); // presentationId -> live state
const timers = new Map(); // presentationId -> timeout
const dirty = new Map(); // presentationId -> timeout (throttle van resultaat-updates)
const audience = new Map(); // presentationId -> Map(participantId -> aantal sockets)
const presenters = new Map(); // presentationId -> aantal presentatie-sockets
const presentingGrace = new Map();

const presRoom = (pid) => `pres:${pid}`;
const audRoom = (pid) => `aud:${pid}`;

/* ---------- Status ---------- */
function freshStateFor(slide) {
  const q = slide && isQuestion(slide.type);
  const d = slide?.data || {};
  return {
    slideId: slide?.id || null,
    votingOpen: Boolean(q),
    resultsVisible: Boolean(q && d.resultsMode === 'live'),
    timerEndsAt: q && d.timer > 0 && d.timerAutoStart ? now() + d.timer * 1000 : null,
    timerPausedLeft: null,
    qrVisible: false,
    spotlightId: null,
    openDisplay: null,
    showNames: null, // null = instelling van de slide volgen
    presenting: false,
  };
}

function getState(pid) {
  let st = states.get(pid);
  if (!st) {
    const row = db.prepare('SELECT live_state FROM presentations WHERE id = ?').get(pid);
    st = parseJson(row?.live_state, null);
    if (st) { st.presenting = false; if (st.timerEndsAt && st.timerEndsAt < now()) st.timerEndsAt = null; }
    else st = freshStateFor(M.getSlides(pid)[0]);
    states.set(pid, st);
    scheduleTimer(pid);
  }
  // Huidige slide verwijderd? Terugvallen op de eerste slide.
  if (!st.slideId || !M.getSlide(st.slideId) || M.getSlide(st.slideId).presentationId !== pid) {
    Object.assign(st, freshStateFor(M.getSlides(pid)[0]), { presenting: st.presenting });
  }
  return st;
}

function saveState(pid) {
  const st = states.get(pid);
  if (st) db.prepare('UPDATE presentations SET live_state = ? WHERE id = ?').run(JSON.stringify(st), pid);
}

function scheduleTimer(pid) {
  clearTimeout(timers.get(pid));
  timers.delete(pid);
  const st = states.get(pid);
  if (!st?.timerEndsAt) return;
  const t = setTimeout(() => onTimerEnd(pid), Math.max(0, st.timerEndsAt - now()));
  timers.set(pid, t);
}

function onTimerEnd(pid) {
  const st = states.get(pid);
  if (!st) return;
  const slide = M.getSlide(st.slideId);
  st.timerEndsAt = null;
  st.votingOpen = false;
  if (slide && slide.data.resultsMode === 'after_timer') st.resultsVisible = true;
  saveState(pid);
  broadcast(pid);
}

/* ---------- Payloads ---------- */
const publicSlide = (s) => {
  if (!s) return null;
  const { notes, correct, ...data } = s.data;
  return { id: s.id, type: s.type, data };
};

function presenterPayload(pid) {
  const pres = M.getPresentation(pid);
  const slides = M.getSlides(pid);
  const st = getState(pid);
  const current = slides.find((s) => s.id === st.slideId);
  return {
    presentation: M.withPresenter(pres),
    theme: M.getTheme(pres.themeId),
    slides,
    state: st,
    results: current ? { [current.id]: M.computeResults(current, { includeAll: true }) } : {},
    participants: audience.get(pid)?.size || 0,
    joined: S.joinedCount(pid),
    serverNow: now(),
  };
}

function audienceCanSeeResults(pres, slide, st) {
  return Boolean(st.resultsVisible && slide && isQuestion(slide.type) && (pres.settings.audienceSeesResults || slide.data.showResultsOnPhones));
}

const namesVisible = (slide, st) => (st.showNames ?? slide.data.showNames) !== false;
/** Resultaten voor deelnemers: bij open vragen zonder namen als die verborgen zijn. */
function publicResults(slide, st) {
  const r = M.computeResults(slide);
  if (r?.type === 'open' && !namesVisible(slide, st)) r.items = r.items.map(({ name, ...rest }) => rest);
  return r;
}

const myResponseStmt = () => db.prepare('SELECT value, status FROM responses WHERE slide_id = ? AND participant_id = ?');
const slideResponsesStmt = () => db.prepare('SELECT participant_id, value FROM responses WHERE slide_id = ?');

function audiencePayloadBase(pid) {
  const pres = M.getPresentation(pid);
  const slides = M.getSlides(pid);
  const st = getState(pid);
  const slide = slides.find((s) => s.id === st.slideId);
  const showResults = audienceCanSeeResults(pres, slide, st);
  return {
    presentation: { title: pres.title, language: pres.language, reactions: pres.settings.reactions, presenter: M.getPresenter(pres) },
    theme: M.getTheme(pres.themeId),
    slide: publicSlide(slide),
    slideIndex: slides.indexOf(slide),
    slideCount: slides.length,
    state: { votingOpen: st.votingOpen, timerEndsAt: st.timerEndsAt, presenting: st.presenting },
    results: showResults ? publicResults(slide, st) : null,
    correct: showResults && slide.type === 'multiple_choice' ? slide.data.correct : [],
    serverNow: now(),
  };
}

function withMyResponse(base, participantId) {
  if (!base.slide || !isQuestion(base.slide.type)) return { ...base, myResponse: null };
  const r = myResponseStmt().get(base.slide.id, participantId);
  return { ...base, myResponse: r ? parseJson(r.value, null) : null };
}

/* ---------- Broadcasts ---------- */
async function broadcast(pid) {
  if (!io || !M.getPresentation(pid)) return; // presentatie intussen verwijderd
  io.to(presRoom(pid)).emit('state', presenterPayload(pid));
  const base = audiencePayloadBase(pid);
  base.serverNow = now();
  // Geen vraag: iedereen krijgt hetzelfde bericht, één keer opgebouwd.
  if (!base.slide || !isQuestion(base.slide.type)) { io.to(audRoom(pid)).emit('state', { ...base, myResponse: null }); return; }
  // Wel een vraag: alle antwoorden in één query ophalen in plaats van één query per telefoon.
  const mine = new Map(slideResponsesStmt().all(base.slide.id).map((r) => [r.participant_id, r.value]));
  const none = { ...base, myResponse: null };
  const sockets = await io.in(audRoom(pid)).fetchSockets();
  for (const s of sockets) {
    const v = mine.get(s.data.participantId);
    s.emit('state', v === undefined ? none : { ...base, myResponse: parseJson(v, null) });
  }
}

function scheduleResults(pid) {
  if (dirty.has(pid)) return;
  dirty.set(pid, setTimeout(() => {
    dirty.delete(pid);
    if (!M.getPresentation(pid)) return;
    const st = getState(pid);
    const slide = M.getSlide(st.slideId);
    if (!slide) return;
    io.to(presRoom(pid)).emit('results', {
      slideId: slide.id,
      results: M.computeResults(slide, { includeAll: true }),
      participants: audience.get(pid)?.size || 0,
    });
    const pres = M.getPresentation(pid);
    if (audienceCanSeeResults(pres, slide, st)) {
      io.to(audRoom(pid)).emit('results', { slideId: slide.id, results: publicResults(slide, st) });
    }
  }, 300));
}

// Samengevoegd per 250 ms: als honderden mensen tegelijk binnenkomen, krijgt de presentator niet honderden berichten.
const presenceTimers = new Map();
function emitPresence(pid) {
  if (presenceTimers.has(pid)) return;
  presenceTimers.set(pid, setTimeout(() => {
    presenceTimers.delete(pid);
    io.to(presRoom(pid)).emit('presence', { participants: audience.get(pid)?.size || 0, joined: S.joinedCount(pid) });
  }, 250));
}

function setPresenting(pid) {
  if (!M.getPresentation(pid)) return;
  const st = getState(pid);
  const count = presenters.get(pid) || 0;
  clearTimeout(presentingGrace.get(pid));
  if (count > 0 && !st.presenting) { st.presenting = true; broadcast(pid); }
  if (count === 0 && st.presenting) {
    // Korte wachttijd zodat een netwerkhapering niet direct een wachtscherm bij deelnemers toont.
    presentingGrace.set(pid, setTimeout(() => {
      if ((presenters.get(pid) || 0) === 0) { st.presenting = false; saveState(pid); broadcast(pid); }
    }, 8000));
  }
}

/* ---------- Acties van presentator ---------- */
function gotoSlide(pid, slideId) {
  const slide = M.getSlide(slideId);
  if (!slide || slide.presentationId !== pid) return;
  const prev = getState(pid);
  const next = { ...freshStateFor(slide), presenting: prev.presenting, qrVisible: false };
  // Al gestemd en timer is eerder afgelopen? Dan niet automatisch opnieuw starten bij terugbladeren.
  states.set(pid, next);
  scheduleTimer(pid);
  saveState(pid);
  broadcast(pid);
}

function presenterAction(socket, event, payload = {}) {
  const pid = socket.data.pid;
  const st = getState(pid);
  const slides = M.getSlides(pid);
  const idx = slides.findIndex((s) => s.id === st.slideId);
  const slide = slides[idx];
  switch (event) {
    case 'goto': if (typeof payload.slideId === 'string') gotoSlide(pid, payload.slideId); return;
    case 'next': if (idx < slides.length - 1) gotoSlide(pid, slides[idx + 1].id); return;
    case 'prev': if (idx > 0) gotoSlide(pid, slides[idx - 1].id); return;
    case 'timer:start': {
      const secs = slide?.data.timer > 0 ? slide.data.timer : 30;
      st.timerEndsAt = now() + (st.timerPausedLeft ?? secs * 1000);
      st.timerPausedLeft = null;
      st.votingOpen = true;
      break;
    }
    case 'timer:pause':
      if (!st.timerEndsAt) return;
      st.timerPausedLeft = Math.max(0, st.timerEndsAt - now());
      st.timerEndsAt = null;
      break;
    case 'timer:stop': st.timerEndsAt = null; st.timerPausedLeft = null; break;
    case 'timer:add': {
      const s = Number(payload.seconds);
      if (!Number.isFinite(s) || Math.abs(s) > 600 || !st.timerEndsAt) return;
      st.timerEndsAt = Math.max(now() + 1000, st.timerEndsAt + s * 1000);
      break;
    }
    case 'voting:set': st.votingOpen = Boolean(payload.open); if (!st.votingOpen) { st.timerEndsAt = null; st.timerPausedLeft = null; } break;
    case 'results:set': st.resultsVisible = Boolean(payload.visible); break;
    case 'qr:set': st.qrVisible = Boolean(payload.visible); break;
    case 'open:display':
      if (!['cards', 'spotlight', 'list'].includes(payload.mode)) return;
      st.openDisplay = payload.mode;
      break;
    case 'open:spotlight': {
      const id = payload.id === null ? null : Number(payload.id);
      if (id !== null && !db.prepare('SELECT 1 FROM responses WHERE id = ? AND slide_id = ?').get(id, st.slideId)) return;
      st.spotlightId = id;
      if (id !== null) {
        db.prepare("UPDATE responses SET status = 'approved' WHERE id = ?").run(id);
        st.openDisplay = 'spotlight';
        st.resultsVisible = true;
      }
      break;
    }
    case 'open:status': {
      const id = Number(payload.id);
      if (!['approved', 'hidden', 'pending'].includes(payload.status)) return;
      db.prepare('UPDATE responses SET status = ? WHERE id = ? AND slide_id = ?').run(payload.status, id, st.slideId);
      if (payload.status !== 'approved' && st.spotlightId === id) st.spotlightId = null;
      break;
    }
    case 'open:names': st.showNames = Boolean(payload.visible); break;
    case 'open:approveAll':
      db.prepare("UPDATE responses SET status = 'approved' WHERE slide_id = ? AND status = 'pending'").run(st.slideId);
      break;
    case 'results:resetSlide':
      db.prepare('DELETE FROM responses WHERE slide_id = ?').run(st.slideId);
      st.spotlightId = null;
      break;
    default: return;
  }
  saveState(pid);
  broadcast(pid);
}

/* ---------- Acties van deelnemers ---------- */
function handleAnswer(socket, payload, ack) {
  const reply = typeof ack === 'function' ? ack : () => {};
  const { pid, participantId } = socket.data;
  if (!allow(socket, 'answer', 6, 10_000)) return reply({ error: 'rate_limited' });
  const st = getState(pid);
  if (!payload || payload.slideId !== st.slideId) return reply({ error: 'not_current' });
  if (!st.votingOpen || !st.presenting) return reply({ error: 'closed' });
  const slide = M.getSlide(st.slideId);
  let value;
  try { value = M.validateResponse(slide, payload.value); } catch { return reply({ error: 'invalid' }); }
  const existing = db.prepare('SELECT id FROM responses WHERE slide_id = ? AND participant_id = ?').get(slide.id, participantId);
  if (existing && !slide.data.allowChange) return reply({ error: 'already_answered' });
  const status = slide.type === 'open' && slide.data.moderation ? 'pending' : 'approved';
  if (existing) {
    db.prepare('UPDATE responses SET value = ?, status = ?, updated_at = ? WHERE id = ?').run(JSON.stringify(value), status, now(), existing.id);
  } else {
    db.prepare('INSERT INTO responses (slide_id, participant_id, value, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(slide.id, participantId, JSON.stringify(value), status, now(), now());
  }
  reply({ ok: true, myResponse: value });
  scheduleResults(pid);
}

function handleReaction(socket, payload) {
  const { pid } = socket.data;
  if (!allow(socket, 'react', 4, 3000)) return;
  if (!REACTIONS.includes(payload?.emoji)) return;
  const pres = M.getPresentation(pid);
  if (!pres?.settings.reactions) return;
  io.to(presRoom(pid)).emit('reaction', { emoji: payload.emoji, id: Math.random().toString(36).slice(2) });
}

/**
 * Sliding-window rate limiter per deelnemer (niet per socket), zodat extra verbindingen
 * openen geen extra antwoorden of reacties oplevert.
 */
const buckets = new Map();
function allow(socket, key, max, windowMs) {
  const id = `${socket.data.pid}:${socket.data.participantId}:${key}`;
  const t = now();
  const list = (buckets.get(id) || []).filter((x) => t - x < windowMs);
  if (list.length >= max) { buckets.set(id, list); return false; }
  list.push(t);
  buckets.set(id, list);
  return true;
}
setInterval(() => {
  const t = now();
  for (const [k, list] of buckets) if (!list.length || t - list[list.length - 1] > 60_000) buckets.delete(k);
}, 60_000).unref();

/** Presentator-sockets blijven alleen geldig zolang de inlogsessie en de toegang dat zijn. */
function presenterStillAllowed(socket) {
  const user = userFromCookieHeader(socket.handshake.headers.cookie);
  const pres = M.getPresentation(socket.data.pid);
  return Boolean(user && !user.must_change_password && user.id === socket.data.userId && M.canAccess(user, pres));
}

/* ---------- Socket.IO setup ---------- */
export function initRealtime(httpServer) {
  io = new Server(httpServer, {
    serveClient: false,
    maxHttpBufferSize: 32 * 1024,
    allowRequest: (req, cb) => cb(null, sameOrigin(req.headers.origin, req.headers.host)),
  });

  io.use((socket, next) => {
    const { role, presentationId } = socket.handshake.auth || {};
    if (typeof presentationId !== 'string' || presentationId.length > 40) return next(new Error('bad_request'));
    const pres = M.getPresentation(presentationId);
    if (!pres) return next(new Error('not_found'));
    if (role === 'presenter') {
      const user = userFromCookieHeader(socket.handshake.headers.cookie);
      if (!user || user.must_change_password || !M.canAccess(user, pres)) return next(new Error('unauthorized'));
      socket.data = { role, pid: pres.id, userId: user.id, display: Boolean(socket.handshake.auth.display) };
      return next();
    }
    if (role === 'audience') {
      const token = parseCookies(socket.handshake.headers.cookie)[audienceCookie(pres.id)];
      const p = token && db.prepare('SELECT id FROM participants WHERE token_hash = ? AND presentation_id = ?').get(sha256(token), pres.id);
      if (!p) return next(new Error('unauthorized'));
      socket.data = { role, pid: pres.id, participantId: p.id };
      return next();
    }
    next(new Error('bad_request'));
  });

  io.on('connection', (socket) => {
    const { role, pid } = socket.data;
    if (role === 'presenter') {
      socket.join(presRoom(pid));
      if (socket.data.display) { presenters.set(pid, (presenters.get(pid) || 0) + 1); setPresenting(pid); }
      socket.emit('state', presenterPayload(pid));
      for (const ev of ['goto', 'next', 'prev', 'timer:start', 'timer:pause', 'timer:stop', 'timer:add', 'voting:set', 'results:set', 'qr:set',
        'open:display', 'open:spotlight', 'open:status', 'open:approveAll', 'open:names', 'results:resetSlide']) {
        socket.on(ev, (payload) => {
          try {
            if (!presenterStillAllowed(socket)) { socket.emit('auth:expired'); socket.disconnect(true); return; }
            presenterAction(socket, ev, payload || {});
          } catch (e) { console.error(e); }
        });
      }
      socket.on('disconnect', () => {
        if (socket.data.display) { presenters.set(pid, Math.max(0, (presenters.get(pid) || 1) - 1)); setPresenting(pid); }
      });
    } else {
      socket.join(audRoom(pid));
      S.touchParticipant(pid, socket.data.participantId);
      const map = audience.get(pid) || new Map();
      audience.set(pid, map);
      map.set(socket.data.participantId, (map.get(socket.data.participantId) || 0) + 1);
      emitPresence(pid);
      socket.emit('state', withMyResponse(audiencePayloadBase(pid), socket.data.participantId));
      socket.on('answer', (payload, ack) => { try { handleAnswer(socket, payload, ack); } catch (e) { console.error(e); } });
      socket.on('react', (payload) => handleReaction(socket, payload));
      socket.on('disconnect', () => {
        const n = (map.get(socket.data.participantId) || 1) - 1;
        if (n <= 0) map.delete(socket.data.participantId); else map.set(socket.data.participantId, n);
        emitPresence(pid);
      });
    }
  });
  // Periodiek nalopen: uitgelogd, wachtwoord gewijzigd, account verwijderd of rechten ingetrokken.
  setInterval(async () => {
    for (const sock of await io.fetchSockets()) {
      if (sock.data.role === 'presenter' && !presenterStillAllowed(sock)) { sock.emit('auth:expired'); sock.disconnect(true); }
    }
  }, 30_000).unref();
  return io;
}

/* ---------- Hooks voor REST-routes ---------- */
const isLoaded = (pid) => states.has(pid);
export const live = {
  /** Cijfers voor de pagina Serverstatus. */
  stats() {
    let participants = 0;
    let presentations = 0;
    for (const [pid, map] of audience) if (map.size || presenters.get(pid)) { participants += map.size; presentations += 1; }
    for (const [pid, n] of presenters) if (n && !audience.get(pid)) presentations += 1;
    return { presentations, participants, sockets: io?.engine?.clientsCount ?? 0 };
  },
  /** Presentaties met deelnemers of een open presentatiescherm. */
  active() {
    const ids = new Set([...[...audience].filter(([, m]) => m.size).map(([pid]) => pid), ...[...presenters].filter(([, n]) => n).map(([pid]) => pid)]);
    return [...ids].map((pid) => {
      const pres = M.getPresentation(pid);
      if (!pres) return null;
      const slides = M.getSlides(pid);
      const st = states.get(pid);
      const owner = db.prepare('SELECT name FROM users WHERE id = ?').get(pres.ownerId);
      return {
        id: pid, title: pres.title, owner: owner?.name || null,
        slide: Math.max(0, slides.findIndex((s) => s.id === st?.slideId)) + 1, slides: slides.length,
        participants: audience.get(pid)?.size || 0, joined: S.joinedCount(pid), presenting: Boolean(st?.presenting),
      };
    }).filter(Boolean);
  },
  presentationChanged(pid) { if (isLoaded(pid)) broadcast(pid); },
  slideChanged(pid, slideId) { if (isLoaded(pid) && states.get(pid).slideId === slideId) broadcast(pid); else if (isLoaded(pid)) io?.to(presRoom(pid)).emit('state', presenterPayload(pid)); },
  connectedParticipants(pid) { return [...(audience.get(pid)?.keys() || [])]; },
  resultsReset(pid) { if (isLoaded(pid)) { states.get(pid).spotlightId = null; broadcast(pid); } },
  userChanged(userId) {
    for (const pid of states.keys()) {
      const p = M.getPresentation(pid);
      if (p && (p.ownerId === userId || p.settings.presenterId === userId)) broadcast(pid);
    }
  },
  themeChanged(themeId) {
    for (const pid of states.keys()) if (M.getPresentation(pid)?.themeId === themeId) broadcast(pid);
  },
  close(pid) {
    // Alle uitgestelde acties voor deze presentatie stoppen: die zouden anders op een verwijderde presentatie draaien.
    for (const m of [timers, dirty, presentingGrace, presenceTimers]) { clearTimeout(m.get(pid)); m.delete(pid); }
    states.delete(pid);
    presenters.delete(pid);
    audience.delete(pid);
    io?.in(audRoom(pid)).disconnectSockets(true);
    io?.in(presRoom(pid)).disconnectSockets(true);
  },
};
