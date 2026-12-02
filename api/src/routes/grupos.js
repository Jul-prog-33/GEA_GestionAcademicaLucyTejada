import { bloquearOcupacion,validarAgenda } from '../services/ocupacion.js';
import express from 'express';
import { z } from 'zod';
import { asynchronous } from '../middleware/asynchronous.js';
import { db } from '../db/index.js';
import { autenticar, autorizarRoles } from '../middleware/auth.js';
import { ROLES } from '../roles.js';
import { publicadorEventos } from '../observers/PublicadorEventos.js';
import { AppError } from '../errors.js';
import { auditarGestion, estadoActivo, offset, paginacion } from '../services/gestion.js';
import { idNumero, textoCorto, validar } from '../validators.js';
import { consultarAgendaGrupo } from '../services/agendaGrupo.js';
import { sincronizarSesionesAutomaticas } from '../services/sesionesAutomaticas.js';

const router = express.Router();
const admin = autorizarRoles(ROLES.ADMINISTRATIVO);
export const hora = z.string().regex(/^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/);
const franja = z.object({ dia: z.number().int().min(1).max(7), inicio: hora, fin: hora })
  .refine(d => d.inicio < d.fin);
const horarios = z.array(franja).min(1).max(28);
const grupo = z.object({
  programa_id: idNumero, periodo_id: idNumero, educador_id: idNumero, salon_id: idNumero, codigo: textoCorto,
  edad_minima: z.coerce.number().int().min(4).max(130), edad_maxima: z.coerce.number().int().min(4).max(130),
  cupos: z.coerce.number().int().min(1).max(1000), activo: estadoActivo.optional(), horarios
});
const seleccionar = `SELECT g.*, g.codigo AS nombre, g.cupos AS cupo, g.horario_texto AS horario,
  per.nombre AS periodo, (per.estado = 'active' AND (now() AT TIME ZONE 'America/Bogota')::date
    BETWEEN per.matricula_inicio AND per.matricula_fin) AS matricula_abierta,
  p.nombre AS programa_nombre, u.nombres || ' ' || u.apellidos AS educador_nombre,
  (SELECT count(*)::int FROM matriculas m WHERE m.grupo_id = g.id AND m.estado = 'activa') AS ocupados,
  (SELECT count(*)::int FROM matriculas m WHERE m.grupo_id = g.id AND m.estado = 'activa') AS cupos_ocupados,
  COALESCE((SELECT json_agg(json_build_object('dia', h.dia, 'inicio', to_char(h.inicio, 'HH24:MI'),
    'fin', to_char(h.fin, 'HH24:MI')) ORDER BY h.dia, h.inicio) FROM horarios_grupo h WHERE h.grupo_id = g.id), '[]') AS horarios
  FROM grupos g JOIN periodos per ON per.id = g.periodo_id JOIN programas p ON p.id = g.programa_id
  JOIN usuarios u ON u.id = g.educador_id`;

router.use(autenticar);
router.get('/', asynchronous(async (req, res) => {
  if (![ROLES.ADMINISTRATIVO, ROLES.EDUCADOR, ROLES.ESTUDIANTE, ROLES.ACUDIENTE].includes(req.user.rol)) {
    throw new AppError(403, 'No tiene acceso a los grupos');
  }
  const q = validar(paginacion.extend({ programaId: idNumero.optional(), periodoId: idNumero.optional(),
    estudianteId: idNumero.optional(),
    activo: z.enum(['0', '1']).optional() }), req.query);
  const admin = req.user.rol === ROLES.ADMINISTRATIVO;
  const educador = req.user.rol === ROLES.EDUCADOR;
  let nacimiento = null;
  if (q.estudianteId !== undefined) {
    if (req.user.rol !== ROLES.ACUDIENTE) throw new AppError(403, 'Solo el acudiente puede filtrar la oferta por su menor');
    const estudiante = await db.one(`SELECT e.fecha_nacimiento FROM estudiantes e
      JOIN acudientes a ON a.id = e.acudiente_id WHERE e.id = $1 AND a.usuario_id = $2
        AND a.activo = 1 AND e.fecha_nacimiento > current_date - interval '18 years'`, q.estudianteId, req.user.id);
    if (!estudiante) throw new AppError(403, 'El menor no está vinculado a su cuenta');
    nacimiento = estudiante.fecha_nacimiento;
  }
  res.json(await db.all(`${seleccionar} WHERE strpos(lower(g.codigo || ' ' || p.nombre), lower($1)) > 0
    AND ($2::integer IS NULL OR g.programa_id = $2) AND ($3::integer IS NULL OR g.periodo_id = $3)
    AND ($4::integer IS NULL OR g.educador_id = $4) AND ($5::integer IS NULL OR g.activo = $5)
    AND ($6::boolean OR (p.activo = 1 AND u.activo = 1 AND per.estado = 'active'))
    AND ($9::date IS NULL OR date_part('year', age(per.fecha_inicio, $9::date)) BETWEEN g.edad_minima AND g.edad_maxima)
    ORDER BY g.codigo LIMIT $7 OFFSET $8`,
    q.buscar, q.programaId, q.periodoId, educador ? req.user.id : null,
    admin || educador ? q.activo : 1, admin || educador, q.limite, offset(q), nacimiento));
}));

export async function exigirGrupo(req, grupoId, { administrar = true } = {}) {
  const row = await db.one('SELECT id, educador_id, periodo_id FROM grupos WHERE id = $1', grupoId);
  if (!row) throw new AppError(404, 'Grupo no encontrado');
  if ((administrar && req.user.rol === ROLES.ADMINISTRATIVO)
      || (req.user.rol === ROLES.EDUCADOR && req.user.id === row.educador_id)) return row;
  throw new AppError(403, 'El grupo no está asignado a su cuenta');
}

router.get('/:id', asynchronous(async (req, res) => {
  const id = validar(idNumero, req.params.id);
  await exigirGrupo(req, id);
  const datos = await db.one(seleccionar + ' WHERE g.id = $1', id);
  res.json(datos);
}));

router.get(['/:id/matriculas','/:id/estudiantes'], asynchronous(async (req, res) => {
  const id = validar(idNumero, req.params.id);
  await exigirGrupo(req, id);
  const q = validar(paginacion, req.query);
  res.json(await db.all(`SELECT m.id,m.id AS matricula_id,m.estudiante_id,m.estado,e.nombres,e.apellidos
    FROM matriculas m JOIN estudiantes e ON e.id = m.estudiante_id
    WHERE m.grupo_id = $1 AND strpos(lower(e.nombres || ' ' || e.apellidos), lower($2)) > 0
    ORDER BY e.apellidos,e.nombres,m.id LIMIT $3 OFFSET $4`, id, q.buscar,q.limite,offset(q)));
}));

router.get('/:grupoId/sesiones', asynchronous(async (req, res) => {
  const grupoId = validar(idNumero, req.params.grupoId);
  await exigirGrupo(req, grupoId);
  const q = validar(paginacion, req.query);
  res.json(await db.all(`SELECT s.*,
    ((s.fecha+s.hora_inicio) AT TIME ZONE 'America/Bogota')<=now() AS iniciada
    FROM sesiones s WHERE s.grupo_id=$1
    ORDER BY CASE WHEN s.fecha=(now() AT TIME ZONE 'America/Bogota')::date THEN 0
        WHEN s.fecha>(now() AT TIME ZONE 'America/Bogota')::date THEN 1 ELSE 2 END,
      CASE WHEN s.fecha >= (now() AT TIME ZONE 'America/Bogota')::date THEN s.fecha END ASC,
      CASE WHEN s.fecha < (now() AT TIME ZONE 'America/Bogota')::date THEN s.fecha END DESC,
      s.hora_inicio,s.id LIMIT $2 OFFSET $3`,
  grupoId,q.limite,offset(q)));
}));

router.get('/:grupoId/agenda', asynchronous(async (req, res) => {
  const grupoId = validar(idNumero, req.params.grupoId);
  await exigirGrupo(req, grupoId);
  res.json(await consultarAgendaGrupo(db, grupoId));
}));

async function guardar(req, id, datos) {
  return db.transaction(async () => {
    await bloquearOcupacion();
    const referencia = id ? await db.one('SELECT periodo_id FROM grupos WHERE id = $1', id) : null;
    if (id && !referencia) throw new AppError(404, 'Grupo no encontrado');
    await db.one('SELECT id FROM periodos WHERE id = $1 FOR SHARE', referencia?.periodo_id ?? datos.periodo_id);
    const previo = id ? await db.one(seleccionar + ' WHERE g.id = $1 FOR UPDATE OF g', id) : null;
    if (id && !previo) throw new AppError(404, 'Grupo no encontrado');
    const d = { activo: 1, ...previo, ...datos };
    // Take the occupancy snapshot only after acquiring the group row lock.
    const ocupados = id ? (await db.one("SELECT count(*)::int AS total FROM matriculas WHERE grupo_id=$1 AND estado='activa'",id)).total : 0;
    if (!d.activo && ocupados) throw new AppError(409,'Retire las matrículas activas antes de desactivar el grupo');
    if (d.edad_minima > d.edad_maxima || d.cupos < ocupados) {
      throw new AppError(409, 'Revise las edades y la capacidad disponible');
    }
    if (previo && (previo.periodo_id !== d.periodo_id || previo.programa_id !== d.programa_id)) {
      throw new AppError(409, 'El periodo y el programa de un grupo existente son fijos');
    }
    const oferta = await db.one(`SELECT s.nombre AS salon, per.estado,per.fecha_inicio,per.fecha_fin, s.activo = 1 AND p.activo = 1
        AND u.activo = 1 AND u.rol = 'educador' AS habilitada
      FROM salones s, programas p, periodos per, usuarios u
      WHERE s.id = $1 AND p.id = $2 AND per.id = $3 AND u.id = $4
      FOR SHARE OF s, p, per, u`, d.salon_id, d.programa_id, d.periodo_id, d.educador_id);
    if (!oferta || oferta.estado === 'closed' || (d.activo && !oferta.habilitada)) {
      throw new AppError(409, 'El salón, programa, periodo o educador no está disponible');
    }
    const orden = [...d.horarios].sort((a,b) => a.dia - b.dia || a.inicio.localeCompare(b.inicio));
    for (const [i, h] of orden.entries()) {
      const anterior = orden[i - 1];
      if (anterior?.dia === h.dia && anterior.fin > h.inicio) throw new AppError(409, 'Las franjas del grupo se superponen');
    }
    await validarAgenda({ ...d,id },oferta,orden);
    const dias = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
    const texto = orden.map(h => dias[h.dia - 1] + ' ' + h.inicio + '–' + h.fin).join(', ');
    const valores = [d.programa_id,d.periodo_id,d.educador_id,d.salon_id,d.codigo,oferta.salon,texto,
      d.edad_minima,d.edad_maxima,d.cupos,d.activo];
    const cambioAgenda=previo && (previo.salon_id!==d.salon_id || previo.horario_texto!==texto);
    const row = id
      ? await db.one(`UPDATE grupos SET programa_id=$1,periodo_id=$2,educador_id=$3,salon_id=$4,codigo=$5,
        salon=$6,horario_texto=$7,edad_minima=$8,edad_maxima=$9,cupos=$10,activo=$11,revision_agenda=revision_agenda+$13 WHERE id=$12 RETURNING id`, ...valores, id, Number(Boolean(cambioAgenda)))
      : await db.one(`INSERT INTO grupos (programa_id,periodo_id,educador_id,salon_id,codigo,salon,
        horario_texto,edad_minima,edad_maxima,cupos,activo) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`, ...valores);
    if (id) await db.run('DELETE FROM horarios_grupo WHERE grupo_id = $1', id);
    for (const h of orden) await db.run('INSERT INTO horarios_grupo (grupo_id,dia,inicio,fin) VALUES ($1,$2,$3,$4)', row.id,h.dia,h.inicio,h.fin);
    if (!id || cambioAgenda) await sincronizarSesionesAutomaticas(db, row.id);
    await auditarGestion(req, id ? 'GRUPO_ACTUALIZADO' : 'GRUPO_CREADO', 'grupo', row.id);
    const actualizado = await db.one(seleccionar + ' WHERE g.id = $1', row.id);
    if (cambioAgenda) {
      await publicadorEventos.emitir('CAMBIO_HORARIO', { grupo: actualizado, db });
    }
    return actualizado;
  });
}

router.post('/', admin, asynchronous(async (req, res) => res.status(201).json(await guardar(req, null, validar(grupo, req.body)))));
router.patch('/:id', admin, asynchronous(async (req, res) => res.json(await guardar(req, validar(idNumero, req.params.id), validar(grupo.partial(), req.body)))));
export default router;
