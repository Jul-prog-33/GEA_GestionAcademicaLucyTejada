import { PoliticaSolicitanteMatricula } from './PoliticaSolicitanteMatricula.js';
import { AppError } from '../errors.js';
import { ROLES } from '../roles.js';

export class PoliticaAdulto extends PoliticaSolicitanteMatricula {
  async validar({ estudiante, solicitante, edad, db }) {
    if (edad < 18) {
      throw new AppError(400, 'La política de adulto aplica únicamente a mayores de 18 años');
    }
    if (!await db.one("SELECT id FROM usuarios WHERE id = $1 AND rol = 'estudiante' AND activo = 1 FOR SHARE", estudiante.usuario_id)) {
      throw new AppError(409, 'El estudiante mayor de edad requiere una cuenta activa');
    }
    const responsableId = estudiante.usuario_id;
    if (solicitante.rol === ROLES.ADMINISTRATIVO) {
      return { tipoSolicitante: 'asistida', responsableId };
    }
    return { ...this.validarTitularidad(estudiante, solicitante), responsableId };
  }

  validarTitularidad(estudiante, solicitante) {
    if (solicitante.rol !== ROLES.ESTUDIANTE || estudiante.usuario_id !== solicitante.id) {
      throw new AppError(403, 'Solo el propio estudiante mayor de edad o un administrativo puede gestionar esta matrícula');
    }
    return { tipoSolicitante: 'adulto' };
  }
}