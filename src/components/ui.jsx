import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, CheckCircle2, AlertCircle, Loader2 } from 'lucide-react';
import { useT } from '../lib/i18n.jsx';

export function Button({ variant = 'secondary', size, icon: Icon, children, loading, className = '', ...props }) {
  return (
    <button type="button" className={`btn btn-${variant} ${size ? `btn-${size}` : ''} ${!children ? 'btn-icon' : ''} ${className}`} disabled={loading || props.disabled} {...props}>
      {loading ? <Loader2 className="spin" size={18} /> : Icon && <Icon size={18} />}
      {children && <span>{children}</span>}
    </button>
  );
}

export function Field({ label, hint, error, children, className = '' }) {
  return (
    <label className={`field ${className}`}>
      {label && <span className="field-label">{label}</span>}
      {children}
      {error ? <span className="field-error">{error}</span> : hint && <span className="field-hint">{hint}</span>}
    </label>
  );
}

export function Toggle({ checked, onChange, label, hint, disabled }) {
  return (
    <label className={`toggle ${disabled ? 'disabled' : ''}`}>
      <span className="toggle-text">
        <span>{label}</span>
        {hint && <small>{hint}</small>}
      </span>
      <input type="checkbox" role="switch" checked={!!checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span className="toggle-ui" aria-hidden />
    </label>
  );
}

export function Segmented({ value, onChange, options, size }) {
  return (
    <div className={`segmented ${size === 'sm' ? 'sm' : ''}`} role="radiogroup">
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={value === o.value}
          className={value === o.value ? 'active' : ''} onClick={() => onChange(o.value)} title={o.title || o.label}>
          {o.icon && <o.icon size={16} />}
          {o.label && <span>{o.label}</span>}
        </button>
      ))}
    </div>
  );
}

export function Modal({ open, onClose, title, children, footer, width = 520 }) {
  const t = useT().t;
  useEffect(() => {
    if (!open) return undefined;
    const fn = (e) => e.key === 'Escape' && onClose?.();
    window.addEventListener('keydown', fn);
    return () => window.removeEventListener('keydown', fn);
  }, [open, onClose]);
  if (!open) return null;
  return createPortal(
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title} style={{ maxWidth: width }}>
        <div className="modal-head">
          <h2>{title}</h2>
          <button type="button" className="btn btn-ghost btn-icon" onClick={onClose} aria-label={t('common.close')}><X size={18} /></button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

/* ---- Bevestigingsdialoog als promise ---- */
const ConfirmCtx = createContext(null);
export const useConfirm = () => useContext(ConfirmCtx);

/* ---- Toasts ---- */
const ToastCtx = createContext(null);
export const useToast = () => useContext(ToastCtx);

export function Providers({ children }) {
  const { t } = useT();
  const [toasts, setToasts] = useState([]);
  const [confirmState, setConfirmState] = useState(null);
  const resolver = useRef(null);

  const toast = useCallback((message, type = 'success') => {
    const id = Math.random().toString(36).slice(2);
    setToasts((l) => [...l, { id, message, type }]);
    setTimeout(() => setToasts((l) => l.filter((x) => x.id !== id)), 3500);
  }, []);
  const confirm = useCallback((opts) => new Promise((resolve) => {
    resolver.current = resolve;
    setConfirmState(opts);
  }), []);
  const close = (v) => { resolver.current?.(v); setConfirmState(null); };

  return (
    <ToastCtx.Provider value={toast}>
      <ConfirmCtx.Provider value={confirm}>
        {children}
        <Modal open={!!confirmState} onClose={() => close(false)} title={confirmState?.title} width={440}
          footer={<>
            <Button variant="ghost" onClick={() => close(false)}>{t('common.cancel')}</Button>
            <Button variant={confirmState?.danger ? 'danger' : 'primary'} onClick={() => close(true)} autoFocus>{confirmState?.confirmLabel || t('common.confirm')}</Button>
          </>}>
          <p className="muted">{confirmState?.message}</p>
        </Modal>
        {createPortal(
          <div className="toasts" role="status" aria-live="polite">
            {toasts.map((x) => (
              <div key={x.id} className={`toast toast-${x.type}`}>
                {x.type === 'error' ? <AlertCircle size={18} /> : <CheckCircle2 size={18} />}
                {x.message}
              </div>
            ))}
          </div>,
          document.body,
        )}
      </ConfirmCtx.Provider>
    </ToastCtx.Provider>
  );
}

export function Menu({ trigger, children, align = 'right' }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const fn = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); };
    const key = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', fn);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('mousedown', fn); document.removeEventListener('keydown', key); };
  }, [open]);
  return (
    <div className="menu-wrap" ref={ref}>
      {trigger({ open, toggle: () => setOpen((o) => !o) })}
      {open && <div className={`menu menu-${align}`} onClick={() => setOpen(false)} role="menu">{children}</div>}
    </div>
  );
}
export function MenuItem({ icon: Icon, children, danger, ...props }) {
  return (
    <button type="button" role="menuitem" className={`menu-item ${danger ? 'danger' : ''}`} {...props}>
      {Icon && <Icon size={16} />}<span>{children}</span>
    </button>
  );
}

export const Spinner = ({ label }) => (
  <div className="spinner-wrap"><Loader2 className="spin" size={28} />{label && <span>{label}</span>}</div>
);

export function Logo({ name = 'AwesomeLivepoll', logo, small }) {
  if (logo) {
    return (
      <span className={`logo ${small ? 'small' : ''}`}>
        <img src={logo} alt="" className="logo-img" />
        <span>{name}</span>
      </span>
    );
  }
  return (
    <span className={`logo ${small ? 'small' : ''}`}>
      <svg viewBox="0 0 64 64" aria-hidden><rect width="64" height="64" rx="16" fill="currentColor" /><rect x="14" y="30" width="9" height="20" rx="4.5" fill="#fff" /><rect x="27.5" y="14" width="9" height="36" rx="4.5" fill="#fff" /><rect x="41" y="24" width="9" height="26" rx="4.5" fill="#fff" opacity=".6" /></svg>
      <span>{name}</span>
    </span>
  );
}

export function EmptyState({ icon: Icon, title, text, action }) {
  return (
    <div className="empty">
      {Icon && <div className="empty-icon"><Icon size={32} /></div>}
      <h3>{title}</h3>
      {text && <p>{text}</p>}
      {action}
    </div>
  );
}
