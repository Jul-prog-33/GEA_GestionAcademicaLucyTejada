import { PoliticaSolicitanteMatricula } from './PoliticaSolicitanteMatricula.js';
import { AppError } from '../errors.js';
import { ROLES } from '../roles.js';

export class PoliticaMenorConAcudiente extends PoliticaSolicitanteMatricula {
  async validar({ estudiante, solicitante, edad, db }) {
    if (edad >= 18) throw new AppError(400, 'La política de menor aplica únicamente a menores de 18 años');
    if (estudiante.usuario_id) throw new AppError(409, 'Un menor no puede contar con una cuenta independiente');
    const acudiente = await db.one(`SELECT a.usuario_id FROM acudientes a JOIN usuarios u ON u.id = a.usuario_id
      WHERE a.id = $1 AND a.activo = 1 AND u.activo = 1 AND u.rol = 'acudiente' FOR SHARE OF a, u`, estudiante.acudiente_id);
    if (!acudiente) throw new AppError(409, 'El menor requiere un acudiente responsable activo');
    if (solicitante.rol === ROLES.ADMINISTRATIVO) {
      return { tipoSolicitante: 'asistida', responsableId: acudiente.usuario_id };
    }
    if (solicitante.rol !== ROLES.ACUDIENTE || solicitante.id !== acudiente.usuario_id) {
      throw new AppError(403, 'El menor no está vinculado a su cuenta de acudiente');
    }
    return { tipoSolicitante: 'acudiente', responsableId: acudiente.usuario_id };
  }
}
