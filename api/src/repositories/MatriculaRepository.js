import { AppError } from '../errors.js';
import { registrarAuditoria } from '../services/auditoria.js';

export class MatriculaRepository {
  constructor(db) {
    this.db = db;
  }

  reservarYCrearMatricula({ estudiante, grupo, periodo, solicitante, tipoSolicitante, eventoOutbox, ip }) {
    const tx = this.db.transaction(() => {
      const reserva = this.db.prepare(`
        UPDATE grupos
        SET cupos_ocupados = cupos_ocupados + 1
        WHERE id = ? AND cupos_ocupados < cupos AND activo = 1
      `).run(grupo.id);

      if (reserva.changes === 0) {
        throw new AppError(409, 'No hay cupos disponibles en este grupo', 'SIN_CUPOS');
      }

      const res = this.db.prepare(`
        INSERT INTO matriculas (estudiante_id, grupo_id, periodo_id, solicitante_usuario_id, tipo_solicitante, estado)
        VALUES (?, ?, ?, ?, ?, 'activa')
      `).run(estudiante.id, grupo.id, periodo.id, solicitante.id, tipoSolicitante);

      const matriculaId = res.lastInsertRowid;

      if (eventoOutbox) {
        this.db.prepare(`
          INSERT INTO outbox_notificaciones (evento_tipo, destinatario_correo, asunto, cuerpo, payload_json)
          VALUES (?, ?, ?, ?, ?)
        `).run(
          eventoOutbox.eventoTipo,
          eventoOutbox.destinatarioCorreo,
          eventoOutbox.asunto,
          eventoOutbox.cuerpo,
          JSON.stringify({ ...eventoOutbox.payload, matriculaId })
        );
      }

      registrarAuditoria({
        usuarioId: solicitante.id,
        rol: solicitante.rol,
        accion: 'MATRICULA_CREADA',
        recurso: 'matricula',
        recursoId: matriculaId,
        resultado: 'EXITO',
        detalle: { estudianteId: estudiante.id, grupoId: grupo.id, tipoSolicitante },
        ip
      }, this.db);

      return this.db.prepare('SELECT * FROM matriculas WHERE id = ?').get(matriculaId);
    });

    return tx.immediate();
  }

  cambiarEstadoMatricula({ matriculaId, nuevoEstado, motivoRetiro = null, actor, eventoOutbox = null, ip = null }) {
    const tx = this.db.transaction(() => {
      const mat = this.db.prepare('SELECT * FROM matriculas WHERE id = ?').get(matriculaId);
      if (!mat) throw new AppError(404, 'Matrícula no encontrada');
      if (mat.estado !== 'activa') throw new AppError(400, 'Solo se puede modificar una matrícula activa');

      this.db.prepare(`
        UPDATE matriculas
        SET estado = ?, motivo_retiro = ?, actualizado_en = datetime('now')
        WHERE id = ?
      `).run(nuevoEstado, motivoRetiro, matriculaId);

      this.db.prepare(`
        UPDATE grupos
        SET cupos_ocupados = CASE WHEN cupos_ocupados > 0 THEN cupos_ocupados - 1 ELSE 0 END
        WHERE id = ?
      `).run(mat.grupo_id);

      if (eventoOutbox) {
        this.db.prepare(`
          INSERT INTO outbox_notificaciones (evento_tipo, destinatario_correo, asunto, cuerpo, payload_json)
          VALUES (?, ?, ?, ?, ?)
        `).run(
          eventoOutbox.eventoTipo,
          eventoOutbox.destinatarioCorreo,
          eventoOutbox.asunto,
          eventoOutbox.cuerpo,
          JSON.stringify(eventoOutbox.payload)
        );
      }

      registrarAuditoria({
        usuarioId: actor?.id || null,
        rol: actor?.rol || 'sistema',
        accion: nuevoEstado === 'retirada' ? 'MATRICULA_RETIRADA' : 'PERDIDA_CUPO_AUSENCIAS',
        recurso: 'matricula',
        recursoId: matriculaId,
        resultado: 'EXITO',
        detalle: { motivoRetiro },
        ip
      }, this.db);

      return this.db.prepare('SELECT * FROM matriculas WHERE id = ?').get(matriculaId);
    });

    return tx.immediate();
  }
}