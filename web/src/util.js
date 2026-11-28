const dos = (n) => String(n).padStart(2, '0');

/** Fecha local de hoy como YYYY-MM-DD. */
export function hoy(fecha = new Date()) {
  return `${fecha.getFullYear()}-${dos(fecha.getMonth() + 1)}-${dos(fecha.getDate())}`;
}

/** Hora local actual (redondeada) como YYYY-MM-DDTHH:mm. */
export function ahora(fecha = new Date()) {
  return `${hoy(fecha)}T${dos(fecha.getHours())}:${dos(fecha.getMinutes())}`;
}

/** Convierte un objeto de filtros en query string, omitiendo vacíos. */
export function consulta(filtros) {
  const p = new URLSearchParams();
  Object.entries(filtros).forEach(([k, v]) => {
    if (v !== '' && v !== null && v !== undefined) p.set(k, v);
  });
  const s = p.toString();
  return s ? `?${s}` : '';
}

/** Pide confirmación antes de una acción difícil de deshacer (diálogo nativo, accesible por teclado). */
export const confirmar = (mensaje) => window.confirm(mensaje);

/** Muestra 'YYYY-MM-DDTHH:mm' como 'YYYY-MM-DD HH:mm'. */
export const verFechaHora = (s) => (s ? s.replace('T', ' ') : '');
