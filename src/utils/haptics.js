// Háptico liviano. Android/Chrome tiene la Vibration API; Safari en iOS (18+)
// no la tiene, pero dispara un "tick" del Taptic Engine al activar un
// <input type="checkbox" switch> a través de su <label>. Tiene que llamarse
// dentro del gesto del usuario (click/touchend), si no iOS lo ignora.
// Uso: solo en momentos con significado (guardar, confirmar, borrar).
export function haptic() {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(8);
      return;
    }
    const label = document.createElement('label');
    label.setAttribute('aria-hidden', 'true');
    label.style.display = 'none';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.setAttribute('switch', '');
    label.appendChild(input);
    document.head.appendChild(label);
    label.click();
    label.remove();
  } catch {
    // sin háptico: no pasa nada
  }
}
