import { z } from 'zod';
import { db } from '../db/index.js';
import { AppError } from '../errors.js';
import { documento, fechaIso, textoCorto } from '../validators.js';
import { auditarGestion } from './gestion.js';
import { huella } from './credenciales.js';

const cantidad = z.string().regex(/^\d{1,5}$/).transform(Number);
const filaSchema = documento.extend({
  grupo_codigo: textoCorto, estado: z.enum(['finalizada','retirada','perdida_cupo']),
  nombres: textoCorto.optional(), apellidos: textoCorto.optional(),
  fecha_nacimiento: fechaIso.optional(),
  genero: z.enum(['Femenino','Masculino','No binario','Prefiere no decir']).optional(),
  barrio_zona: textoCorto.optional(), ciudad_origen: textoCorto.optional(),
  nivel: z.enum(['Bajo','Intermedio','Alto']).optional(), presentes: cantidad.optional(), ausentes: cantidad.optional()
}).refine(row => (row.presentes === undefined) === (row.ausentes === undefined), {
  path: ['presentes'], message: 'Proporcione ambos totales de asistencia o deje ambos en blanco'
});

export const resumenLotes = `SELECT l.id AS lote_id,l.periodo_origen,l.procedencia,
  count(s.id)::int AS total,count(s.id) FILTER (WHERE s.estado = 'valido')::int AS validos,
  count(s.id) FILTER (WHERE s.estado = 'error')::int AS errores,
  count(s.id) FILTER (WHERE s.estado = 'conciliado')::int AS conciliados
  FROM migracion_lotes l LEFT JOIN migracion_staging s ON s.lote_id = l.id`;

async function resumen(id) {
  const row = await db.one(resumenLotes + ' WHERE l.id = $1 GROUP BY l.id', id);
  if (!row) throw new AppError(404, 'Lote no encontrado');
  return { ...row, loteId: id, conErrores: row.errores };
}

async function validarFilas(id, periodo, paraConciliar = false) {
  const rows = await db.all('SELECT * FROM migracion_staging WHERE lote_id = $1 ORDER BY fila_numero FOR UPDATE', id);
  const referencias = new Map();
  const candidatas = [];
  for (const row of rows) {
    if (row.estado === 'conciliado') continue;
    const campos = Object.fromEntries(Object.entries(JSON.parse(row.datos_crudos_json)).filter(([, valor]) => valor !== ''));
    const parsed = filaSchema.safeParse(campos);
    const errores = [];
    let grupo, estudiante, identidadId;
    if (parsed.success) {
      const d = parsed.data;
      const {numero} = await db.one('SELECT normalizar_documento($1) AS numero', d.numero_doc);
      const clave = JSON.stringify([d.tipo_doc,numero,d.grupo_codigo]);
      if (!numero) errores.push('Número de documento inválido');
      const identidades = await db.all(`SELECT id FROM historico_identidades WHERE upper(trim(tipo_doc))=$1
        AND normalizar_documento(numero_doc)=$2 ORDER BY id LIMIT 2`,d.tipo_doc,numero);
      if (identidades.length > 1) errores.push('Existen múltiples identidades históricas con el documento');
      identidadId = identidades[0]?.id;
      if (referencias.has(clave)) errores.push('Identidad y grupo duplicados en la fila ' + referencias.get(clave));
      else referencias.set(clave, row.fila_numero);
      grupo = await db.one(`SELECT g.id FROM grupos g JOIN periodos p ON p.id = g.periodo_id
        WHERE g.codigo = $1 AND p.id = $2 AND p.estado = 'closed'`, d.grupo_codigo, periodo.id);
      if (!grupo) errores.push('El grupo no pertenece al periodo cerrado de origen');
      if (grupo && await db.one(`SELECT h.id FROM historico_academico h JOIN historico_identidades i ON i.id = h.identidad_id
        WHERE h.grupo_id = $1 AND i.tipo_doc = $2 AND i.numero_doc = $3`, grupo.id, d.tipo_doc, d.numero_doc)) {
        errores.push('El registro histórico ya existe');
      }
      const existentes = await db.all(`SELECT id,fecha_nacimiento FROM estudiantes WHERE upper(trim(tipo_doc))=$1
        AND normalizar_documento(numero_doc)=$2 ORDER BY id LIMIT 2`,d.tipo_doc,numero);
      if (existentes.length>1) errores.push('El documento coincide con más de un estudiante');
      const [existente] = existentes;
      if (existente && d.fecha_nacimiento && d.fecha_nacimiento !== existente.fecha_nacimiento) {
        errores.push('La fecha de nacimiento no coincide con la identidad registrada');
      }
      if (d.fecha_nacimiento && d.fecha_nacimiento > periodo.fecha_fin) errores.push('La fecha de nacimiento es posterior al periodo');
      if (existente && d.fecha_nacimiento === existente.fecha_nacimiento) {
        estudiante = existente.id;
        if (grupo && await db.one('SELECT id FROM matriculas WHERE estudiante_id = $1 AND grupo_id = $2 LIMIT 1', estudiante, grupo.id)) {
          errores.push('Ya existe una matrícula para el estudiante en este grupo');
        }
      }
    } else errores.push(...parsed.error.issues.map(issue => 'Campo inválido: ' + issue.path.join('.')));
    await db.run('UPDATE migracion_staging SET estado = $1, errores_json = $2 WHERE id = $3',
      errores.length ? 'error' : 'valido', errores.length ? JSON.stringify(errores) : null, row.id);
    if (!errores.length && paraConciliar) candidatas.push({ row, d: parsed.data, grupo, estudiante, identidadId });
  }
  return candidatas;
}

async function contexto(id) {
  const lote = await db.one('SELECT * FROM migracion_lotes WHERE id = $1 FOR UPDATE', id);
  if (!lote) throw new AppError(404, 'Lote no encontrado');
  const periodo = await db.one("SELECT id,fecha_fin FROM periodos WHERE nombre = $1 AND estado = 'closed' FOR SHARE", lote.periodo_origen);
  if (!periodo) throw new AppError(409, 'El periodo de origen debe estar cerrado');
  return periodo;
}

export function cargarLoteStaging(req, { loteId, periodoOrigen, procedencia }, registros) {
  return db.transaction(async () => {
    const digest = huella(JSON.stringify(registros));
    const nuevo = await db.one(`INSERT INTO migracion_lotes (id,periodo_origen,procedencia,huella,usuario_id)
      VALUES ($1,$2,$3,$4,$5) ON CONFLICT (id) DO NOTHING RETURNING id`, loteId, periodoOrigen, procedencia, digest, req.user.id);
    const periodo = await contexto(loteId);
    if (!nuevo) {
      if (!await db.one('SELECT id FROM migracion_lotes WHERE id = $1 AND periodo_origen = $2 AND procedencia = $3 AND huella = $4',
        loteId, periodoOrigen, procedencia, digest)) throw new AppError(409, 'El identificador de lote pertenece a otro archivo');
      return resumen(loteId);
    }
    for (const [idx, fila] of registros.entries()) {
      await db.run(`INSERT INTO migracion_staging (lote_id,fila_numero,periodo_origen,procedencia,datos_crudos_json)
        VALUES ($1,$2,$3,$4,$5)`, loteId, idx + 1, periodoOrigen, procedencia, JSON.stringify(fila));
    }
    await validarFilas(loteId, periodo);
    const stats = await resumen(loteId);
    await auditarGestion(req,'LOTE_CARGADO','migracion',loteId,{ total: stats.total, errores: stats.errores });
    return stats;
  });
}

export function corregirLote(req, id, correcciones) {
  return db.transaction(async () => {
    const periodo = await contexto(id);
    for (const { numero, datos } of correcciones) {
      const result = await db.run(`UPDATE migracion_staging SET datos_crudos_json = $1 WHERE lote_id = $2
        AND fila_numero = $3 AND estado <> 'conciliado'`, JSON.stringify(datos), id, numero);
      if (!result.rowCount) throw new AppError(409, 'La fila no existe o ya está conciliada');
    }
    await validarFilas(id, periodo);
    const stats = await resumen(id);
    await auditarGestion(req, 'LOTE_REVALIDADO', 'migracion', id, { filas: correcciones.map(f => f.numero), errores: stats.errores });
    return stats;
  });
}

export function conciliarLoteStaging(req, id) {
  return db.transaction(async () => {
    await db.run('SELECT pg_advisory_xact_lock(731042)');
    const periodo = await contexto(id);
    const candidatas = await validarFilas(id, periodo, true);
    for (const { row, d, grupo, estudiante, identidadId } of candidatas) {
      const idIdentidad = identidadId ?? (await db.one(`INSERT INTO historico_identidades (tipo_doc,numero_doc) VALUES ($1,$2)
        ON CONFLICT (tipo_doc,numero_doc) DO UPDATE SET numero_doc = excluded.numero_doc RETURNING id`, d.tipo_doc, d.numero_doc)).id;
      await db.run(`INSERT INTO historico_academico (lote_id,staging_id,identidad_id,grupo_id,periodo_id,estudiante_id,
        nombres,apellidos,fecha_nacimiento,genero,barrio_zona,ciudad_origen,estado,nivel,presentes,ausentes)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)`, id,row.id,idIdentidad,grupo.id,periodo.id,
        estudiante,d.nombres,d.apellidos,d.fecha_nacimiento,d.genero,d.barrio_zona,d.ciudad_origen,d.estado,d.nivel,d.presentes,d.ausentes);
      await db.run("UPDATE migracion_staging SET estado = 'conciliado' WHERE id = $1", row.id);
    }
    const stats = await resumen(id);
    await auditarGestion(req, 'LOTE_CONCILIADO', 'migracion', id, { incorporados: candidatas.length, errores: stats.errores });
    return { ...stats, incorporados: candidatas.length };
  });
}
