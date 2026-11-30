import { vi } from 'vitest';

/**
 * Sustituye `fetch` por un simulador. `rutas`: { 'GET /api/x': cuerpo | (cuerpoPeticion)=>cuerpo | { status, cuerpo } }.
 * Devuelve { llamadas }, con { metodo, url, cuerpo } de cada petición hecha.
 */
export function simularFetch(rutas) {
  const llamadas = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url, opciones = {}) => {
      const metodo = opciones.method ?? 'GET';
      const cuerpo = opciones.body && typeof opciones.body === 'string' ? JSON.parse(opciones.body) : undefined;
      llamadas.push({ metodo, url, cuerpo });
      const entrada = rutas[`${metodo} ${url}`];
      if (entrada === undefined) {
        return new Response(JSON.stringify({ error: { message: `sin simulación para ${metodo} ${url}` } }), { status: 404, headers: { 'Content-Type': 'application/json' } });
      }
      const r = typeof entrada === 'function' ? entrada(cuerpo) : entrada;
      const status = r?.status ?? 200;
      return new Response(JSON.stringify(r?.status ? r.cuerpo : r), { status, headers: { 'Content-Type': 'application/json' } });
    }),
  );
  return { llamadas };
}
