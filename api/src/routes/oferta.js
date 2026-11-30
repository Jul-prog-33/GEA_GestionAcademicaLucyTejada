import { publicadorEventos } from '../observers/PublicadorEventos.js';
import { bloquearOcupacion } from '../services/ocupacion.js';
import express from 'express';
import { z } from 'zod';
import { asynchronous } from '../middleware/asynchronous.js';
import { db } from '../db/index.js';
import { autenticar, autorizarRoles } from '../middleware/auth.js';
import { ROLES } from '../roles.js';
import { auditarGestion, estadoActivo, offset, paginacion } from '../services/gestion.js';
import { idNumero, textoCorto, validar } from '../validators.js';
import { AppError } from '../errors.js';

const router = express.Router();
const admin = autorizarRoles(ROLES.ADMINISTRATIVO);
const programa = z.object({
  nombre: textoCorto, codigo: textoCorto.optional(), descripcion: z.string().trim().max(1000).optional(), activo: estadoActivo.optional()
});
const salon = z.object({ nombre: textoCorto, activo: estadoActivo.optional() });

for (const [tabla, schema] of [['programas', programa], ['salones', salon]]) {
  router.get('/' + tabla, autenticar, asynchronous(async (req, res) => {
    const q = validar(paginacion.extend({ activo: z.enum(['0', '1']).optional() }), req.query);
    const activo = req.user.rol === ROLES.ADMINISTRATIVO ? q.activo : '1';
    const lista = await db.all(`SELECT * FROM ${tabla} WHERE strpos(lower(nombre), lower($1)) > 0
      AND ($2::integer IS NULL OR activo = $2) ORDER BY nombre, id LIMIT $3 OFFSET $4`,
      q.buscar, activo ?? null, q.limite, offset(q));
    res.json(lista);
  }));
  router.post('/' + tabla, autenticar, admin, asynchronous(async (req, res) => {
    const d = validar(schema, req.body);
    const row = await db.transaction(async () => {
      const creado = tabla === 'programas'
        ? await db.one('INSERT INTO programas (nombre,codigo,descripcion,activo) VALUES ($1,$2,$3,$4) RETURNING *',
          d.nombre, d.codigo ?? d.nombre, d.descripcion ?? '', d.activo ?? 1)
        : await db.one('INSERT INTO salones (nombre,activo) VALUES ($1,$2) RETURNING *', d.nombre, d.activo ?? 1);
      await auditarGestion(req, 'OFERTA_CREADA', tabla, creado.id);
      return creado;
    });
    res.status(201).json(row);
  }));
  router.patch('/' + tabla + '/:id', autenticar, admin, asynchronous(async (req, res) => {
    const id = validar(idNumero, req.params.id);
    const d = validar(schema.partial(), req.body);
    const row = await db.transaction(async () => {
      await bloquearOcupacion();
      if (tabla === 'salones' && d.nombre) await db.all('SELECT id FROM grupos WHERE salon_id=$1 ORDER BY id FOR UPDATE',id);
      const columna = tabla === 'programas' ? 'programa_id' : 'salon_id';
      if (d.activo === 0 && await db.one(`SELECT 1 FROM grupos g JOIN periodos p ON p.id=g.periodo_id
          WHERE g.${columna}=$1 AND g.activo=1 AND p.estado<>'closed' LIMIT 1`,id)) {
        throw new AppError(409,'Desactive o reasigne los grupos antes de desactivar este recurso');
      }
      const cambios = Object.keys(d);
      if (!cambios.length) throw new AppError(400, 'Envíe al menos un campo');
      const set = cambios.map((campo, i) => campo + ' = $' + (i + 2)).join(', ');
      const actualizado = await db.one(`UPDATE ${tabla} SET ${set} WHERE id = $1 RETURNING *`, id, ...cambios.map(c => d[c]));
      if (!actualizado) throw new AppError(404, 'Registro no encontrado');
      if (tabla === 'salones' && d.nombre) {
        const grupos=await db.all(`UPDATE grupos SET salon=$1,revision_agenda=revision_agenda+1
          WHERE salon_id=$2 AND salon IS DISTINCT FROM $1 RETURNING *`,actualizado.nombre,id);
        for (const grupo of grupos) {
          if (grupo.activo && await db.one("SELECT 1 FROM periodos WHERE id=$1 AND estado<>'closed'",grupo.periodo_id)) {
            await publicadorEventos.emitir('CAMBIO_HORARIO',{ grupo,db });
          }
        }
      }
      await auditarGestion(req, 'OFERTA_ACTUALIZADA', tabla, id);
      return actualizado;
    });
    res.json(row);
  }));
}

export default router;
