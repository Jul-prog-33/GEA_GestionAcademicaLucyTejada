import { vigenciaEnSesion } from '../services/lecturaAcademica.js';
import { exigirGrupo } from './grupos.js';
import express from 'express';
import { z } from 'zod';
import { asynchronous } from '../middleware/asynchronous.js';
import { db } from '../db/index.js';
import { autenticar, autorizarRoles } from '../middleware/auth.js';
import { ROLES } from '../roles.js';
import { AppError } from '../errors.js';
import { matriculaService } from '../services/matriculas.js';
import { sesionEditable } from '../services/seguimiento.js';
import { auditarGestion } from '../services/gestion.js';
import { idNumero, validar } from '../validators.js';

const router = express.Router();
const body = z.object({ registros: z.array(z.object({ estudianteId: idNumero, estado: z.enum(['Presente', 'Ausente']) }))
  .min(1).max(1000).refine(list => new Set(list.map(item => item.estudianteId)).size === list.length) });

async function listaAsistencia(id,usuario=null) {
 const filas=await db.all(`SELECT DISTINCT ON (e.id) e.id AS estudiante_id,e.nombres,e.apellidos,
  COALESCE(a.matricula_id,m.id) AS matricula_id,a.id AS asistencia_id,a.estado
  FROM sesiones s JOIN matriculas m ON m.grupo_id=s.grupo_id JOIN estudiantes e ON e.id=m.estudiante_id
  LEFT JOIN asistencias a ON a.sesion_id=s.id AND a.estudiante_id=e.id
  LEFT JOIN acudientes ac ON ac.id=e.acudiente_id AND ac.activo=1
  WHERE s.id=$1 AND s.estado <> 'cancelada' AND (a.id IS NOT NULL OR (${vigenciaEnSesion}))
  AND ($2::text IS NULL OR ($2='estudiante' AND e.usuario_id=$3)
    OR ($2='acudiente' AND ac.usuario_id=$3 AND e.fecha_nacimiento>current_date-interval '18 years'))
  ORDER BY e.id,m.creado_en DESC,m.id DESC`,id,usuario?.rol,usuario?.id);
 const presentes=filas.filter(f => f.estado==='Presente').length;
 const ausentes=filas.filter(f => f.estado==='Ausente').length;
 const registrados=presentes+ausentes;
 return { estudiantes:filas,elegibles:filas.length,registrados,presentes,ausentes,
   sinRegistrar:filas.length-registrados,porcentajeAsistencia:registrados ? 100*presentes/registrados : null };
}
router.get('/sesion/:sesionId',autenticar,autorizarRoles(ROLES.ADMINISTRATIVO,ROLES.EDUCADOR,ROLES.ESTUDIANTE,ROLES.ACUDIENTE),asynchronous(async (req,res) => {
 const id=validar(idNumero,req.params.sesionId);
 const sesion=await db.one('SELECT id,grupo_id,fecha,hora_inicio,hora_fin,estado FROM sesiones WHERE id=$1',id);
 if (!sesion) throw new AppError(404,'Sesión no encontrada');
 const personal=[ROLES.ESTUDIANTE,ROLES.ACUDIENTE].includes(req.user.rol);
 if (!personal) await exigirGrupo(req,sesion.grupo_id);
 const lista=await listaAsistencia(id,personal ? req.user : null);
 if (personal && !lista.elegibles) throw new AppError(403,'No tiene acceso a la asistencia de la sesión');
 res.json({ sesion,...lista });
}));

router.post('/sesion/:sesionId', autenticar, autorizarRoles(ROLES.EDUCADOR), asynchronous(async (req, res) => {
  const sesionId = validar(idNumero, req.params.sesionId);
  const { registros } = validar(body, req.body);
  const perdidasCupo = await db.transaction(async () => {
    const { grupo, sesion } = await sesionEditable(req, sesionId);
    if (sesion.estado === 'cancelada' || !sesion.iniciada) throw new AppError(409, 'La sesión está cancelada o todavía no ha comenzado');
    await db.run("UPDATE sesiones SET estado = 'realizada' WHERE id = $1", sesionId);
    const perdidas = [];
    for (const { estudianteId, estado } of registros) {
      const previa = await db.one('SELECT estado, matricula_id FROM asistencias WHERE sesion_id = $1 AND estudiante_id = $2', sesionId, estudianteId);
      const mat = previa ? null : await db.one(`SELECT m.id FROM matriculas m JOIN sesiones s ON s.id = $3
        WHERE m.estudiante_id = $1 AND m.grupo_id = $2 AND (${vigenciaEnSesion})
        ORDER BY m.creado_en DESC,m.id DESC LIMIT 1 FOR UPDATE OF m`, estudianteId, grupo.id, sesionId);
      if (!previa && !mat) throw new AppError(409, 'El estudiante no tenía matrícula elegible para esta sesión');
      if (previa?.estado === estado) continue;
      const matriculaRegistroId = previa?.matricula_id ?? mat?.id ?? null;
      const row = await db.one(`INSERT INTO asistencias (sesion_id, estudiante_id, estado, registrado_por, matricula_id)
        VALUES ($1,$2,$3,$4,$5) ON CONFLICT (sesion_id, estudiante_id)
        DO UPDATE SET estado = excluded.estado, registrado_por = excluded.registrado_por, actualizado_en = now()
        RETURNING id`, sesionId, estudianteId, estado, req.user.id, matriculaRegistroId);
      await auditarGestion(req, previa ? 'ASISTENCIA_CORREGIDA' : 'ASISTENCIA_REGISTRADA', 'asistencia', row.id,
        { anterior: previa?.estado ?? null, estado });
      if (estado === 'Ausente' && matriculaRegistroId) {
        const perdida = await matriculaService.evaluarPerdidaCupoPorAusencias({
          estudianteId, grupoId: grupo.id, actor: req.user, matriculaRegistroId
        });
        if (perdida) perdidas.push(perdida);
      }
    }
    return perdidas;
  });
  res.json({ ok: true, sesionId, registrosProcesados: registros.length, perdidasCupo,...await listaAsistencia(sesionId) });
}));

export default router;
