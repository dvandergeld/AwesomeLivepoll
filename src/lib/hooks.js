import { useEffect, useRef, useState, useCallback } from 'react';
import { io } from 'socket.io-client';

/** Socket-verbinding voor presentator (display + regie). */
export function usePresenterSocket(presentationId) {
  const [data, setData] = useState(null);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState(null);
  const [reactions, setReactions] = useState([]);
  const socketRef = useRef(null);
  const offsetRef = useRef(0);

  useEffect(() => {
    const socket = io({ auth: { role: 'presenter', presentationId, display: true }, transports: ['websocket', 'polling'] });
    socketRef.current = socket;
    socket.on('connect', () => { setConnected(true); setError(null); });
    socket.on('disconnect', () => setConnected(false));
    socket.on('connect_error', (e) => setError(e.message));
    socket.on('auth:expired', () => setError('unauthorized'));
    socket.on('state', (payload) => {
      offsetRef.current = payload.serverNow - Date.now();
      setData(payload);
    });
    socket.on('results', ({ slideId, results, participants }) => {
      setData((d) => (d ? { ...d, participants, results: { ...d.results, [slideId]: results } } : d));
    });
    socket.on('presence', ({ participants, joined }) => setData((d) => (d ? { ...d, participants, joined } : d)));
    socket.on('reaction', (r) => {
      const item = { ...r, x: 8 + Math.random() * 84, drift: (Math.random() - 0.5) * 120, born: Date.now() };
      setReactions((list) => [...list.slice(-40), item]);
      setTimeout(() => setReactions((list) => list.filter((x) => x.id !== r.id)), 3200);
    });
    return () => socket.disconnect();
  }, [presentationId]);

  const emit = useCallback((event, payload) => socketRef.current?.emit(event, payload), []);
  return { data, connected, error, emit, reactions, offset: offsetRef };
}

/** Resterende tijd (ms) t.o.v. de serverklok. */
export function useCountdown(endsAt, offsetMs = 0) {
  const [left, setLeft] = useState(() => (endsAt ? Math.max(0, endsAt - (Date.now() + offsetMs)) : null));
  useEffect(() => {
    if (!endsAt) { setLeft(null); return undefined; }
    const tick = () => setLeft(Math.max(0, endsAt - (Date.now() + offsetMs)));
    tick();
    const t = setInterval(tick, 200);
    return () => clearInterval(t);
  }, [endsAt, offsetMs]);
  return left;
}

export function useDebouncedCallback(fn, delay) {
  const fnRef = useRef(fn);
  fnRef.current = fn;
  const timer = useRef(null);
  const pending = useRef(null);
  const flush = useCallback(() => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; fnRef.current(...pending.current); }
  }, []);
  const call = useCallback((...args) => {
    pending.current = args;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => { timer.current = null; fnRef.current(...args); }, delay);
  }, [delay]);
  useEffect(() => () => flush(), [flush]);
  return [call, flush];
}

export function useKey(handler, deps = []) {
  useEffect(() => {
    const fn = (e) => {
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      handler(e);
    };
    window.addEventListener('keydown', fn);
    return () => window.removeEventListener('keydown', fn);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}
