import { registrarAuditoria } from '../services/auditoria.js';

export class ObservadorMatricula {
  actualizar(evento, { matricula, estudiante, db }) {
    registrarAuditoria({
      accion: `EVENTO_${evento}`,
      recurso: 'notificacion',
      recursoId: matricula?.id,
      resultado: 'EXITO',
      detalle: { estudianteId: estudiante?.id, estado: matricula?.estado }
    }, db);
  }
}