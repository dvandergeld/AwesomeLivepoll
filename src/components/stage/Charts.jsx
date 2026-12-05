import { Check, Users } from 'lucide-react';
import { chartColor, readableOn } from '../../lib/theme.js';

const pct = (n, total) => (total ? Math.round((n / total) * 100) : 0);

function valueLabel(n, total, showPercent) {
  return showPercent ? `${pct(n, total)}%` : String(n);
}

export function BarChart({ slide, results, theme, revealCorrect }) {
  const { options, showPercent, correct = [] } = slide.data;
  const counts = results?.counts || {};
  const total = results?.total || 0;
  const max = Math.max(1, ...options.map((o) => counts[o.id] || 0));
  const hasCorrect = revealCorrect && correct.length > 0;
  return (
    <div className="ch-bars" style={{ '--rows': options.length }}>
      {options.map((o, i) => {
        const n = counts[o.id] || 0;
        const isCorrect = correct.includes(o.id);
        return (
          <div key={o.id} className={`ch-bar-row ${hasCorrect && !isCorrect ? 'dim' : ''}`}>
            <div className="ch-bar-label">
              {hasCorrect && isCorrect && <span className="ch-correct"><Check size={22} strokeWidth={3} /></span>}
              <span>{o.label || '…'}</span>
            </div>
            <div className="ch-bar-track">
              <div className="ch-bar-fill" style={{ '--w': n / max, background: chartColor(theme, i) }} />
              <span className="ch-bar-value">{valueLabel(n, total, showPercent)}</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function ColumnChart({ slide, results, theme, revealCorrect }) {
  const { options, showPercent, correct = [] } = slide.data;
  const counts = results?.counts || {};
  const total = results?.total || 0;
  const max = Math.max(1, ...options.map((o) => counts[o.id] || 0));
  const hasCorrect = revealCorrect && correct.length > 0;
  return (
    <div className="ch-cols" style={{ '--cols': options.length }}>
      {options.map((o, i) => {
        const n = counts[o.id] || 0;
        const isCorrect = correct.includes(o.id);
        return (
          <div key={o.id} className={`ch-col ${hasCorrect && !isCorrect ? 'dim' : ''}`}>
            <div className="ch-col-area">
              <span className="ch-col-value" style={{ bottom: `calc(${(n / max) * 100}% + 10px)` }}>{valueLabel(n, total, showPercent)}</span>
              <div className="ch-col-fill" style={{ height: `${(n / max) * 100}%`, background: chartColor(theme, i) }} />
            </div>
            <div className="ch-col-label">
              {hasCorrect && isCorrect && <span className="ch-correct"><Check size={20} strokeWidth={3} /></span>}
              {o.label || '…'}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function DonutChart({ slide, results, theme, pie = false, revealCorrect }) {
  const { options, showPercent, correct = [] } = slide.data;
  const counts = results?.counts || {};
  const sum = options.reduce((a, o) => a + (counts[o.id] || 0), 0);
  const total = results?.total || 0;
  const r = pie ? 50 : 80;
  const C = 2 * Math.PI * r;
  let acc = 0;
  const hasCorrect = revealCorrect && correct.length > 0;
  return (
    <div className="ch-donut">
      <div className="ch-donut-figure">
        <svg viewBox="0 0 200 200" className="ch-donut-svg">
          <circle cx="100" cy="100" r={r} fill="none" stroke="var(--t-line)" strokeWidth={pie ? 100 : 34} />
          {sum > 0 && options.map((o, i) => {
            const n = counts[o.id] || 0;
            const len = (n / sum) * C;
            const seg = (
              <circle key={o.id} cx="100" cy="100" r={r} fill="none" stroke={chartColor(theme, i)}
                strokeWidth={pie ? 100 : 34} strokeDasharray={`${len} ${C - len}`} strokeDashoffset={-acc}
                transform="rotate(-90 100 100)" className="ch-donut-seg" opacity={hasCorrect && !correct.includes(o.id) ? 0.3 : 1} />
            );
            acc += len;
            return seg;
          })}
        </svg>
        {!pie && (
          <div className="ch-donut-center">
            <strong>{total}</strong>
            <Users size={28} />
          </div>
        )}
      </div>
      <ul className="ch-legend">
        {options.map((o, i) => {
          const n = counts[o.id] || 0;
          return (
            <li key={o.id} className={hasCorrect && !correct.includes(o.id) ? 'dim' : ''}>
              <span className="ch-dot" style={{ background: chartColor(theme, i) }} />
              <span className="ch-legend-label">{o.label || '…'}</span>
              {hasCorrect && correct.includes(o.id) && <Check size={22} strokeWidth={3} className="ch-legend-check" />}
              <span className="ch-legend-value">{valueLabel(n, total, showPercent)}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function ScaleChart({ slide, results, theme }) {
  const { statements, min, max, minLabel, maxLabel } = slide.data;
  const steps = max - min + 1;
  return (
    <div className="ch-scale">
      <div className="ch-scale-head">
        <span />
        <div className="ch-scale-ends"><span>{minLabel}</span><span>{maxLabel}</span></div>
      </div>
      {statements.map((s, i) => {
        const st = results?.stats?.[s.id];
        const avg = st?.avg;
        const pos = avg == null ? null : ((avg - min) / (max - min)) * 100;
        const peak = Math.max(1, ...(st?.dist || [0]));
        return (
          <div key={s.id} className="ch-scale-row">
            <div className="ch-scale-label">
              <span>{s.label || '…'}</span>
              {avg != null && <strong className="ch-scale-avg" style={{ background: chartColor(theme, i), color: readableOn(chartColor(theme, i)) }}>{avg.toFixed(1)}</strong>}
            </div>
            <div className="ch-scale-track">
              <div className="ch-scale-line" />
              {Array.from({ length: steps }, (_, k) => {
                const left = `${(k / (steps - 1)) * 100}%`;
                return (
                  <div key={k} className="ch-scale-step" style={{ left }}>
                    <div className="ch-scale-distbar" style={{ height: `${((st?.dist?.[k] || 0) / peak) * 62}px`, background: chartColor(theme, i) }} />
                    <span className="ch-scale-tick">{min + k}</span>
                  </div>
                );
              })}
              {pos != null && (
                <div className="ch-scale-dot" style={{ left: `${pos}%`, background: chartColor(theme, i) }} />
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function Waiting({ count, t }) {
  return (
    <div className="sv-waiting">
      <div className="sv-waiting-ring">
        <strong>{count}</strong>
      </div>
      <div className="sv-waiting-label">{t('stage.responses', { n: count })}</div>
      <div className="sv-waiting-hint">{t('stage.resultsSoon')}</div>
    </div>
  );
}
