import { describe, it, expect } from 'vitest';
import { toCsv } from '../src/services/csv.js';

const cols = [{ clave: 'nombre', titulo: 'Nombre' }, { clave: 'documento', titulo: 'Documento' }];

describe('toCsv', () => {
  it('empieza con BOM UTF-8, usa encabezados legibles y separa filas con CRLF', () => {
    const csv = toCsv(cols, [{ nombre: 'Ana', documento: '1' }, { nombre: 'Luis', documento: '2' }]);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv.slice(1).split('\r\n')).toEqual(['Nombre,Documento', 'Ana,1', 'Luis,2']);
  });

  it('escapa comas y comillas dobles', () => {
    const csv = toCsv(cols, [{ nombre: 'Ana, "La Flaca"', documento: '1' }]);
    expect(csv).toContain('"Ana, ""La Flaca""",1');
  });

  it('conserva tildes y eñes', () => {
    expect(toCsv(cols, [{ nombre: 'José Peña', documento: 'ñ' }])).toContain('José Peña,ñ');
  });

  it('neutraliza celdas que empiezan con = + - @ (inyección de fórmulas)', () => {
    for (const peligro of ['=CMD()', '+1+1', '-2+3', '@SUM(A1)']) {
      const csv = toCsv(cols, [{ nombre: peligro, documento: 'x' }]);
      expect(csv, peligro).toContain(`'${peligro}`);
      expect(csv.split('\r\n')[1].startsWith(peligro)).toBe(false);
    }
  });

  it('deja intactos los números, incluidos los negativos', () => {
    const csv = toCsv([{ clave: 'n', titulo: 'N' }], [{ n: -5 }, { n: 3.5 }]);
    expect(csv.slice(1).split('\r\n')).toEqual(['N', '-5', '3.5']);
  });

  it('valores nulos o ausentes quedan vacíos y los saltos de línea se entrecomillan', () => {
    const csv = toCsv(cols, [{ nombre: null }, { nombre: 'a\nb', documento: undefined }]);
    expect(csv.slice(1)).toBe('Nombre,Documento\r\n,\r\n"a\nb",');
  });
});
