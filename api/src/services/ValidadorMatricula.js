import { AppError } from '../errors.js';

export function calcularEdad(fechaNacimientoISO, fechaReferencia = new Date()) {
  const nac = new Date(fechaNacimientoISO);
  let edad = fechaReferencia.getFullYear() - nac.getFullYear();
  const m = fechaReferencia.getMonth() - nac.getMonth();
  if (m < 0 || (m === 0 && fechaReferencia.getDate() < nac.getDate())) {
    edad--;
  }
  return edad;
}

export class ValidadorMatricula {
  validarReglasAcademicas({ estudiante, grupo, periodo, edad, db }) {
    if (!periodo || !periodo.vigente) {
      throw new AppError(400, 'El periodo académico del grupo no está vigente');
    }
    if (!grupo || !grupo.activo) {
      throw new AppError(400, 'El grupo seleccionado no está activo');
    }
    if (edad < grupo.edad_minima || edad > grupo.edad_maxima) {
      throw new AppError(
        400,
        `La edad del estudiante (${edad} años) está fuera de la franja permitida (${grupo.edad_minima}-${grupo.edad_maxima} años)`
      );
    }

    const matriculaActiva = db.prepare(`
      SELECT id FROM matriculas
      WHERE estudiante_id = ? AND periodo_id = ? AND estado = 'activa'
    `).get(estudiante.id, periodo.id);

    if (matriculaActiva) {
      throw new AppError(409, 'El estudiante ya cuenta con una matrícula activa en el periodo vigente');
    }
  }
}