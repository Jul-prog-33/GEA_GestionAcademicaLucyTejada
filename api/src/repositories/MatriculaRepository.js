import { AppError } from '../errors.js';
import { registrarAuditoria } from '../services/auditoria.js';
import { claveDestinatario, encolarNotificacion } from '../services/notificaciones.js';

export class MatriculaRepository {
  constructor(db) {
    this.db = db;
  }

  async reservarYCrearMatricula({ estudiante, grupo, periodo, solicitante, tipoSolicitante, eventoOutbox, ip, excepcion }) {
    const { ocupados } = await this.db.one(`SELECT count(*)::integer AS ocupados
      FROM matriculas WHERE grupo_id = $1 AND estado = 'activa'`, grupo.id);
    if (ocupados >= grupo.cupos) throw new AppError(409, 'No hay cupos disponibles en este grupo', 'SIN_CUPOS');
    const matricula = await this.db.one(`
      INSERT INTO matriculas (estudiante_id, grupo_id, periodo_id, solicitante_usuario_id, tipo_solicitante)
      VALUES ($1,$2,$3,$4,$5) RETURNING *
    `, estudiante.id, grupo.id, periodo.id, solicitante.id, tipoSolicitante);
    await registrarAuditoria({
      usuarioId: solicitante.id, rol: solicitante.rol, accion: excepcion ? 'MATRICULA_EXCEPCION' : 'MATRICULA_CREADA',
      recurso: 'matricula', recursoId: matricula.id, detalle: { grupoId: grupo.id, tipoSolicitante, excepcion }, ip
    }, this.db);
    if (eventoOutbox.destinatarioCorreo) await encolarNotificacion({
      ...eventoOutbox, claveEvento: 'matricula:' + matricula.id + ':creada:' + claveDestinatario(eventoOutbox.destinatarioCorreo), payload: { ...eventoOutbox.payload, matriculaId: matricula.id }
    }, this.db);
    return matricula;
  }

  async cambiarEstadoMatricula({ matriculaId, nuevoEstado, motivoRetiro, actor, eventoOutbox, ip }) {
    const matricula = await this.db.one(`UPDATE matriculas
      SET estado = $1, motivo_retiro = $2, actualizado_en = clock_timestamp()
      WHERE id = $3 AND estado = 'activa' RETURNING *`, nuevoEstado, motivoRetiro, matriculaId);
    if (!matricula) throw new AppError(409, 'Solo se puede modificar una matrícula activa');
    await registrarAuditoria({
      usuarioId: actor?.id, rol: actor?.rol ?? 'sistema',
      accion: nuevoEstado === 'retirada' ? 'MATRICULA_RETIRADA' : 'PERDIDA_CUPO_AUSENCIAS',
      recurso: 'matricula', recursoId: matriculaId, detalle: { motivoRetiro }, ip
    }, this.db);
    if (eventoOutbox?.destinatarioCorreo) await encolarNotificacion({ ...eventoOutbox, claveEvento: 'matricula:' + matricula.id + ':' + nuevoEstado + ':' + claveDestinatario(eventoOutbox.destinatarioCorreo) }, this.db);
    return matricula;
  }
}
