// Serverstatus voor beheerders: live cijfers, grafieken van de laatste 15 minuten,
// actieve presentaties en opgeslagen loadtests (van tools/loadtest.mjs).
import { useCallback, useEffect, useRef, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { Cpu, MemoryStick, Gauge, Users, Server, CheckCircle2, AlertTriangle, XCircle, Copy, Trash2, ChevronRight, Radio } from 'lucide-react';
import { api } from '../lib/api.js';
import { useApp } from '../lib/app.jsx';
import { useT } from '../lib/i18n.jsx';
import { Spinner, useConfirm, useToast } from '../components/ui.jsx';

const POLL_MS = 2000;
const WINDOW_MS = 15 * 60 * 1000;

const niceMax = (v, floor) => {
  const m = Math.max(v || 0, floor);
  const p = 10 ** Math.floor(Math.log10(m));
  return [1, 2, 2.5, 5, 10].map((k) => k * p).find((x) => x >= m);
};
const level = (v, warn, crit) => (v == null ? null : v >= crit ? 'critical' : v >= warn ? 'warning' : 'good');

function StatusChip({ lvl, kind = 'level' }) {
  const { t } = useT();
  if (!lvl) return null;
  const Icon = { good: CheckCircle2, warning: AlertTriangle, critical: XCircle }[lvl];
  return <span className={`status-chip status-${lvl}`}><Icon size={14} aria-hidden />{t(`status.${kind}.${lvl}`)}</span>;
}

/* ---------------- Lijngrafiek: één reeks, kruisdraad bij aanwijzen, toetsenbord en tabel ---------------- */
function LineChart({ title, unit, data, format, max, reference, lang }) {
  const { t } = useT();
  const wrapRef = useRef(null);
  const [width, setWidth] = useState(600);
  const [hover, setHover] = useState(null); // index
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return undefined;
    const ro = new ResizeObserver(() => setWidth(Math.max(280, Math.round(el.clientWidth))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const H = 190;
  const M = { l: 48, r: 14, t: 12, b: 26 };
  const time = (ts, sec) => new Date(ts).toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit', ...(sec ? { second: '2-digit' } : {}) });
  const enough = data.length >= 2;
  const t0 = data[0]?.t ?? 0;
  const t1 = data[data.length - 1]?.t ?? 1;
  const sx = (tt) => M.l + ((tt - t0) / Math.max(1, t1 - t0)) * (width - M.l - M.r);
  const sy = (v) => H - M.b - (Math.min(v, max) / max) * (H - M.t - M.b);

  // Lijn en vlak; onderbroken waar metingen ontbreken (bijv. na een herstart).
  let line = '';
  let area = '';
  let segStart = null;
  data.forEach((p, i) => {
    const gap = i > 0 && p.t - data[i - 1].t > POLL_MS * 3;
    const x = sx(p.t).toFixed(1);
    const y = sy(p.v).toFixed(1);
    if (i === 0 || gap) {
      if (segStart != null) area += `L${sx(data[i - 1].t).toFixed(1)},${sy(0)}L${segStart},${sy(0)}Z`;
      line += `M${x},${y}`; area += `M${x},${y}`; segStart = x;
    } else { line += `L${x},${y}`; area += `L${x},${y}`; }
  });
  if (enough) area += `L${sx(t1).toFixed(1)},${sy(0)}L${segStart},${sy(0)}Z`;

  const nearest = (tt) => data.reduce((best, p, i) => (Math.abs(p.t - tt) < Math.abs(data[best].t - tt) ? i : best), 0);
  const onMove = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * width;
    setHover(nearest(t0 + ((x - M.l) / (width - M.l - M.r)) * (t1 - t0)));
  };
  const onKey = (e) => {
    if (!enough) return;
    const i = hover ?? data.length - 1;
    if (e.key === 'ArrowLeft') { e.preventDefault(); setHover(Math.max(0, i - 1)); }
    if (e.key === 'ArrowRight') { e.preventDefault(); setHover(Math.min(data.length - 1, i + 1)); }
    if (e.key === 'Escape') setHover(null);
  };
  const hp = hover != null ? data[hover] : null;

  // Tabelweergave: gemiddelde per minuut, nieuwste eerst.
  const perMin = new Map();
  for (const p of data) {
    const k = Math.floor(p.t / 60000) * 60000;
    const e = perMin.get(k) || { s: 0, n: 0 };
    e.s += p.v; e.n += 1; perMin.set(k, e);
  }

  return (
    <section className="card chart-card">
      <h3 className="chart-title">{title}</h3>
      <div className="chart-wrap" ref={wrapRef} tabIndex={0} aria-label={`${title}. ${t('status.chartKeys')}`} onKeyDown={onKey} onBlur={() => setHover(null)}>
        {enough ? (
          <svg viewBox={`0 0 ${width} ${H}`} className="chart-svg" role="img" aria-label={title}>
            {[0, max / 2, max].map((v) => (
              <g key={v}>
                <line className="chart-gridline" x1={M.l} x2={width - M.r} y1={sy(v)} y2={sy(v)} />
                <text className="chart-axis" x={M.l - 6} y={sy(v) + 4} textAnchor="end">{format(v)}</text>
              </g>
            ))}
            {[[t0, 'start'], [(t0 + t1) / 2, 'middle'], [t1, 'end']].map(([tt, anchor]) => (
              <text key={anchor} className="chart-axis" x={sx(tt)} y={H - 6} textAnchor={anchor}>{time(tt, t1 - t0 < 3 * 60_000)}</text>
            ))}
            <path className="chart-area" d={area} />
            <path className="chart-line" d={line} />
            {reference && reference.value <= max && (
              <g>
                <line className="chart-ref" x1={M.l} x2={width - M.r} y1={sy(reference.value)} y2={sy(reference.value)} />
                <text className="chart-ref-label" x={width - M.r - 4} y={sy(reference.value) - 5} textAnchor="end">{reference.label}</text>
              </g>
            )}
            {hp && (
              <g>
                <line className="chart-hair" x1={sx(hp.t)} x2={sx(hp.t)} y1={M.t} y2={H - M.b} />
                <circle className="chart-dot" cx={sx(hp.t)} cy={sy(hp.v)} r={5} />
              </g>
            )}
            <rect x={M.l} y={0} width={width - M.l - M.r} height={H} fill="transparent" onPointerMove={onMove} onPointerLeave={() => setHover(null)} />
          </svg>
        ) : <p className="chart-empty muted">{t('status.collecting')}</p>}
        {hp && (
          <div className="chart-tip" role="status" style={{ left: `${Math.min(Math.max((sx(hp.t) / width) * 100, 12), 88)}%` }}>
            <strong>{format(hp.v)}</strong><span>{time(hp.t, true)}</span>
          </div>
        )}
      </div>
      <details className="chart-table">
        <summary>{t('status.showTable')}</summary>
        <table className="table compact">
          <thead><tr><th>{t('status.time')}</th><th className="num">{t('status.avgPerMinute')}{unit ? ` (${unit})` : ''}</th></tr></thead>
          <tbody>{[...perMin.entries()].reverse().map(([k, e]) => <tr key={k}><td>{time(k)}</td><td className="num">{format(e.s / e.n)}</td></tr>)}</tbody>
        </table>
      </details>
    </section>
  );
}

/* ---------------- Loadtests ---------------- */
const LAT_KEYS = ['slide', 'presenter', 'answer', 'join'];

/**
 * Normen achter het oordeel van een loadtest. De netwerktijd tussen testcomputer en server wordt afgetrokken
 * waar die meetelt, zodat het oordeel over de server gaat en niet over de plek vanwaar getest is.
 * Het oordeel is het slechtste niveau van alle criteria. Meedoen wordt getoond maar niet beoordeeld:
 * dat bevat het opzetten van een (beveiligde) verbinding, wat een paar extra netwerk-rondreizen kost.
 */
export const NORMS = {
  delivery: [250, 1000], // ms, p95 nieuwe slide op alle telefoons, min één netwerk-rondreis
  presenter: [600, 1500], // ms, p95 antwoord op presentatiescherm, min netwerk (bevat bewust tot 300 ms bundelen)
  answer: [250, 1000], // ms, p95 antwoord verwerkt, min netwerk
  loop: [50, 100], // ms, event-loopvertraging p99 (piek)
  cpu: [70, 90], // % van één core (piek)
};
const ORDER = ['good', 'warning', 'critical'];
const levelOf = (v, [good, warn]) => (v <= good ? 'good' : v <= warn ? 'warning' : 'critical');

export function evaluateTest(lt) {
  // Oudere resultaten hebben geen gemeten rondreis; 'antwoord ontvangen' (p50) is één rondreis en dus een goede schatting.
  const rtt = lt.rttMs ?? lt.latencies?.answer?.p50 ?? 0;
  const realErrors = Object.entries(lt.errors || {}).filter(([k]) => !k.includes('retried'));
  const criteria = [];
  const allIn = lt.participantsJoined === lt.participantsRequested && realErrors.length === 0 && lt.passed !== false;
  criteria.push({ key: 'participants', level: allIn ? 'good' : 'critical', joined: lt.participantsJoined, requested: lt.participantsRequested, errors: realErrors });
  const dc = lt.disconnects ?? 0;
  criteria.push({ key: 'disconnects', level: dc === 0 ? 'good' : dc <= (lt.participantsRequested || 0) * 0.01 ? 'warning' : 'critical', value: dc });
  for (const key of ['delivery', 'presenter', 'answer']) {
    const total = lt.latencies?.[{ delivery: 'slide', presenter: 'presenter', answer: 'answer' }[key]]?.p95;
    if (total == null) continue;
    const server = Math.max(0, total - rtt);
    criteria.push({ key, level: levelOf(server, NORMS[key]), server, total, norm: NORMS[key] });
  }
  if (lt.server?.loopP99Peak != null) criteria.push({ key: 'loop', level: levelOf(lt.server.loopP99Peak, NORMS.loop), value: lt.server.loopP99Peak, norm: NORMS.loop });
  if (lt.server?.cpuPeak != null) criteria.push({ key: 'cpu', level: levelOf(lt.server.cpuPeak, NORMS.cpu), value: lt.server.cpuPeak, norm: NORMS.cpu, unit: '%' });
  const verdict = criteria.reduce((w, c) => (ORDER.indexOf(c.level) > ORDER.indexOf(w) ? c.level : w), 'good');
  return { verdict, criteria, rtt, measured: lt.rttMs != null };
}

function CritIcon({ level }) {
  const Icon = { good: CheckCircle2, warning: AlertTriangle, critical: XCircle }[level];
  return <span className="crit-icon"><Icon size={16} aria-hidden /></span>;
}

function normText(t, nf, norm, unit = 'ms') {
  return t('status.crit.norm', { good: `${nf(norm[0], 0)} ${unit}`, warn: `${nf(norm[1], 0)} ${unit}` });
}

function CriteriaList({ ev, nf }) {
  const { t } = useT();
  const value = (c) => {
    if (c.key === 'participants') return `${c.joined}/${c.requested} · ${c.errors.length ? c.errors.map(([k, v]) => `${k} ×${v}`).join(', ') : t('status.crit.noErrors')}`;
    if (c.key === 'disconnects') return String(c.value);
    if (c.server != null) return t('status.crit.serverValue', { server: nf(c.server, 0), total: nf(c.total, 0), rtt: nf(ev.rtt, 0) });
    return `${nf(c.value)} ${c.unit || 'ms'}`;
  };
  return (
    <ul className="crit-list">
      {ev.criteria.map((c) => (
        <li key={c.key} className={`crit crit-${c.level}`}>
          <CritIcon level={c.level} />
          <span className="crit-text">
            <strong>{t(`status.crit.${c.key}`)} <span className="sr-only">({t(`status.verdict.${c.level}`)})</span></strong>
            <span>{value(c)}</span>
            <span className="crit-norm">{c.norm ? normText(t, nf, c.norm, c.unit) : t(`status.crit.${c.key}Norm`)}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Uitleg hoe het oordeel tot stand komt, boven de lijst met resultaten. */
function VerdictHelp({ nf }) {
  const { t } = useT();
  const rows = [
    ['participants', t('status.crit.participantsNorm')],
    ['disconnects', t('status.crit.disconnectsNorm')],
    ...['delivery', 'presenter', 'answer', 'loop'].map((k) => [k, normText(t, nf, NORMS[k])]),
    ['cpu', normText(t, nf, NORMS.cpu, '%')],
  ];
  return (
    <details className="card verdict-help">
      <summary>{t('status.helpTitle')}</summary>
      <p>{t('status.helpIntro')}</p>
      <table className="table compact">
        <thead><tr><th>{t('status.helpCriterion')}</th><th>{t('status.helpNorm')}</th></tr></thead>
        <tbody>
          {rows.map(([k, norm]) => (
            <tr key={k}><td><strong>{t(`status.crit.${k}`)}</strong><br /><span className="muted">{t(`status.crit.${k}Help`)}</span></td><td>{norm}</td></tr>
          ))}
        </tbody>
      </table>
      <p>{t('status.helpNetwork')}</p>
    </details>
  );
}

function LoadtestRow({ lt, nf, lang, onDelete }) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const ms = (v) => (v == null ? '–' : `${nf(v, 0)} ms`);
  const ev = evaluateTest(lt);
  const toggle = () => setOpen((o) => !o);
  return (
    <>
      <tr className={`lt-row ${open ? 'open' : ''}`} onClick={(e) => { if (!e.target.closest('button')) toggle(); }}>
        <td>
          <button type="button" className="lt-when" aria-expanded={open} onClick={toggle}>
            <ChevronRight size={16} className="lt-chevron" aria-hidden />
            <strong>{new Date(lt.createdAt).toLocaleString(lang, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</strong>
          </button>
        </td>
        <td className="num">{lt.participantsJoined}/{lt.participantsRequested}</td>
        <td className="num">{ev.measured ? '' : '~'}{ms(ev.rtt)}</td>
        <td className="num">{lt.server?.cpuPeak == null ? '–' : `${nf(lt.server.cpuPeak)} %`}</td>
        <td className="num">{lt.server?.rssPeakMB == null ? '–' : `${nf(lt.server.rssPeakMB, 0)} MB`}</td>
        <td><StatusChip lvl={ev.verdict} kind="verdict" /></td>
        <td className="table-actions">
          <button type="button" className="btn btn-ghost btn-sm btn-icon" title={t('common.delete')} aria-label={t('common.delete')} onClick={onDelete}><Trash2 size={16} /></button>
        </td>
      </tr>
      {open && (
        <tr className="lt-details">
          <td colSpan={7}>
            <div className="lt-verdict">
              <h3>{t('status.whyVerdict', { verdict: t(`status.verdict.${ev.verdict}`) })}</h3>
              <CriteriaList ev={ev} nf={nf} />
              <p className="muted small">{t(ev.measured ? 'status.rttNote' : 'status.rttNoteEstimated', { rtt: nf(ev.rtt, 0) })}</p>
            </div>
            <div className="lt-detail-grid">
              <div>
                <h3>{t('status.ltTimes')}</h3>
                <table className="table compact">
                  <thead><tr><th><span className="sr-only">{t('status.ltMeasure')}</span></th><th className="num">p50</th><th className="num">p95</th><th className="num">p99</th><th className="num">max</th></tr></thead>
                  <tbody>
                    {LAT_KEYS.filter((k) => lt.latencies?.[k]).map((k) => (
                      <tr key={k}><td>{t(`status.lat.${k}`)}</td>{['p50', 'p95', 'p99', 'max'].map((f) => <td key={f} className="num">{ms(lt.latencies[k][f])}</td>)}</tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div>
                <h3>{t('status.ltServer')}</h3>
                <dl className="kv">
                  <dt>{t('status.ltCpuPeak')}</dt><dd>{lt.server?.cpuPeak == null ? '–' : `${nf(lt.server.cpuPeak)} %`}</dd>
                  <dt>{t('status.ltMemPeak')}</dt><dd>{lt.server?.rssPeakMB == null ? '–' : `${nf(lt.server.rssPeakMB, 0)} MB (${t('status.ltFrom')} ${nf(lt.server.rssStartMB ?? 0, 0)} MB)`}</dd>
                  <dt>{t('status.ltLoop')}</dt><dd>{lt.server?.loopP99Peak == null ? '–' : `${nf(lt.server.loopP99Peak)} ms (max ${nf(lt.server.loopMaxPeak ?? 0, 0)} ms)`}</dd>
                  <dt>{t('status.ltDuration')}</dt><dd>{nf(lt.durationS ?? 0, 0)} s · {t('status.ltSlides', { n: lt.slides })} · {lt.transport}</dd>
                  <dt>{t('status.ltReactions')}</dt><dd>{nf(lt.reactions ?? 0, 0)}</dd>
                  <dt>{t('status.ltDisconnects')}</dt><dd>{lt.disconnects ?? 0}</dd>
                  <dt>{t('status.ltErrors')}</dt><dd>{Object.keys(lt.errors || {}).length ? Object.entries(lt.errors).map(([k, v]) => `${k} ×${v}`).join(', ') : t('status.none')}</dd>
                  {lt.by && <><dt>{t('status.ltBy')}</dt><dd>{lt.by}</dd></>}
                </dl>
              </div>
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

function Loadtests({ list, nf, lang, reload }) {
  const { t } = useT();
  const toast = useToast();
  const confirm = useConfirm();
  if (!list.length) {
    const cmd = `docker run --rm -it --entrypoint node <image> tools/loadtest.mjs --url ${window.location.origin} --email <email> --password '…' --participants 200`;
    return (
      <div className="card lt-empty">
        <p className="muted">{t('status.ltEmpty')}</p>
        <div className="cmd-row">
          <code className="cmd">{cmd}</code>
          <button type="button" className="btn btn-ghost btn-sm" onClick={async () => { try { await navigator.clipboard.writeText(cmd); toast(t('status.copied')); } catch { /* geen klembord */ } }}>
            <Copy size={16} /><span>{t('status.copy')}</span>
          </button>
        </div>
      </div>
    );
  }
  async function remove(lt) {
    if (!(await confirm({ title: t('status.ltDeleteTitle'), message: t('status.ltDeleteText'), danger: true, confirmLabel: t('common.delete') }))) return;
    await api(`/admin/loadtests/${lt.id}`, { method: 'DELETE' });
    reload();
  }
  return (
    <div className="card table-card">
      <table className="table lt-table">
        <thead>
          <tr>
            <th>{t('status.ltWhen')}</th><th className="num">{t('status.ltParticipants')}</th><th className="num">{t('status.ltNetwork')}</th>
            <th className="num">{t('status.ltCpu')}</th><th className="num">{t('status.ltMemory')}</th><th>{t('status.ltVerdict')}</th>
            <th><span className="sr-only">{t('common.actions')}</span></th>
          </tr>
        </thead>
        <tbody>{list.map((lt) => <LoadtestRow key={lt.id} lt={lt} nf={nf} lang={lang} onDelete={() => remove(lt)} />)}</tbody>
      </table>
    </div>
  );
}

/* ---------------- Pagina ---------------- */
export default function Status() {
  const { t, lang } = useT();
  const { user } = useApp();
  const [samples, setSamples] = useState([]);
  const [meta, setMeta] = useState(null);
  const [presentations, setPresentations] = useState([]);
  const [tests, setTests] = useState(null);
  const [stale, setStale] = useState(false);
  const lastT = useRef(0);
  const latestTest = useRef(null);
  const nf = useCallback((v, digits = 1) => new Intl.NumberFormat(lang, { maximumFractionDigits: digits }).format(v), [lang]);

  const loadTests = useCallback(() => api('/admin/loadtests').then((r) => setTests(r.loadtests)).catch(() => {}), []);

  useEffect(() => {
    if (user.role !== 'admin') return undefined;
    let stopped = false;
    let timer;
    async function poll() {
      if (stopped) return;
      if (!document.hidden) {
        try {
          const r = await api(`/admin/status?since=${lastT.current}`);
          setMeta({ version: r.version, node: r.node, uptimeS: r.uptimeS, memoryLimitMB: r.memoryLimitMB });
          setPresentations(r.presentations);
          if (r.samples.length) lastT.current = r.samples[r.samples.length - 1].t;
          const cutoff = Date.now() - WINDOW_MS;
          setSamples((prev) => [...prev, ...r.samples].filter((s) => s.t >= cutoff));
          if (latestTest.current !== null && r.latestLoadtest !== latestTest.current) loadTests();
          latestTest.current = r.latestLoadtest;
          setStale(false);
        } catch { setStale(true); }
      }
      timer = setTimeout(poll, POLL_MS);
    }
    poll();
    loadTests();
    return () => { stopped = true; clearTimeout(timer); };
  }, [user.role, loadTests]);

  if (user.role !== 'admin') return <Navigate to="/admin" replace />;
  if (!meta) return <Spinner />;

  const s = samples[samples.length - 1];
  const fmtPct = (v) => `${nf(v, v < 10 ? 1 : 0)} %`;
  const fmtMB = (v) => `${nf(v, 0)} MB`;
  const fmtMs = (v) => `${nf(v, v < 10 ? 1 : 0)} ms`;
  const pick = (f) => samples.map((x) => ({ t: x.t, v: f(x) }));
  const peak = (f) => Math.max(0, ...samples.map(f));
  const memPct = s && meta.memoryLimitMB ? (s.memory.rssMB / meta.memoryLimitMB) * 100 : null;
  const up = meta.uptimeS >= 86400 ? t('status.days', { n: nf(meta.uptimeS / 86400) }) : meta.uptimeS >= 3600 ? t('status.hours', { n: nf(meta.uptimeS / 3600) }) : `${nf(meta.uptimeS / 60, 0)} min`;

  const tile = (Icon, label, value, sub, lvl) => (
    <div className="status-tile">
      <span className="status-tile-label"><Icon size={16} aria-hidden />{label}</span>
      <strong className="status-tile-value">{value}</strong>
      <span className="status-tile-sub">{sub}</span>
      <StatusChip lvl={lvl} />
    </div>
  );

  return (
    <div className="page status-page">
      <div className="page-head">
        <div>
          <h1>{t('status.title')}</h1>
          <p className="muted">{t('status.subtitle')}</p>
        </div>
        <span className={`status-live-badge ${stale ? 'stale' : ''}`}><span className="status-live-dot" aria-hidden />{stale ? t('status.offline') : t('status.live')}</span>
      </div>

      {s && (
        <div className="status-tiles">
          {tile(Cpu, t('status.cpu'), fmtPct(s.cpuPercent), t('status.cpuSub'), level(s.cpuPercent, 50, 80))}
          {tile(MemoryStick, t('status.memory'), fmtMB(s.memory.rssMB), meta.memoryLimitMB ? t('status.memSubLimit', { limit: fmtMB(meta.memoryLimitMB), pct: nf(memPct, 0) }) : t('status.memSubNoLimit'), memPct == null ? null : level(memPct, 70, 90))}
          {tile(Gauge, t('status.loop'), fmtMs(s.eventLoopDelayMs.p99), t('status.loopSub'), level(s.eventLoopDelayMs.p99, 50, 100))}
          {tile(Users, t('status.participants'), nf(s.participants, 0), t('status.participantsSub', { n: s.presentations }), null)}
          {tile(Server, t('status.version'), `v${meta.version}`, `${t('status.uptime')} ${up} · Node ${meta.node.replace(/^v/, '')}`, null)}
        </div>
      )}

      <h2 className="section-title">{t('status.history')}</h2>
      <div className="chart-grid">
        <LineChart lang={lang} title={t('status.chartCpu')} unit="%" format={fmtPct} data={pick((x) => x.cpuPercent)} max={100} />
        <LineChart lang={lang} title={t('status.chartMemory')} unit="MB" format={fmtMB} data={pick((x) => x.memory.rssMB)}
          max={meta.memoryLimitMB || niceMax(peak((x) => x.memory.rssMB) * 1.25, 128)}
          reference={meta.memoryLimitMB ? { value: meta.memoryLimitMB * 0.999, label: t('status.limit') } : null} />
        <LineChart lang={lang} title={t('status.chartLoop')} unit="ms" format={fmtMs} data={pick((x) => x.eventLoopDelayMs.p99)}
          max={niceMax(peak((x) => x.eventLoopDelayMs.p99) * 1.2, 120)} reference={{ value: 100, label: t('status.limitLoop') }} />
        <LineChart lang={lang} title={t('status.chartParticipants')} unit="" format={(v) => nf(v, 0)} data={pick((x) => x.participants)}
          max={niceMax(peak((x) => x.participants), 10)} />
      </div>

      <h2 className="section-title">{t('status.presentations')}</h2>
      {presentations.length ? (
        <div className="card table-card">
          <table className="table">
            <thead><tr><th>{t('status.pTitle')}</th><th>{t('status.pOwner')}</th><th>{t('status.pSlide')}</th><th className="num">{t('status.pParticipants')}</th><th>{t('status.pState')}</th></tr></thead>
            <tbody>
              {presentations.map((p) => (
                <tr key={p.id}>
                  <td><strong>{p.title}</strong></td>
                  <td className="muted">{p.owner || '–'}</td>
                  <td>{t('status.pSlideOf', { n: p.slide, total: p.slides })}</td>
                  <td className="num">{nf(p.participants, 0)} <span className="muted">/ {nf(p.joined, 0)}</span></td>
                  <td>{p.presenting ? <span className="status-chip status-live"><Radio size={14} aria-hidden />{t('status.pPresenting')}</span> : <span className="muted">{t('status.pWaiting')}</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="muted empty-line">{t('status.noPresentations')}</p>}

      <h2 className="section-title">{t('status.loadtests')}</h2>
      <p className="muted section-sub">{t('status.loadtestsSub')}</p>
      <VerdictHelp nf={nf} />
      {tests ? <Loadtests list={tests} nf={nf} lang={lang} reload={loadTests} /> : <Spinner />}
    </div>
  );
}
