import express from 'express';
import { z } from 'zod';
import { asynchronous } from '../middleware/asynchronous.js';
import { db } from '../db/index.js';
import { autenticar, autorizarRoles } from '../middleware/auth.js';
import { ROLES } from '../roles.js';
import { AppError } from '../errors.js';
import { auditarGestion, estadoActivo, offset, paginacion } from '../services/gestion.js';
import { correoValido, documento, domicilio, fechaIso, hoyBogota, idNumero, textoCorto, validar } from '../validators.js';
import { calcularEdad } from '../services/ValidadorMatricula.js';
import { hashPassword, generarClaveTemporal } from '../services/passwords.js';
import { notificarCredencial,revocarCredenciales } from '../services/credenciales.js';

const router = express.Router();
const admin = autorizarRoles(ROLES.ADMINISTRATIVO);
const identidad = z.object({ nombres: textoCorto, apellidos: textoCorto, correo: correoValido });
const contacto = documento.safeExtend(domicilio.shape);
const genero = z.enum(['Femenino', 'Masculino', 'No binario', 'Prefiere no decir']);
export const estudiante = contacto.extend({
  nombres: textoCorto, apellidos: textoCorto, fecha_nacimiento: fechaIso, genero,
  acudiente_id: idNumero.optional(), correo: correoValido.optional()
});
const educator = identidad.extend({ especialidad: textoCorto, telefono: z.string().trim().max(30).optional() });

async function cuentaAsistida(d, rol) {
  const clave = generarClaveTemporal();
  const user = await db.one(`INSERT INTO usuarios (correo,password_hash,rol,nombres,apellidos,activo,debe_cambiar_clave)
    VALUES ($1,$2,$3,$4,$5,0,1) RETURNING id, correo, debe_cambiar_clave`, d.correo, await hashPassword(clave), rol, d.nombres, d.apellidos);
  await notificarCredencial(user, 'activacion', 1440);

  return user.id;
}

const listas = {
  estudiantes: { select: 'e.*', from: 'estudiantes e', criteria: "e.nombres || ' ' || e.apellidos || ' ' || e.numero_doc", order: 'e.id' },
  acudientes: { select: 'e.*, u.nombres, u.apellidos, u.correo', from: 'acudientes e JOIN usuarios u ON u.id = e.usuario_id',
    criteria: "u.nombres || ' ' || u.apellidos || ' ' || e.numero_doc", order: 'e.id' },
  educadores: { select: "e.id, e.correo, e.nombres || ' ' || e.apellidos AS nombre, e.nombres, e.apellidos, e.activo, d.especialidad, d.telefono",
    from: "usuarios e LEFT JOIN educadores d ON d.usuario_id = e.id", criteria: "e.nombres || ' ' || e.apellidos",
    order: 'e.id', condicion: "AND e.rol = 'educador'" }
};

for (const [ruta, t] of Object.entries(listas)) {
  router.get('/' + ruta, autenticar, admin, asynchronous(async (req, res) => {
    const q = validar(paginacion.extend({ activo: z.enum(['0', '1']).optional() }), req.query);
    const contexto = ruta === 'estudiantes' ? `, actual.programa_actual, actual.grupo_actual` : '';
    const matriculaActual = ruta === 'estudiantes' ? `
      LEFT JOIN LATERAL (
        SELECT p.nombre AS programa_actual, g.codigo AS grupo_actual
        FROM matriculas m JOIN grupos g ON g.id = m.grupo_id
        JOIN programas p ON p.id = g.programa_id JOIN periodos per ON per.id = m.periodo_id
        WHERE m.estudiante_id = e.id AND m.estado = 'activa' AND per.estado = 'active'
        ORDER BY per.fecha_inicio DESC, m.id DESC LIMIT 1
      ) actual ON true` : '';
    const rows = await db.all(`SELECT ${t.select}${contexto} FROM ${t.from} ${matriculaActual} WHERE strpos(lower(${t.criteria}),lower($1)) > 0
      AND ($2::integer IS NULL OR e.activo = $2) ${t.condicion ?? ''}
      ORDER BY ${t.order} DESC LIMIT $3 OFFSET $4`, q.buscar, q.activo, q.limite, offset(q));
    res.json(rows);
  }));
  router.get('/' + ruta + '/:id', autenticar, admin, asynchronous(async (req, res) => {
    const row = await db.one(`SELECT ${t.select} FROM ${t.from} WHERE e.id = $1 ${t.condicion ?? ''}`, validar(idNumero, req.params.id));
    if (!row) throw new AppError(404, 'Registro no encontrado');
    res.json(row);
  }));
}

router.post('/educadores', autenticar, admin, asynchronous(async (req, res) => {
  const d = validar(educator, req.body);
  const id = await db.transaction(async () => {
    const id = await cuentaAsistida(d, 'educador');
    await db.run('INSERT INTO educadores (usuario_id,especialidad,telefono) VALUES ($1,$2,$3)', id, d.especialidad, d.telefono);
    await auditarGestion(req, 'EDUCADOR_CREADO', 'educador', id);
    return id;
  });
  res.status(201).json({ id, ...d });
}));

router.patch('/educadores/:id', autenticar, admin, asynchronous(async (req, res) => {
  const id = validar(idNumero, req.params.id);
  const d = validar(educator.pick({ especialidad: true, telefono: true }).partial(), req.body);
  await db.transaction(async () => {
    const existe = await db.one("SELECT id FROM usuarios WHERE id = $1 AND rol = 'educador' FOR UPDATE", id);
    if (!existe) throw new AppError(404, 'Educador no encontrado');
    await db.run(`INSERT INTO educadores (usuario_id,especialidad,telefono) VALUES ($1,COALESCE($2,''),$3)
      ON CONFLICT (usuario_id) DO UPDATE SET especialidad = COALESCE($2,educadores.especialidad), telefono = COALESCE($3,educadores.telefono)`,
      id, d.especialidad, d.telefono);
    await auditarGestion(req, 'EDUCADOR_ACTUALIZADO', 'educador', id);
  });
  res.json({ id, ...d });
}));

router.post('/acudientes', autenticar, admin, asynchronous(async (req, res) => {
  const d = validar(contacto.safeExtend(identidad.shape).safeExtend({ fecha_nacimiento: fechaIso }), req.body);
  if (calcularEdad(d.fecha_nacimiento) < 18) throw new AppError(400, 'El acudiente debe ser mayor de edad');
  const registro = await db.transaction(async () => {
    const usuarioId = await cuentaAsistida(d, 'acudiente');
    const row = await db.one(`INSERT INTO acudientes (usuario_id,tipo_doc,numero_doc,telefono,direccion,barrio_zona,ciudad_origen,activo)
      VALUES ($1,$2,$3,$4,$5,$6,$7,0) RETURNING *`, usuarioId,d.tipo_doc,d.numero_doc,d.telefono,d.direccion,d.barrio_zona,d.ciudad_origen);
    await auditarGestion(req, 'ACUDIENTE_CREADO', 'acudiente', row.id);
    return row;
  });
  res.status(201).json(registro);
}));

async function exigirAcudiente(id) {
  if (!await db.one(`SELECT a.id FROM acudientes a JOIN usuarios u ON u.id = a.usuario_id
    WHERE a.id = $1 AND a.activo = 1 AND u.activo = 1 AND u.verificado_en IS NOT NULL FOR SHARE OF a,u`, id)) {
    throw new AppError(409, 'Seleccione un acudiente responsable activo');
  }
}

router.post('/estudiantes', autenticar, admin, asynchronous(async (req, res) => {
  const d = validar(estudiante, req.body);
  const edad = calcularEdad(d.fecha_nacimiento, hoyBogota());
  if (edad < 4 || (edad < 18 && (!d.acudiente_id || d.correo)) || (edad >= 18 && (!d.correo || d.acudiente_id))) {
    throw new AppError(400, 'Revise la edad, el correo del adulto o el acudiente responsable del menor');
  }
  const row = await db.transaction(async () => {
    if (d.acudiente_id) await exigirAcudiente(d.acudiente_id);
    const usuarioId = edad >= 18 ? await cuentaAsistida(d, 'estudiante') : null;
    const creado = await db.one(`INSERT INTO estudiantes (usuario_id,acudiente_id,nombres,apellidos,tipo_doc,numero_doc,
      fecha_nacimiento,genero,telefono,direccion,barrio_zona,ciudad_origen,activo)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING *`,
      usuarioId,d.acudiente_id,d.nombres,d.apellidos,d.tipo_doc,d.numero_doc,d.fecha_nacimiento,d.genero,
      d.telefono,d.direccion,d.barrio_zona,d.ciudad_origen,usuarioId ? 0 : 1);
    await auditarGestion(req, 'ESTUDIANTE_CREADO', 'estudiante', creado.id);
    return creado;
  });
  res.status(201).json({ estudiante: row });
}));

for (const [tabla, schema] of [
  ['estudiantes', estudiante.omit({ correo: true, fecha_nacimiento: true })],
  ['acudientes', contacto]
]) {
  router.patch('/' + tabla + '/:id', autenticar, admin, asynchronous(async (req, res) => {
    const id = validar(idNumero, req.params.id);
    const d = validar(schema.extend({ activo: estadoActivo }).partial(), req.body);
    const actualizado = await db.transaction(async () => {
      const previo = await db.one(`SELECT * FROM ${tabla} WHERE id = $1 FOR UPDATE`, id);
      if (!previo) throw new AppError(404, 'Registro no encontrado');
      if (tabla === 'estudiantes' && d.activo === 0 && await db.one("SELECT 1 FROM matriculas WHERE estudiante_id=$1 AND estado='activa' LIMIT 1",id)) {
        throw new AppError(409,'Retire las matrículas activas antes de desactivar al estudiante');
      }
      if (d.activo === 1 && previo.usuario_id && !await db.one('SELECT 1 FROM usuarios WHERE id=$1 AND verificado_en IS NOT NULL',previo.usuario_id)) {
        throw new AppError(409,'La cuenta requiere verificar el correo antes de activarse');
      }
      if (d.acudiente_id) {
        if (calcularEdad(previo.fecha_nacimiento) >= 18) throw new AppError(409, 'El estudiante ya es mayor de edad');
        await exigirAcudiente(d.acudiente_id);
      }
      if (tabla === 'acudientes' && d.activo === 0 && await db.one(`SELECT id FROM estudiantes
        WHERE acudiente_id = $1 AND activo = 1 AND fecha_nacimiento > current_date - interval '18 years' LIMIT 1`, id)) {
        throw new AppError(409, 'Vincule otro acudiente a los menores a cargo antes de desactivar');
      }
      const campos = Object.keys(d);
      if (!campos.length) throw new AppError(400, 'Envíe al menos un campo');
      const set = campos.map((campo, i) => campo + ' = $' + (i + 2)).join(', ');
      const row = await db.one(`UPDATE ${tabla} SET ${set} WHERE id = $1 RETURNING *`, id, ...campos.map(c => d[c]));
      if (row.usuario_id && (d.activo !== undefined || d.nombres || d.apellidos)) {
        await db.run(`UPDATE usuarios SET activo=coalesce($2,activo),nombres=coalesce($3,nombres),apellidos=coalesce($4,apellidos)
          WHERE id=$1`,row.usuario_id,d.activo,d.nombres,d.apellidos);
        if (d.activo===0) await revocarCredenciales(row.usuario_id);
      }
      await auditarGestion(req, 'PERSONA_ACTUALIZADA', tabla, id);
      return row;
    });
    res.json(actualizado);
  }));
}

router.post('/estudiantes/:id/mayoria-edad', autenticar, admin, asynchronous(async (req, res) => {
  const id = validar(idNumero, req.params.id);
  const { correo } = validar(z.object({ correo: correoValido }), req.body);
  const row = await db.transaction(async () => {
    const est = await db.one('SELECT * FROM estudiantes WHERE id = $1 FOR UPDATE', id);
    if (!est) throw new AppError(404, 'Estudiante no encontrado');
    if (est.usuario_id || calcularEdad(est.fecha_nacimiento) < 18) throw new AppError(409, 'La transición de mayoría de edad no aplica');
    const usuarioId = await cuentaAsistida({ correo, nombres: est.nombres, apellidos: est.apellidos }, 'estudiante');
    const result = await db.one(`UPDATE estudiantes SET usuario_id = $1, acudiente_id = NULL,
      acepto_privacidad_version = NULL WHERE id = $2 RETURNING *`, usuarioId, id);
    await auditarGestion(req, 'MAYORIA_EDAD', 'estudiante', id, { acudienteAnterior: est.acudiente_id });
    return result;
  });
  res.json(row);
}));

export default router;
