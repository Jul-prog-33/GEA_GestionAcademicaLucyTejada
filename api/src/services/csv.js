// Celdas que una hoja de cálculo interpretaría como fórmula.
const PELIGROSA = /^(?:[\t\r\n]|[\s\uFEFF]*[=+\-@])/u;

function celda(valor) {
  if (valor === null || valor === undefined) return '';
  if (typeof valor === 'number') return String(valor);
  let s = String(valor);
  if (PELIGROSA.test(s)) s = `'${s}`; // se neutraliza con comilla simple inicial
  if (/[",\r\n]/.test(s)) s = `"${s.replace(/"/g, '""')}"`;
  return s;
}

/**
 * Genera un CSV (UTF-8 con BOM, filas separadas por CRLF) para abrir bien en Excel.
 * columnas: [{ clave, titulo }]; filas: objetos.
 */
export function toCsv(columnas, filas) {
  const lineas = [
    columnas.map((c) => celda(c.titulo)).join(','),
    ...filas.map((f) => columnas.map((c) => celda(f[c.clave])).join(',')),
  ];
  return `﻿${lineas.join('\r\n')}`;
}
