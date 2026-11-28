import { PoliticaSolicitanteMatricula } from './PoliticaSolicitanteMatricula.js';
import { AppError } from '../errors.js';
import { ROLES } from '../roles.js';

export class PoliticaMenorConAcudiente extends PoliticaSolicitanteMatricula {
  validar({ estudiante, solicitante, edad, db }) {
    if (edad >= 18) {
      throw new AppError(400, 'La política de menor aplica únicamente a menores de 18 años');
    }
    if (!estudiante.acudiente_id) {
      throw new AppError(400, 'El estudiante menor de edad requiere un acudiente responsable vinculado');
    }
    if (solicitante.rol === ROLES.ADMINISTRATIVO) {
      return { tipoSolicitante: 'asistida' };
    }
    return this.validarVinculo(estudiante, solicitante, db);
  }

  validarVinculo(estudiante, solicitante, db) {
    if (solicitante.rol !== ROLES.ACUDIENTE) {
      throw new AppError(403, 'Solo el acudiente responsable o un administrativo puede matricular a un menor');
    }
    const acudiente = db.prepare('SELECT id FROM acudientes WHERE id = ? AND usuario_id = ?')
      .get(estudiante.acudiente_id, solicitante.id);

    if (!acudiente) {
      throw new AppError(403, 'El menor no está vinculado a su cuenta de acudiente');
    }
    return { tipoSolicitante: 'acudiente' };
  }
}