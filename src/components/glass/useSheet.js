import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';

// Hoja estilo iOS:
// - entra desde abajo con una transición (interrumpible, no keyframes);
// - se arrastra 1:1 con el dedo (desde la manija/encabezado, o desde el
//   contenido cuando está scrolleado arriba de todo);
// - al soltar proyecta el impulso y decide cerrar o volver, heredando la
//   velocidad del dedo para que no haya "costura" entre arrastre y animación;
// - hacia arriba resiste (rubber-band) en vez de frenar en seco;
// - sale por el mismo camino por el que entró.

const EASE_DRAWER = 'cubic-bezier(0.32, 0.72, 0, 1)'; // curva de hoja de iOS
const DRAWER_SLOPE = 0.72 / 0.32; // pendiente inicial de esa curva
const SCRIM = 0.3;

const reduceMotion = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// Resistencia progresiva pasado el borde.
function rubberband(over, dim, c = 0.55) {
  return (over * dim * c) / (dim + c * Math.abs(over));
}
// Proyección del impulso (la misma forma exponencial que usa iOS al scrollear).
function project(vPxPerMs, rate = 0.998) {
  return (vPxPerMs * rate) / (1 - rate);
}
// Valor que se ve en pantalla ahora (para arrancar desde ahí si se interrumpe).
function currentY(el) {
  const t = getComputedStyle(el).transform;
  if (!t || t === 'none') return 0;
  return new DOMMatrixReadOnly(t).m42;
}

export function useSheet(onClose) {
  const overlayRef = useRef(null);
  const sheetRef = useRef(null);
  const closing = useRef(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const setScrim = (alpha, transition) => {
    const ov = overlayRef.current;
    if (!ov) return;
    ov.style.transition = transition ?? 'none';
    ov.style.backgroundColor = alpha == null ? '' : `rgba(0, 0, 0, ${alpha})`;
  };

  // Entrada.
  useLayoutEffect(() => {
    const el = sheetRef.current;
    if (!el) return;
    if (reduceMotion()) {
      el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: 'ease-out' });
      return;
    }
    el.style.transition = 'none';
    el.style.transform = 'translateY(calc(100% + 40px))';
    setScrim(0);
    el.getBoundingClientRect(); // fija el estado inicial antes de transicionar
    el.style.transition = `transform 480ms ${EASE_DRAWER}`;
    el.style.transform = '';
    setScrim(null, `background-color 480ms ${EASE_DRAWER}`);
  }, []);

  // Cierre animado. `velocity` (px/ms) viene del dedo cuando se cerró arrastrando.
  const dismiss = useCallback((after, velocity = 0) => {
    if (closing.current) return;
    closing.current = true;
    const el = sheetRef.current;
    const done = () => (typeof after === 'function' ? after : onCloseRef.current)?.();
    if (!el) {
      done();
      return;
    }
    if (reduceMotion()) {
      el.style.transition = 'opacity 180ms ease-out';
      el.style.opacity = '0';
      setScrim(0, 'background-color 180ms ease-out');
      setTimeout(done, 180);
      return;
    }
    const y = currentY(el);
    const distance = Math.max(el.offsetHeight + 40 - y, 1);
    // Duración elegida para que la curva arranque a la velocidad del dedo.
    const ms = velocity > 0.05 ? clamp((DRAWER_SLOPE * distance) / velocity, 180, 380) : 300;
    el.style.transition = `transform ${ms}ms ${EASE_DRAWER}`;
    el.style.transform = `translateY(${y + distance}px)`;
    setScrim(0, `background-color ${ms}ms ${EASE_DRAWER}`);
    setTimeout(done, ms);
  }, []);

  // Arrastre con el dedo.
  useEffect(() => {
    const ov = overlayRef.current;
    const el = sheetRef.current;
    if (!ov || !el) return undefined;
    let g = null;

    const settle = () => {
      el.style.transition = `transform 480ms ${EASE_DRAWER}`;
      el.style.transform = '';
      setScrim(null, `background-color 480ms ${EASE_DRAWER}`);
    };

    const onStart = (e) => {
      g = null;
      if (closing.current || e.touches.length > 1) return;
      // Solo la hoja de más arriba (las anidadas tienen su propio overlay).
      if (e.target.closest?.('.sheet-overlay') !== ov) return;
      const t = e.touches[0];
      const inSheet = el.contains(e.target);
      g = {
        x0: t.clientX,
        y0: t.clientY,
        inSheet,
        scroller: inSheet ? e.target.closest('.sheet-body, .search-results') : null,
        base: currentY(el),
        decided: false,
        dragging: false,
        y: 0,
        hist: [],
      };
      // Agarrar la hoja mientras todavía se mueve: sigue desde donde está.
      if (Math.abs(g.base) > 0.5 && inSheet) {
        el.style.transition = 'none';
        el.style.transform = `translateY(${g.base}px)`;
        g.decided = true;
        g.dragging = true;
        g.y = g.base;
      }
    };

    const onMove = (e) => {
      if (!g) return;
      if (!g.inSheet) {
        e.preventDefault(); // que no scrollee la pantalla de atrás
        return;
      }
      const t = e.touches[0];
      const dx = t.clientX - g.x0;
      const dy = t.clientY - g.y0;
      if (!g.decided) {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return; // histéresis
        g.decided = true;
        const vertical = Math.abs(dy) > Math.abs(dx);
        const canScroll = g.scroller && g.scroller.scrollHeight > g.scroller.clientHeight + 1;
        const atTop = !canScroll || g.scroller.scrollTop <= 0;
        if (vertical && ((dy > 0 && atTop) || (dy < 0 && !canScroll))) {
          g.dragging = true;
          g.y0 = t.clientY; // arranca acá: sin salto por la histéresis
        } else if (!g.scroller) {
          e.preventDefault();
          g = null;
          return;
        } else {
          g = null; // es un scroll del contenido
          return;
        }
      }
      if (!g.dragging) return;
      e.preventDefault();
      let y = g.base + (t.clientY - g.y0);
      if (y < 0) y = -rubberband(-y, el.offsetHeight);
      el.style.transition = 'none';
      el.style.transform = `translateY(${y}px)`;
      setScrim(SCRIM * (1 - clamp(y / el.offsetHeight, 0, 1)));
      g.y = y;
      g.hist.push({ y, t: e.timeStamp });
      if (g.hist.length > 5) g.hist.shift();
    };

    const onEnd = (e) => {
      if (!g?.dragging) {
        g = null;
        return;
      }
      const { hist, y } = g;
      g = null;
      let v = 0;
      if (hist.length > 1) {
        const a = hist[0];
        const b = hist[hist.length - 1];
        const stale = e.timeStamp - b.t > 90; // se quedó quieto antes de soltar
        if (!stale && b.t > a.t) v = (b.y - a.y) / (b.t - a.t);
      }
      const projected = y + project(v);
      // Decide por el signo de la velocidad, no solo por la posición.
      if (y > 0 && v > -0.05 && (projected > el.offsetHeight * 0.45 || v > 0.7)) dismiss(undefined, v);
      else settle();
    };

    ov.addEventListener('touchstart', onStart, { passive: true });
    ov.addEventListener('touchmove', onMove, { passive: false });
    ov.addEventListener('touchend', onEnd);
    ov.addEventListener('touchcancel', onEnd);
    return () => {
      ov.removeEventListener('touchstart', onStart);
      ov.removeEventListener('touchmove', onMove);
      ov.removeEventListener('touchend', onEnd);
      ov.removeEventListener('touchcancel', onEnd);
    };
  }, [dismiss]);

  const overlayProps = {
    ref: overlayRef,
    onMouseDown: (e) => {
      if (e.target === e.currentTarget) dismiss();
    },
  };
  return { overlayProps, sheetRef, dismiss };
}
