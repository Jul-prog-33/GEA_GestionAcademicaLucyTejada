import { AppError } from '../errors.js';
import { registrarAuditoria } from '../services/auditoria.js';

export class MatriculaRepository {
  constructor(db) {
    this.db = db;
  }

  async reservarYCrearMatricula({ estudiante, grupo, periodo, solicitante, tipoSolicitante, eventoOutbox, ip }) {
    const tx = async () => this.db.transaction(async () => {
      const reserva = await this.db.run(`
        UPDATE grupos
        SET cupos_ocupados = cupos_ocupados + 1
        WHERE id = $1 AND cupos_ocupados < cupos AND activo = 1
      `, grupo.id);

      if (reserva.rowCount === 0) {
        throw new AppError(409, 'No hay cupos disponibles en este grupo', 'SIN_CUPOS');
      }

      const res = await this.db.one(`
        INSERT INTO matriculas (estudiante_id, grupo_id, periodo_id, solicitante_usuario_id, tipo_solicitante, estado)
        VALUES ($1, $2, $3, $4, $5, 'activa')
       RETURNING id`, estudiante.id, grupo.id, periodo.id, solicitante.id, tipoSolicitante);

      const matriculaId = res.id;

      if (eventoOutbox) {
        await this.db.run(`
          INSERT INTO outbox_notificaciones (evento_tipo, destinatario_correo, asunto, cuerpo, payload_json)
          VALUES ($1, $2, $3, $4, $5)
        `, eventoOutbox.eventoTipo,
          eventoOutbox.destinatarioCorreo,
          eventoOutbox.asunto,
          eventoOutbox.cuerpo,
          JSON.stringify({ ...eventoOutbox.payload, matriculaId })
        );
      }

      await registrarAuditoria({
        usuarioId: solicitante.id,
        rol: solicitante.rol,
        accion: 'MATRICULA_CREADA',
        recurso: 'matricula',
        recursoId: matriculaId,
        resultado: 'EXITO',
        detalle: { estudianteId: estudiante.id, grupoId: grupo.id, tipoSolicitante },
        ip
      }, this.db);

      return await this.db.one('SELECT * FROM matriculas WHERE id = $1', matriculaId);
    });

    return await tx();
  }

  async cambiarEstadoMatricula({ matriculaId, nuevoEstado, motivoRetiro = null, actor, eventoOutbox = null, ip = null }) {
    const tx = async () => this.db.transaction(async () => {
      const mat = await this.db.one('SELECT * FROM matriculas WHERE id = $1', matriculaId);
      if (!mat) throw new AppError(404, 'Matrícula no encontrada');
      if (mat.estado !== 'activa') throw new AppError(400, 'Solo se puede modificar una matrícula activa');

      await this.db.run(`
        UPDATE matriculas
        SET estado = $1, motivo_retiro = $2, actualizado_en = CURRENT_TIMESTAMP
        WHERE id = $3
      `, nuevoEstado, motivoRetiro, matriculaId);

      await this.db.run(`
        UPDATE grupos
        SET cupos_ocupados = CASE WHEN cupos_ocupados > 0 THEN cupos_ocupados - 1 ELSE 0 END
        WHERE id = $1
      `, mat.grupo_id);

      if (eventoOutbox) {
        await this.db.run(`
          INSERT INTO outbox_notificaciones (evento_tipo, destinatario_correo, asunto, cuerpo, payload_json)
          VALUES ($1, $2, $3, $4, $5)
        `, eventoOutbox.eventoTipo,
          eventoOutbox.destinatarioCorreo,
          eventoOutbox.asunto,
          eventoOutbox.cuerpo,
          JSON.stringify(eventoOutbox.payload)
        );
      }

      await registrarAuditoria({
        usuarioId: actor?.id || null,
        rol: actor?.rol || 'sistema',
        accion: nuevoEstado === 'retirada' ? 'MATRICULA_RETIRADA' : 'PERDIDA_CUPO_AUSENCIAS',
        recurso: 'matricula',
        recursoId: matriculaId,
        resultado: 'EXITO',
        detalle: { motivoRetiro },
        ip
      }, this.db);

      return await this.db.one('SELECT * FROM matriculas WHERE id = $1', matriculaId);
    });

    return await tx();
  }
}