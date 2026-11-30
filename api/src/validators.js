import { AppError } from './errors.js';
import { z } from 'zod';

const esFechaReal = (y, m, d) => {
  const f = new Date(Date.UTC(y, m - 1, d));
  return f.getUTCFullYear() === y && f.getUTCMonth() === m - 1 && f.getUTCDate() === d;
};

/** Fecha real con formato YYYY-MM-DD. */
export const fechaIso = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha inválida (use AAAA-MM-DD)')
  .refine((s) => esFechaReal(+s.slice(0, 4), +s.slice(5, 7), +s.slice(8, 10)), 'Fecha inválida');

/** Fecha y hora local reales con formato YYYY-MM-DDTHH:mm. */
export const fechaHora = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, 'Fecha y hora inválidas (use AAAA-MM-DDTHH:mm)')
  .refine((s) => {
    const h = +s.slice(11, 13);
    const mi = +s.slice(14, 16);
    return h < 24 && mi < 60 && esFechaReal(+s.slice(0, 4), +s.slice(5, 7), +s.slice(8, 10));
  }, 'Fecha u hora inexistente');

/** Identificador numérico positivo (para parámetros y filtros). */
export const idNumero = z.preprocess(value => typeof value === "string" && /^[0-9]+$/.test(value) ? Number(value) : value, z.number().int().positive().max(2147483647));

const dos = (n) => String(n).padStart(2, '0');

/** Hora local actual como YYYY-MM-DDTHH:mm. */
export function ahoraLocal(fecha = new Date()) {
  return `${fecha.getFullYear()}-${dos(fecha.getMonth() + 1)}-${dos(fecha.getDate())}T${dos(fecha.getHours())}:${dos(fecha.getMinutes())}`;
}

export function validar(schema, value) {
  const result = schema.safeParse(value);
  if (!result.success) {
    throw new AppError(400, 'Revise los campos enviados', 'INVALID_INPUT');
  }
  return result.data;
}

export const correoValido = z.string().trim().toLowerCase().max(254).email();
export const textoCorto = z.string().trim().min(1).max(120);
export const claveValida = z.string().min(8).refine(value => Buffer.byteLength(value) <= 72)
  .regex(/[A-Z]/).regex(/[0-9]/).regex(/[^A-Za-z0-9]/);
export const documento = z.object({
  tipo_doc: z.string().trim().min(1).max(12).transform(value => value.toUpperCase()),
  numero_doc: z.string().trim().min(1).max(32)
});
export const domicilio = z.object({
  telefono: z.string().trim().min(1).max(30),
  direccion: textoCorto,
  barrio_zona: textoCorto,
  ciudad_origen: textoCorto
});

export function hoyBogota() {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Bogota' }).format();
}
