import { hoyBogota } from '../validators.js';
import { AppError } from '../errors.js';

export function calcularEdad(nacimiento, referencia = hoyBogota()) {
  const fecha = typeof referencia === 'string' ? referencia : referencia.toISOString().slice(0, 10);
  return Number(fecha.slice(0, 4)) - Number(nacimiento.slice(0, 4))
    - Number(fecha.slice(5) < nacimiento.slice(5));
}

export class ValidadorMatricula {
  async validarReglasAcademicas({ estudiante, grupo, periodo, edad, db }) {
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

    const matriculaActiva = await db.one(`
      SELECT id FROM matriculas
      WHERE estudiante_id = $1 AND periodo_id = $2 AND estado = 'activa'
    `, estudiante.id, periodo.id);

    if (matriculaActiva) {
      throw new AppError(409, 'El estudiante ya cuenta con una matrícula activa en el periodo vigente');
    }
  }
}