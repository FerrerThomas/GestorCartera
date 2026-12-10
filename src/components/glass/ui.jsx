import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Icon from './Icon.jsx';
import { useSheet } from './useSheet.js';
import { haptic } from '../../utils/haptics.js';

const reduceMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const scrollToTop = () => window.scrollTo({ top: 0, behavior: reduceMotion() ? 'auto' : 'smooth' });

export const TABS = [
  { id: 'resumen', label: 'Resumen', icon: 'home' },
  { id: 'movimientos', label: 'Movimientos', icon: 'list' },
  { id: 'presupuesto', label: 'Presupuesto', icon: 'pie' },
  { id: 'cartera', label: 'Cartera', icon: 'chart' },
];

export function TabBar({ current, onChange, onNew, userEmail }) {
  const index = TABS.findIndex((t) => t.id === current);
  return (
    <div className="tabbar-wrap">
      <div className="side-brand" aria-hidden="true">
        <span className="side-brand-mark">
          <i style={{ height: 7 }} />
          <i style={{ height: 11 }} />
          <i style={{ height: 15 }} />
        </span>
        Mi Cartera
      </div>
      <nav
        aria-label="Secciones"
        className="tabbar glass"
        style={{ '--tab-i': Math.max(index, 0), '--tab-n': TABS.length }}
      >
        {/* La "lente" de la pestaña activa se desliza entre pestañas. */}
        <span className="tab-lens" aria-hidden="true" data-hidden={index < 0 || undefined} />
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            className="tab"
            aria-current={current === t.id ? 'page' : undefined}
            // Tocar la pestaña en la que ya estás vuelve arriba, como en iOS.
            onClick={() => (current === t.id ? scrollToTop() : onChange(t.id))}
          >
            <Icon name={t.icon} size={24} />
            <span className="tab-label">{t.label}</span>
          </button>
        ))}
      </nav>
      <button type="button" className="fab glass tint" aria-label="Nuevo movimiento" onClick={onNew}>
        <Icon name="plus" size={28} stroke={2.4} />
        <span className="fab-label">Nuevo movimiento</span>
      </button>
      <button
        type="button"
        className="side-footer tab"
        aria-current={current === 'ajustes' ? 'page' : undefined}
        onClick={() => onChange('ajustes')}
      >
        <span className="side-avatar" aria-hidden="true">
          {String(userEmail ?? '?')[0].toUpperCase()}
        </span>
        <span className="side-footer-text">
          <span>Ajustes</span>
          <small>{userEmail}</small>
        </span>
      </button>
    </div>
  );
}

// Línea + área a partir de una serie de números (se escala al alto disponible).
export function Sparkline({ values, height = 64, color = '#fff', fillOpacity = 0.12, className, style, label }) {
  if (!values || values.length < 2) return null;
  const W = 320;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const pad = 6;
  const pts = values.map((v, i) => [
    (i / (values.length - 1)) * W,
    pad + (1 - (v - min) / span) * (height - pad * 2),
  ]);
  const line = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
  return (
    <svg
      viewBox={`0 0 ${W} ${height}`}
      preserveAspectRatio="none"
      className={className}
      style={{ width: '100%', height, ...style }}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : 'true'}
    >
      <path d={`${line} L${W} ${height} L0 ${height} Z`} fill={color} fillOpacity={fillOpacity} />
      <path
        d={line}
        fill="none"
        stroke={color}
        strokeWidth="2.4"
        strokeLinejoin="round"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

export function Segmented({ options, value, onChange, label, className = '', glass = 'glass' }) {
  const index = options.findIndex((o) => o.value === value);
  return (
    <div
      role="group"
      aria-label={label}
      className={`segmented ${glass} ${className}`}
      style={{ '--seg-i': Math.max(index, 0), '--seg-n': options.length }}
    >
      {index >= 0 && <span className="seg-thumb" aria-hidden="true" />}
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={value === o.value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

// Aviso flotante: baja desde arriba, se va por el mismo camino y se puede
// descartar empujándolo hacia arriba. Mientras lo tocás no se cierra solo.
export function Toast({ message, onDone }) {
  const ref = useRef(null);
  const timer = useRef(0);
  const drag = useRef(null);
  const [text, setText] = useState('');

  const leave = useCallback(() => {
    clearTimeout(timer.current);
    const el = ref.current;
    const finish = () => {
      setText('');
      onDone();
    };
    if (!el) return finish();
    el.style.transition = 'transform 200ms var(--ease-out), opacity 200ms var(--ease-out)';
    el.style.transform = 'translate(-50%, calc(-100% - 24px))';
    el.style.opacity = '0';
    timer.current = setTimeout(finish, 200);
    return undefined;
  }, [onDone]);

  const arm = useCallback(
    (ms) => {
      clearTimeout(timer.current);
      timer.current = setTimeout(leave, ms);
    },
    [leave]
  );

  useLayoutEffect(() => {
    if (!message) return;
    setText(message);
    const el = ref.current;
    if (el) {
      // Un aviso nuevo mientras otro se iba: vuelve a su lugar.
      el.style.transition = '';
      el.style.transform = '';
      el.style.opacity = '';
    }
    arm(3200);
  }, [message, arm]);
  useEffect(() => () => clearTimeout(timer.current), []);

  if (!text) return null;
  return (
    <div
      ref={ref}
      className="toast glass"
      role="status"
      onTouchStart={(e) => {
        clearTimeout(timer.current);
        drag.current = { y0: e.touches[0].clientY, t0: e.timeStamp, dy: 0 };
      }}
      onTouchMove={(e) => {
        const d = drag.current;
        if (!d) return;
        const raw = e.touches[0].clientY - d.y0;
        // Hacia arriba sigue al dedo; hacia abajo resiste.
        d.dy = raw < 0 ? raw : (raw * 0.55 * 60) / (60 + 0.55 * raw);
        ref.current.style.transition = 'none';
        ref.current.style.transform = `translate(-50%, ${d.dy}px)`;
      }}
      onTouchEnd={(e) => {
        const d = drag.current;
        drag.current = null;
        if (!d) return;
        const v = d.dy / Math.max(e.timeStamp - d.t0, 1);
        if (d.dy < -16 || v < -0.3) leave();
        else {
          ref.current.style.transition = 'transform 300ms var(--ease-out)';
          ref.current.style.transform = '';
          arm(2000);
        }
      }}
    >
      {text}
    </div>
  );
}

// Hoja de acción estilo iOS: mensaje + acciones + Cancelar.
export function ActionSheet({ message, actions, onClose, zIndex }) {
  const { overlayProps, sheetRef, dismiss } = useSheet(onClose);
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && dismiss();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [dismiss]);
  return (
    <div className="sheet-overlay" {...overlayProps} style={zIndex ? { zIndex } : undefined}>
      <div className="action-sheet" role="dialog" aria-modal="true" ref={sheetRef}>
        <div className="action-group">
          {message && <div className="action-msg">{message}</div>}
          {actions.map((a) => (
            <button
              key={a.label}
              type="button"
              className={a.danger ? 'danger' : undefined}
              onClick={() => {
                if (a.danger) haptic();
                a.onSelect();
                dismiss();
              }}
            >
              {a.label}
            </button>
          ))}
        </div>
        <div className="action-group">
          <button type="button" className="bold" onClick={() => dismiss()}>
            Cancelar
          </button>
        </div>
      </div>
    </div>
  );
}

// Título grande de la pantalla + barra compacta translúcida que aparece
// cuando el título se va por arriba (como las large titles de iOS).
// La barra es del color del encabezado porque la barra de estado del iPhone
// (black-translucent) tiene texto blanco: así siempre se lee la hora.
export function LargeTitle({ children, hero }) {
  const ref = useRef(null);
  const [compact, setCompact] = useState(false);
  useEffect(() => {
    let raf = 0;
    const check = () => {
      raf = 0;
      const el = ref.current;
      if (!el) return;
      const bar = document.querySelector('.navbar');
      const limit = bar ? bar.offsetHeight : 60;
      setCompact(el.getBoundingClientRect().bottom < limit);
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(check);
    };
    check();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, []);
  return (
    <>
      <h1 ref={ref} className="large-title">
        {children}
      </h1>
      {createPortal(
        <div
          className="navbar"
          data-on={compact || undefined}
          aria-hidden="true"
          style={{ '--hero': `var(--hero-${hero})` }}
          onClick={scrollToTop}
        >
          <span>{children}</span>
        </div>,
        document.body
      )}
    </>
  );
}

export function MigrationBanner() {
  return (
    <div className="banner warn" role="note">
      <Icon name="warning" size={20} stroke={2.2} style={{ flex: 'none', marginTop: 1 }} />
      <span>
        Para usar gastos, ingresos y presupuestos falta correr <strong>supabase/migrations/006_movements.sql</strong> en
        el SQL Editor de Supabase.
      </span>
    </div>
  );
}

export function Progress({ ratio, color, pace }) {
  return (
    <div className="progress" aria-hidden="true">
      <span style={{ width: `${Math.min(100, Math.max(0, ratio * 100))}%`, background: color }} />
      {pace != null && pace > 0 && pace < 1 && <i className="pace" style={{ left: `${pace * 100}%` }} />}
    </div>
  );
}

// "Hoy", "Ayer", "Domingo 9".
export function dayLabel(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diff = Math.round((today - date) / 86400000);
  if (diff === 0) return 'Hoy';
  if (diff === 1) return 'Ayer';
  const s = date.toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric' });
  return s[0].toUpperCase() + s.slice(1);
}

export function todayLong() {
  const s = new Date().toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' });
  return s[0].toUpperCase() + s.slice(1);
}
