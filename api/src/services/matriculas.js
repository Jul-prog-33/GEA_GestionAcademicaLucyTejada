import { db as defaultDb } from '../db/index.js';
import { AppError } from '../errors.js';
import { PoliticaAdulto } from '../strategies/PoliticaAdulto.js';
import { PoliticaMenorConAcudiente } from '../strategies/PoliticaMenorConAcudiente.js';
import { ValidadorMatricula, calcularEdad } from './ValidadorMatricula.js';
import { MatriculaRepository } from '../repositories/MatriculaRepository.js';
import { publicadorEventos } from '../observers/PublicadorEventos.js';
import { resolverCorreoResponsable } from './notificaciones.js';

export class MatriculaService {
  constructor(conexion = defaultDb) {
    this.db = conexion;
    this.validador = new ValidadorMatricula();
    this.repo = new MatriculaRepository(conexion);
  }

  seleccionarPolitica(edad) {
    return edad >= 18 ? new PoliticaAdulto() : new PoliticaMenorConAcudiente();
  }

  async matricular({ estudianteId, grupoId, solicitante, ip = null }) {
    const estudiante = await this.db.one('SELECT * FROM estudiantes WHERE id = $1', estudianteId);
    if (!estudiante) throw new AppError(404, 'Estudiante no encontrado');

    const grupo = await this.db.one(`
      SELECT g.*, p.nombre AS programa_nombre
      FROM grupos g JOIN programas p ON p.id = g.programa_id
      WHERE g.id = $1
    `, grupoId);
    if (!grupo) throw new AppError(404, 'Grupo no encontrado');

    const periodo = await this.db.one('SELECT * FROM periodos WHERE id = $1', grupo.periodo_id);
    const edad = calcularEdad(estudiante.fecha_nacimiento);

    const politica = this.seleccionarPolitica(edad);
    const { tipoSolicitante } = await politica.validar({ estudiante, solicitante, edad, db: this.db });

    await this.validador.validarReglasAcademicas({ estudiante, grupo, periodo, edad, db: this.db });

    const correoDestino = await resolverCorreoResponsable(estudiante, this.db);
    const eventoOutbox = {
      eventoTipo: 'MATRICULA_CONFIRMADA',
      destinatarioCorreo: correoDestino,
      asunto: `Confirmación de matrícula - ${grupo.programa_nombre}`,
      cuerpo: `Se confirma la matrícula de ${estudiante.nombres} ${estudiante.apellidos} en el grupo ${grupo.codigo} (${grupo.horario_texto}, ${grupo.salon}).`,
      payload: { estudianteId: estudiante.id, grupoId: grupo.id, periodoId: periodo.id }
    };

    const matricula = await this.repo.reservarYCrearMatricula({
      estudiante,
      grupo,
      periodo,
      solicitante,
      tipoSolicitante,
      eventoOutbox,
      ip
    });

    await publicadorEventos.emitir('MATRICULA_CONFIRMADA', { matricula, estudiante, grupo, db: this.db });
    return matricula;
  }

  async retirar({ matriculaId, motivoRetiro, actor, ip = null }) {
    if (!motivoRetiro || !motivoRetiro.trim()) {
      throw new AppError(400, 'El motivo de retiro es obligatorio');
    }
    const mat = await this.db.one('SELECT * FROM matriculas WHERE id = $1', matriculaId);
    if (!mat) throw new AppError(404, 'Matrícula no encontrada');

    const estudiante = await this.db.one('SELECT * FROM estudiantes WHERE id = $1', mat.estudiante_id);
    const correoDestino = await resolverCorreoResponsable(estudiante, this.db);

    return await this.repo.cambiarEstadoMatricula({
      matriculaId,
      nuevoEstado: 'retirada',
      motivoRetiro: motivoRetiro.trim(),
      actor,
      eventoOutbox: {
        eventoTipo: 'MATRICULA_RETIRADA',
        destinatarioCorreo: correoDestino,
        asunto: 'Notificación de retiro académico - Centro Cultural Lucy Tejada',
        cuerpo: `Se ha registrado el retiro de ${estudiante.nombres} ${estudiante.apellidos}. Motivo: ${motivoRetiro.trim()}.`,
        payload: { matriculaId, estudianteId: estudiante.id }
      },
      ip
    });
  }

  async evaluarPerdidaCupoPorAusencias({ estudianteId, grupoId, actor = null }) {
    const mat = await this.db.one(`
      SELECT m.*, p.max_ausencias_perdida_cupo
      FROM matriculas m
      JOIN periodos p ON p.id = m.periodo_id
      WHERE m.estudiante_id = $1 AND m.grupo_id = $2 AND m.estado = 'activa'
    `, estudianteId, grupoId);

    if (!mat) return null;

    const { totalAusencias } = await this.db.one(`
      SELECT COUNT(*) AS "totalAusencias"
      FROM asistencias a
      JOIN sesiones s ON s.id = a.sesion_id
      WHERE a.estudiante_id = $1 AND s.grupo_id = $2
        AND s.estado = 'realizada'
        AND a.estado = 'Ausente'
    `, estudianteId, grupoId);

    if (totalAusencias >= mat.max_ausencias_perdida_cupo) {
      const estudiante = await this.db.one('SELECT * FROM estudiantes WHERE id = $1', estudianteId);
      const correoDestino = await resolverCorreoResponsable(estudiante, this.db);

      const actualizada = await this.repo.cambiarEstadoMatricula({
        matriculaId: mat.id,
        nuevoEstado: 'perdida_cupo',
        motivoRetiro: `Acumulación de ${totalAusencias} ausencias en sesiones realizadas`,
        actor,
        eventoOutbox: {
          eventoTipo: 'PERDIDA_CUPO',
          destinatarioCorreo: correoDestino,
          asunto: 'Pérdida de cupo por acumulación de ausencias - GEA',
          cuerpo: `El estudiante ${estudiante.nombres} ${estudiante.apellidos} ha perdido su cupo al acumular ${totalAusencias} ausencias.`,
          payload: { matriculaId: mat.id, estudianteId, totalAusencias }
        }
      });

      await publicadorEventos.emitir('PERDIDA_CUPO', { matricula: actualizada, estudiante, totalAusencias, db: this.db });
      return actualizada;
    }

    return null;
  }
}

export const matriculaService = new MatriculaService();