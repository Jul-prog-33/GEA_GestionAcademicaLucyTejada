import { hoyBogota } from '../validators.js';
import { AppError } from '../errors.js';

export function calcularEdad(nacimiento, referencia = hoyBogota()) {
  const fecha = typeof referencia === 'string' ? referencia : referencia.toISOString().slice(0, 10);
  return Number(fecha.slice(0, 4)) - Number(nacimiento.slice(0, 4))
    - Number(fecha.slice(5) < nacimiento.slice(5));
}

export class ValidadorMatricula {
  async validarReglasAcademicas({ estudiante, grupo, periodo, responsableId, excepcion, db }) {
    const hoy = hoyBogota();
    if (periodo.estado !== 'active' || hoy < periodo.matricula_inicio || hoy > periodo.matricula_fin) {
      throw new AppError(409, 'El periodo de matrícula no está abierto');
    }
    if (!estudiante.activo || !grupo.activo || !grupo.programa_activo || !grupo.salon_activo || !grupo.educador_activo) {
      throw new AppError(409, 'El estudiante, programa, grupo, salón o educador no está activo');
    }
    const edad = calcularEdad(estudiante.fecha_nacimiento, periodo.fecha_inicio);
    if (edad < grupo.edad_minima || edad > grupo.edad_maxima) {
      throw new AppError(400, 'La edad al inicio del periodo no está en la franja permitida');
    }
    const politica = await db.one('SELECT version FROM politicas_privacidad WHERE vigente = 1 FOR SHARE');
    if (!politica || !await db.one(`SELECT 1 FROM aceptaciones_privacidad
        WHERE usuario_id = $1 AND version = $2`, responsableId, politica.version)) {
      throw new AppError(409, 'El responsable debe aceptar la política de privacidad vigente');
    }
    if (calcularEdad(estudiante.fecha_nacimiento) < 18 && !await db.one(`SELECT 1 FROM autorizaciones_menor
      WHERE estudiante_id=$1 AND acudiente_id=$2 AND version=$3`, estudiante.id,estudiante.acudiente_id,politica.version)) {
      throw new AppError(409,'El acudiente debe autorizar el tratamiento de datos del menor');
    }
    if (await db.one('SELECT 1 FROM historico_academico WHERE estudiante_id=$1 AND grupo_id=$2 LIMIT 1',estudiante.id,grupo.id)) {
      throw new AppError(409,'Ya existe un registro histórico para esta actividad');
    }
    const previa = await db.one(`SELECT estado FROM matriculas WHERE estudiante_id = $1 AND periodo_id = $2
      AND estado IN ('activa', 'perdida_cupo') ORDER BY (estado = 'activa') DESC LIMIT 1`,
      estudiante.id, periodo.id);
    if (previa?.estado === 'activa') throw new AppError(409, 'El estudiante ya cuenta con una matrícula activa en el periodo');
    if (previa?.estado === 'perdida_cupo' && !excepcion) throw new AppError(409, 'La pérdida de cupo requiere una excepción administrativa');
    if (excepcion && previa?.estado !== 'perdida_cupo') throw new AppError(409, 'No existe pérdida de cupo que justifique la excepción');
  }
}
