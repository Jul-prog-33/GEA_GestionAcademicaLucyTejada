import { PoliticaSolicitanteMatricula } from './PoliticaSolicitanteMatricula.js';
import { AppError } from '../errors.js';
import { ROLES } from '../roles.js';

export class PoliticaAdulto extends PoliticaSolicitanteMatricula {
  validar({ estudiante, solicitante, edad }) {
    if (edad < 18) {
      throw new AppError(400, 'La política de adulto aplica únicamente a mayores de 18 años');
    }
    if (solicitante.rol === ROLES.ADMINISTRATIVO) {
      return { tipoSolicitante: 'asistida' };
    }
    return this.validarTitularidad(estudiante, solicitante);
  }

  validarTitularidad(estudiante, solicitante) {
    if (solicitante.rol !== ROLES.ESTUDIANTE || estudiante.usuario_id !== solicitante.id) {
      throw new AppError(403, 'Solo el propio estudiante mayor de edad o un administrativo puede gestionar esta matrícula');
    }
    return { tipoSolicitante: 'adulto' };
  }
}