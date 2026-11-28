import { parse } from 'csv-parse/sync';
import { hashPassword, generarClaveTemporal } from './passwords.js';
import { registrarAuditoria } from './auditoria.js';

export function cargarLoteStaging({ db, loteId, periodoOrigen, procedencia, csvContenido, actor }) {
  const registros = parse(csvContenido, { columns: true, skip_empty_lines: true, trim: true });

  const insert = db.prepare(`
    INSERT OR IGNORE INTO migracion_staging (lote_id, fila_numero, periodo_origen, procedencia, datos_crudos_json, estado, errores_json)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  let validos = 0;
  let conErrores = 0;

  const tx = db.transaction(() => {
    registros.forEach((fila, idx) => {
      const errores = [];
      if (!fila.numero_doc) errores.push('numero_doc obligatorio');
      if (!fila.nombres || !fila.apellidos) errores.push('nombres y apellidos obligatorios');
      if (!fila.fecha_nacimiento) errores.push('fecha_nacimiento obligatoria');
      if (!fila.correo) errores.push('correo obligatorio');
      if (fila.password || fila.password_hash) {
        delete fila.password;
        delete fila.password_hash;
      }

      const estado = errores.length === 0 ? 'valido' : 'error';
      if (estado === 'valido') validos++;
      else conErrores++;

      insert.run(
        loteId,
        idx + 1,
        periodoOrigen,
        procedencia,
        JSON.stringify(fila),
        estado,
        errores.length ? JSON.stringify(errores) : null
      );
    });

    registrarAuditoria({
      usuarioId: actor?.id || null,
      rol: actor?.rol || null,
      accion: 'MIGRACION_STAGING_CARGADO',
      recurso: 'migracion_staging',
      recursoId: loteId,
      resultado: 'EXITO',
      detalle: { total: registros.length, validos, conErrores }
    }, db);
  });

  tx();
  return { loteId, total: registros.length, validos, conErrores };
}

export function conciliarLoteStaging({ db, loteId, actor }) {
  const filas = db.prepare(`
    SELECT * FROM migracion_staging WHERE lote_id = ? AND estado = 'valido' ORDER BY fila_numero ASC
  `).all(loteId);

  const politica = db.prepare('SELECT version FROM politicas_privacidad WHERE vigente = 1 LIMIT 1').get();
  let conciliados = 0;

  const tx = db.transaction(() => {
    for (const row of filas) {
      const d = JSON.parse(row.datos_crudos_json);
      const correo = d.correo.toLowerCase();

      // Nunca se migran contraseñas: se genera clave temporal con cambio obligatorio
      let user = db.prepare('SELECT id FROM usuarios WHERE correo = ?').get(correo);
      if (!user) {
        const infoU = db.prepare(`
          INSERT INTO usuarios (correo, password_hash, rol, nombres, apellidos, activo, debe_cambiar_clave)
          VALUES (?, ?, 'estudiante', ?, ?, 1, 1)
        `).run(correo, hashPassword(generarClaveTemporal()), d.nombres, d.apellidos);
        user = { id: infoU.lastInsertRowid };
      }

      db.prepare(`
        INSERT OR IGNORE INTO estudiantes (
          usuario_id, acudiente_id, tipo_doc, numero_doc, nombres, apellidos,
          fecha_nacimiento, genero, telefono, direccion, barrio_zona, ciudad_origen, acepto_privacidad_version
        ) VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        user.id,
        d.tipo_doc || 'CC',
        d.numero_doc,
        d.nombres,
        d.apellidos,
        d.fecha_nacimiento,
        d.genero || 'Prefiere no decir',
        d.telefono || null,
        d.direccion || 'Sin dirección',
        d.barrio_zona || 'Centro',
        d.ciudad_origen || 'Pereira',
        politica.version
      );

      db.prepare("UPDATE migracion_staging SET estado = 'conciliado' WHERE id = ?").run(row.id);
      conciliados++;
    }

    registrarAuditoria({
      usuarioId: actor?.id || null,
      rol: actor?.rol || null,
      accion: 'MIGRACION_CONCILIADA',
      recurso: 'migracion_staging',
      recursoId: loteId,
      resultado: 'EXITO',
      detalle: { conciliados }
    }, db);
  });

  tx();
  return { loteId, conciliados };
}