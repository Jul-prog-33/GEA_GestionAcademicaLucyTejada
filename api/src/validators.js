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

const nombresCampos = {
  nombres: 'Nombres',
  apellidos: 'Apellidos',
  tipo_doc: 'Tipo de documento',
  numero_doc: 'N\u00famero de documento',
  fecha_nacimiento: 'Fecha de nacimiento',
  genero: 'G\u00e9nero',
  telefono: 'Tel\u00e9fono',
  direccion: 'Direcci\u00f3n',
  barrio_zona: 'Barrio o zona',
  ciudad_origen: 'Ciudad de origen',
  correo: 'Correo electr\u00f3nico',
  clave: 'Contrase\u00f1a',
  motivoRetiro: 'Motivo de retiro'
};

export function validar(schema, value) {
  const result = schema.safeParse(value);
  if (!result.success) {
    const detalles = result.error.issues.map(issue => {
      const campo = issue.path[0];
      const etiqueta = nombresCampos[campo] || campo;
      return etiqueta ? `${etiqueta}: ${issue.message}` : issue.message;
    });
    const mensaje = detalles.length ? `Revise los campos enviados. ${detalles.join(' \u00b7 ')}` : 'Revise los campos enviados';
    throw new AppError(400, mensaje, 'INVALID_INPUT');
  }
  const data = result.data;
  if (data && typeof data === 'object' && typeof data.tipo_doc === 'string' && typeof data.numero_doc === 'string') {
    if (data.tipo_doc === 'PAS') {
      if (!/^[A-Za-z0-9]{5,20}$/.test(data.numero_doc)) {
        throw new AppError(
          400,
          'Revise los campos enviados. N\u00famero de documento: El pasaporte debe contener entre 5 y 20 caracteres alfanum\u00e9ricos sin espacios',
          'INVALID_INPUT'
        );
      }
    } else if (!/^\d{6,15}$/.test(data.numero_doc)) {
      throw new AppError(
        400,
        'Revise los campos enviados. N\u00famero de documento: Debe contener solo n\u00fameros (entre 6 y 15 d\u00edgitos), sin letras ni espacios',
        'INVALID_INPUT'
      );
    }
  }
  return data;
}

export const correoValido = z.string().trim().toLowerCase().max(254).email();
export const textoCorto = z.string().trim().min(1).max(120);
export const claveValida = z.string().min(8).refine(value => Buffer.byteLength(value) <= 72)
  .regex(/[A-Z]/).regex(/[0-9]/).regex(/[^A-Za-z0-9]/);
export const documento = z.object({
  tipo_doc: z.string().trim().min(1, 'Seleccione un tipo de documento').max(12).transform(value => value.toUpperCase()),
  numero_doc: z.string().trim().min(5, 'Debe tener al menos 5 caracteres').max(20, 'M\u00e1ximo 20 caracteres')
});
    }
  } else if (!/^\d{6,15}$/.test(val.numero_doc)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['numero_doc'],
      message: 'Debe contener solo n\u00fameros (entre 6 y 15 d\u00edgitos), sin letras ni espacios'
    });
  }
});
export const domicilio = z.object({
  telefono: z.string().trim().regex(/^\d{7,15}$/, 'Debe contener solo n\u00fameros (entre 7 y 15 d\u00edgitos)'),
  direccion: textoCorto,
  barrio_zona: textoCorto,
  ciudad_origen: textoCorto
});

export function hoyBogota() {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Bogota' }).format();
}
