import { useRef, useState } from 'react';
import {
  Trash2, Plus, Check, ImagePlus, ChartBar, ChartColumn, ChartPie, CircleDot, GripVertical, ChevronDown,
  AlignCenter, AlignLeft, Quote, Hash, LayoutGrid, Sparkles, List, PanelLeft, PanelRight, PanelTop, Image as ImageIcon,
} from 'lucide-react';
import { useT } from '../../lib/i18n.jsx';
import { uploadImage } from '../../lib/api.js';
import { SLIDE_META, TYPE_ORDER } from '../../lib/slideMeta.js';
import { isQuestion, rid, LIMITS } from '../../../shared/slides.js';
import { Field, Toggle, Segmented, Menu, useToast } from '../ui.jsx';

function Section({ title, children, defaultOpen = true }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className={`insp-section ${open ? 'open' : ''}`}>
      <button type="button" className="insp-section-head" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <span>{title}</span><ChevronDown size={16} />
      </button>
      {open && <div className="insp-section-body">{children}</div>}
    </section>
  );
}

/** Bewerkbare lijst (antwoordopties / stellingen) met drag-reorder. */
function ItemList({ items, onChange, max, placeholder, colors, correct, onToggleCorrect, addLabel }) {
  const { t } = useT();
  const [drag, setDrag] = useState(null);
  const refs = useRef({});
  const update = (id, label) => onChange(items.map((o) => (o.id === id ? { ...o, label } : o)));
  const add = (focus = true) => {
    if (items.length >= max) return;
    const id = rid();
    onChange([...items, { id, label: '' }]);
    if (focus) setTimeout(() => refs.current[id]?.focus(), 30);
  };
  const remove = (id) => onChange(items.filter((o) => o.id !== id));
  const move = (from, to) => {
    const next = [...items];
    const [it] = next.splice(from, 1);
    next.splice(to, 0, it);
    onChange(next);
  };
  return (
    <div className="item-list">
      {items.map((o, i) => (
        <div key={o.id} className={`item-row ${drag === i ? 'dragging' : ''}`}
          onDragOver={(e) => { e.preventDefault(); if (drag !== null && drag !== i) { move(drag, i); setDrag(i); } }}>
          <span className="item-grip" draggable onDragStart={() => setDrag(i)} onDragEnd={() => setDrag(null)} aria-hidden><GripVertical size={16} /></span>
          {colors && <span className="item-dot" style={{ background: colors[i % colors.length] }} />}
          <input className="input" ref={(el) => { refs.current[o.id] = el; }} value={o.label} maxLength={LIMITS.optionLabel}
            placeholder={`${placeholder} ${i + 1}`}
            onChange={(e) => update(o.id, e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (i === items.length - 1) add(); else refs.current[items[i + 1].id]?.focus(); } }} />
          {onToggleCorrect && (
            <button type="button" className={`item-btn correct ${correct?.includes(o.id) ? 'on' : ''}`} title={t('editor.markCorrect')} aria-pressed={correct?.includes(o.id)} onClick={() => onToggleCorrect(o.id)}>
              <Check size={16} />
            </button>
          )}
          <button type="button" className="item-btn" title={t('common.delete')} aria-label={t('common.delete')} onClick={() => remove(o.id)} disabled={items.length <= 1}>
            <Trash2 size={16} />
          </button>
        </div>
      ))}
      {items.length < max && <button type="button" className="btn btn-ghost btn-sm add-item" onClick={() => add()}><Plus size={16} />{addLabel}</button>}
    </div>
  );
}

function ImageField({ image, onChange }) {
  const { t } = useT();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const input = useRef(null);
  async function handle(file) {
    if (!file) return;
    setBusy(true);
    try {
      const r = await uploadImage(file);
      onChange({ url: r.url, layout: image?.layout || 'right' });
    } catch (e) { toast(t(`errors.${e.code}`) || t('errors.generic'), 'error'); }
    setBusy(false);
  }
  if (!image) {
    return (
      <button type="button" className={`dropzone ${over ? 'over' : ''}`} onClick={() => input.current.click()} disabled={busy}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); handle(e.dataTransfer.files[0]); }}>
        <ImagePlus size={22} />
        <span>{busy ? t('common.uploading') : t('editor.addImage')}</span>
        <small>{t('editor.imageHint')}</small>
        <input ref={input} type="file" accept="image/png,image/jpeg,image/gif,image/webp" hidden onChange={(e) => handle(e.target.files[0])} />
      </button>
    );
  }
  return (
    <div className="image-field">
      <img src={image.url} alt="" />
      <Segmented size="sm" value={image.layout} onChange={(layout) => onChange({ ...image, layout })} options={[
        { value: 'left', icon: PanelLeft, title: t('editor.imgLeft') },
        { value: 'right', icon: PanelRight, title: t('editor.imgRight') },
        { value: 'top', icon: PanelTop, title: t('editor.imgTop') },
        { value: 'background', icon: ImageIcon, title: t('editor.imgBackground') },
      ]} />
      <button type="button" className="btn btn-ghost btn-sm" onClick={() => onChange(null)}><Trash2 size={16} />{t('common.remove')}</button>
    </div>
  );
}

function TimerField({ value, onChange }) {
  const { t } = useT();
  const presets = [0, 15, 30, 60, 90];
  const custom = !presets.includes(value);
  return (
    <div className="timer-field">
      <Segmented size="sm" value={custom ? -1 : value} onChange={(v) => onChange(v === -1 ? 45 : v)}
        options={[...presets.map((p) => ({ value: p, label: p === 0 ? t('editor.noTimer') : `${p}s` })), { value: -1, label: '…' }]} />
      {custom && (
        <div className="inline-input">
          <input className="input" type="number" min={1} max={3600} value={value} onChange={(e) => onChange(Math.max(1, Math.min(3600, Number(e.target.value) || 1)))} />
          <span>{t('editor.seconds')}</span>
        </div>
      )}
    </div>
  );
}

export default function Inspector({ slide, theme, onChange, onChangeType }) {
  const { t } = useT();
  const d = slide.data;
  const set = (patch) => onChange({ ...d, ...patch });
  const q = isQuestion(slide.type);
  const M = SLIDE_META[slide.type];

  return (
    <div className="inspector">
      <div className="insp-type">
        <Menu align="left" trigger={({ toggle }) => (
          <button type="button" className="type-select" onClick={toggle}>
            <span className="type-icon" style={{ '--tc': M.color }}><M.icon size={18} /></span>
            <span><small>{t('editor.slideType')}</small>{t(`types.${slide.type}`)}</span>
            <ChevronDown size={16} />
          </button>
        )}>
          {TYPE_ORDER.map((type) => {
            const TM = SLIDE_META[type];
            return (
              <button key={type} type="button" className={`menu-item ${type === slide.type ? 'active' : ''}`} onClick={() => type !== slide.type && onChangeType(type)}>
                <span className="type-icon sm" style={{ '--tc': TM.color }}><TM.icon size={14} /></span>
                <span>{t(`types.${type}`)}</span>
              </button>
            );
          })}
        </Menu>
      </div>

      <Section title={t('editor.content')}>
        <Field label={q ? t('editor.question') : slide.type === 'content' && d.layout === 'bignumber' ? t('editor.number') : t('editor.heading')}>
          <textarea className="input autosize" rows={2} value={d.title} maxLength={LIMITS.title} placeholder={q ? t('editor.questionPlaceholder') : t('editor.headingPlaceholder')}
            onChange={(e) => set({ title: e.target.value })} />
        </Field>
        <Field label={slide.type === 'content' && d.layout === 'quote' ? t('editor.quoteAuthor') : t('editor.description')}>
          <textarea className="input autosize" rows={2} value={d.description} maxLength={LIMITS.description} placeholder={t('editor.descriptionPlaceholder')}
            onChange={(e) => set({ description: e.target.value })} />
        </Field>

        {slide.type === 'multiple_choice' && (
          <Field label={t('editor.options')} hint={d.correct?.length ? t('editor.correctHint') : t('editor.optionsHint')}>
            <ItemList items={d.options} max={LIMITS.options} placeholder={t('editor.option')} colors={theme?.chart} addLabel={t('editor.addOption')}
              onChange={(options) => set({ options, correct: (d.correct || []).filter((c) => options.some((o) => o.id === c)) })}
              correct={d.correct} onToggleCorrect={(id) => set({ correct: d.correct.includes(id) ? d.correct.filter((c) => c !== id) : [...d.correct, id] })} />
          </Field>
        )}
        {slide.type === 'scale' && (
          <>
            <Field label={t('editor.statements')}>
              <ItemList items={d.statements} max={LIMITS.statements} placeholder={t('editor.statement')} colors={theme?.chart} addLabel={t('editor.addStatement')}
                onChange={(statements) => set({ statements })} />
            </Field>
            <div className="grid-2">
              <Field label={t('editor.scaleMin')}>
                <select className="input" value={d.min} onChange={(e) => set({ min: Number(e.target.value) })}>
                  {[0, 1].map((v) => <option key={v} value={v}>{v}</option>)}
                </select>
              </Field>
              <Field label={t('editor.scaleMax')}>
                <select className="input" value={d.max} onChange={(e) => set({ max: Number(e.target.value) })}>
                  {[3, 4, 5, 6, 7, 8, 9, 10].map((v) => <option key={v} value={v}>{v}</option>)}
                </select>
              </Field>
              <Field label={t('editor.minLabel')}><input className="input" value={d.minLabel} maxLength={60} onChange={(e) => set({ minLabel: e.target.value })} /></Field>
              <Field label={t('editor.maxLabel')}><input className="input" value={d.maxLabel} maxLength={60} onChange={(e) => set({ maxLabel: e.target.value })} /></Field>
            </div>
          </>
        )}
        {slide.type === 'content' && (
          <Field label={t('editor.layout')}>
            <Segmented value={d.layout} onChange={(layout) => set({ layout })} options={[
              { value: 'center', icon: AlignCenter, title: t('editor.layoutCenter') },
              { value: 'left', icon: AlignLeft, title: t('editor.layoutLeft') },
              { value: 'quote', icon: Quote, title: t('editor.layoutQuote') },
              { value: 'bignumber', icon: Hash, title: t('editor.layoutNumber') },
            ]} />
          </Field>
        )}
        {slide.type === 'welcome' && (
          <Toggle label={t('editor.showQr')} hint={t('editor.showQrHint')} checked={d.showQr} onChange={(showQr) => set({ showQr })} />
        )}
      </Section>

      <Section title={t('editor.image')} defaultOpen={!!d.image}>
        <ImageField image={d.image} onChange={(image) => set({ image })} />
      </Section>

      {slide.type === 'multiple_choice' && (
        <Section title={t('editor.display')}>
          <Field label={t('editor.chartType')}>
            <Segmented value={d.chart} onChange={(chart) => set({ chart })} options={[
              { value: 'bars', icon: ChartBar, label: t('editor.chartBars') },
              { value: 'columns', icon: ChartColumn, label: t('editor.chartColumns') },
              { value: 'donut', icon: CircleDot, label: t('editor.chartDonut') },
              { value: 'pie', icon: ChartPie, label: t('editor.chartPie') },
            ]} />
          </Field>
          <Toggle label={t('editor.showPercent')} checked={d.showPercent} onChange={(showPercent) => set({ showPercent })} />
          <Toggle label={t('editor.multiple')} checked={d.multiple} onChange={(multiple) => set({ multiple })} />
          {d.multiple && (
            <Field label={t('editor.maxChoices')}>
              <input className="input" type="number" min={1} max={d.options.length} value={d.maxChoices}
                onChange={(e) => set({ maxChoices: Math.max(1, Math.min(LIMITS.options, Number(e.target.value) || 1)) })} />
            </Field>
          )}
        </Section>
      )}
      {slide.type === 'wordcloud' && (
        <Section title={t('editor.display')}>
          <Field label={t('editor.wordsPerPerson')}>
            <Segmented value={d.maxWords} onChange={(maxWords) => set({ maxWords })} options={[1, 2, 3, 4, 5].map((n) => ({ value: n, label: String(n) }))} />
          </Field>
          <Field label={t('editor.maxLength')}>
            <input className="input" type="number" min={3} max={LIMITS.word} value={d.maxLength} onChange={(e) => set({ maxLength: Math.max(3, Math.min(LIMITS.word, Number(e.target.value) || 3)) })} />
          </Field>
        </Section>
      )}
      {slide.type === 'open' && (
        <Section title={t('editor.display')}>
          <Field label={t('editor.openDisplay')}>
            <Segmented value={d.display} onChange={(display) => set({ display })} options={[
              { value: 'cards', icon: LayoutGrid, label: t('editor.dispCards') },
              { value: 'spotlight', icon: Sparkles, label: t('editor.dispSpotlight') },
              { value: 'list', icon: List, label: t('editor.dispList') },
            ]} />
          </Field>
          <Toggle label={t('editor.moderation')} hint={t('editor.moderationHint')} checked={d.moderation} onChange={(moderation) => set({ moderation })} />
          <Field label={t('editor.askName')} hint={t('editor.askNameHint')}>
            <Segmented value={d.askName || 'off'} onChange={(askName) => set({ askName })} options={[
              { value: 'off', label: t('editor.askNameOff') },
              { value: 'optional', label: t('editor.askNameOptional') },
              { value: 'required', label: t('editor.askNameRequired') },
            ]} />
          </Field>
          {d.askName && d.askName !== 'off' && (
            <Toggle label={t('editor.showNames')} hint={t('editor.showNamesHint')} checked={d.showNames !== false} onChange={(showNames) => set({ showNames })} />
          )}
          <Field label={t('editor.maxChars')}>
            <input className="input" type="number" min={10} max={LIMITS.openText} value={d.maxLength} onChange={(e) => set({ maxLength: Math.max(10, Math.min(LIMITS.openText, Number(e.target.value) || 10)) })} />
          </Field>
        </Section>
      )}

      {q && (
        <Section title={t('editor.votingResults')}>
          <Field label={t('editor.timer')}>
            <TimerField value={d.timer} onChange={(timer) => set({ timer })} />
          </Field>
          {d.timer > 0 && <Toggle label={t('editor.timerAutoStart')} hint={t('editor.timerAutoStartHint')} checked={d.timerAutoStart} onChange={(timerAutoStart) => set({ timerAutoStart })} />}
          <Field label={t('editor.resultsMode')} hint={t(`editor.resultsMode_${d.resultsMode}_hint`)}>
            <Segmented value={d.resultsMode} onChange={(resultsMode) => set({ resultsMode })} options={[
              { value: 'live', label: t('editor.rmLive') },
              { value: 'after_timer', label: t('editor.rmAfterTimer') },
              { value: 'manual', label: t('editor.rmManual') },
            ]} />
          </Field>
          <Toggle label={t('editor.allowChange')} checked={d.allowChange} onChange={(allowChange) => set({ allowChange })} />
          <Toggle label={t('editor.resultsOnPhones')} hint={t('editor.resultsOnPhonesHint')} checked={d.showResultsOnPhones} onChange={(showResultsOnPhones) => set({ showResultsOnPhones })} />
        </Section>
      )}

      <Section title={t('editor.notes')} defaultOpen={!!d.notes}>
        <textarea className="input" rows={4} value={d.notes} maxLength={2000} placeholder={t('editor.notesPlaceholder')} onChange={(e) => set({ notes: e.target.value })} />
      </Section>
    </div>
  );
}
