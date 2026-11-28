import { encolarNotificacion, resolverCorreoResponsable } from '../services/notificaciones.js';

export class ObservadorSeguimiento {
  actualizar(evento, { estudiante, grupo, detalle, db }) {
    const correo = resolverCorreoResponsable(estudiante, db);

    if (evento === 'CAMBIO_HORARIO') {
      encolarNotificacion({
        eventoTipo: 'CAMBIO_HORARIO',
        destinatarioCorreo: correo,
        asunto: `Actualización de horario - Grupo ${grupo.codigo}`,
        cuerpo: `El horario del grupo ${grupo.codigo} ha cambiado a: ${grupo.horario_texto} (${grupo.salon}).`,
        payload: { grupoId: grupo.id, estudianteId: estudiante.id }
      }, db);
    }

    if (evento === 'EVALUACION_REGISTRADA') {
      encolarNotificacion({
        eventoTipo: 'EVALUACION_REGISTRADA',
        destinatarioCorreo: correo,
        asunto: `Evaluación académica registrada - ${estudiante.nombres}`,
        cuerpo: `Se registró la evaluación del periodo para ${estudiante.nombres} ${estudiante.apellidos} con nivel ${detalle.nivel}.`,
        payload: { estudianteId: estudiante.id, nivel: detalle.nivel }
      }, db);
    }
  }
}