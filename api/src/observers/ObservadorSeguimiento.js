import { claveDestinatario, encolarNotificacion, resolverCorreoResponsable } from '../services/notificaciones.js';

export class ObservadorSeguimiento {
  async actualizar(evento, { estudiante, grupo, sesion, detalle, db }) {
    const estudiantes = estudiante ? [estudiante] : await db.all(`SELECT e.id,e.nombres,e.apellidos
      FROM matriculas m JOIN estudiantes e ON e.id = m.estudiante_id
      WHERE m.grupo_id = $1 AND m.estado = 'activa'`, grupo.id);
    for (const e of estudiantes) {
      const destinatarioCorreo = await resolverCorreoResponsable(e, db);
      if (!destinatarioCorreo) continue;
      const entidad=sesion ? 'sesion:'+sesion.id : detalle?.evaluacionId ? 'evaluacion:'+detalle.evaluacionId : 'grupo:'+grupo.id;
      const revision=sesion?.revision_agenda ?? detalle?.revision ?? grupo.revision_agenda;
      const claveEvento=[evento,entidad,revision,e.id,claveDestinatario(destinatarioCorreo)].join(':');
      const asunto = evento === 'EVALUACION_REGISTRADA' ? 'Evaluación académica registrada'
        : evento === 'SESION_CANCELADA' ? 'Sesión cancelada' : 'Actualización de horario';
      const cuerpo = evento === 'EVALUACION_REGISTRADA'
        ? 'Se registró una evaluación de nivel ' + detalle.nivel + ' en el grupo ' + grupo.codigo + '.'
        : asunto + ' del grupo ' + grupo.codigo + '. ' + (sesion
          ? sesion.fecha + ' a las ' + sesion.hora_inicio + '. ' + (sesion.motivo_cancelacion ?? '')
          : grupo.horario_texto + ' (' + grupo.salon + ').');
      await encolarNotificacion({ eventoTipo: evento, claveEvento, destinatarioCorreo, asunto, cuerpo,
        payload: { estudianteId: e.id, grupoId: grupo.id, sesionId: sesion?.id,revision } }, db);
    }
  }
}
