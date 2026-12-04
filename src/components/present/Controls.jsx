import { ChevronLeft, ChevronRight, Play, Pause, Eye, EyeOff, Lock, Unlock, QrCode, Plus, Square } from 'lucide-react';
import { useT } from '../../lib/i18n.jsx';
import { useCountdown } from '../../lib/hooks.js';
import { isQuestion } from '../../../shared/slides.js';

export function fmt(ms) {
  if (ms == null) return '';
  const s = Math.ceil(ms / 1000);
  return s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : `${s}s`;
}

export function TimerControl({ slide, state, emit, offset, big }) {
  const { t } = useT();
  const left = useCountdown(state.timerEndsAt, offset);
  if (!slide || !isQuestion(slide.type)) return null;
  const running = state.timerEndsAt != null;
  const paused = state.timerPausedLeft != null;
  return (
    <div className={`timer-ctl ${big ? 'big' : ''}`}>
      <button type="button" className={`ctl-btn ${running ? 'active' : ''}`} onClick={() => emit(running ? 'timer:pause' : 'timer:start')}
        title={`${running ? t('present.pauseTimer') : t('present.startTimer')} (T)`}>
        {running ? <Pause size={18} /> : <Play size={18} />}
        <span>{running ? fmt(left) : paused ? fmt(state.timerPausedLeft) : slide.data.timer > 0 ? fmt(slide.data.timer * 1000) : t('present.timer')}</span>
      </button>
      {running && <button type="button" className="ctl-btn" onClick={() => emit('timer:add', { seconds: 10 })} title={t('present.add10')}><Plus size={16} />10s</button>}
      {(running || paused) && <button type="button" className="ctl-btn" onClick={() => emit('timer:stop')} title={t('present.stopTimer')}><Square size={14} /></button>}
    </div>
  );
}

export function NavControls({ index, count, emit }) {
  const { t } = useT();
  return (
    <div className="nav-ctl">
      <button type="button" className="ctl-btn" onClick={() => emit('prev')} disabled={index <= 0} aria-label={t('present.prev')}><ChevronLeft size={20} /></button>
      <span className="nav-count">{index + 1} / {count}</span>
      <button type="button" className="ctl-btn" onClick={() => emit('next')} disabled={index >= count - 1} aria-label={t('present.next')}><ChevronRight size={20} /></button>
    </div>
  );
}

export function QuestionToggles({ slide, state, emit, labels = false }) {
  const { t } = useT();
  const q = slide && isQuestion(slide.type);
  return (
    <>
      {q && (
        <button type="button" className={`ctl-btn ${state.resultsVisible ? 'active' : ''}`} onClick={() => emit('results:set', { visible: !state.resultsVisible })}
          title={`${state.resultsVisible ? t('present.hideResults') : t('present.showResults')} (R)`}>
          {state.resultsVisible ? <Eye size={18} /> : <EyeOff size={18} />}
          {labels && <span>{state.resultsVisible ? t('present.resultsShown') : t('present.resultsHidden')}</span>}
        </button>
      )}
      {q && (
        <button type="button" className={`ctl-btn ${!state.votingOpen ? 'warn' : ''}`} onClick={() => emit('voting:set', { open: !state.votingOpen })}
          title={`${state.votingOpen ? t('present.closeVoting') : t('present.openVoting')} (L)`}>
          {state.votingOpen ? <Unlock size={18} /> : <Lock size={18} />}
          {labels && <span>{state.votingOpen ? t('present.votingOpen') : t('present.votingClosed')}</span>}
        </button>
      )}
      <button type="button" className={`ctl-btn ${state.qrVisible ? 'active' : ''}`} onClick={() => emit('qr:set', { visible: !state.qrVisible })} title={`${t('present.qr')} (Q)`}>
        <QrCode size={18} />{labels && <span>{t('present.qr')}</span>}
      </button>
    </>
  );
}
