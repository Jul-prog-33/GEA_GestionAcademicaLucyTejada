import { db as defaultDb } from '../db/index.js';
import { ROLES } from '../roles.js';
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

  async matricular({ estudianteId, grupoId, solicitante, ip = null, excepcion = null }) {
    return this.db.transaction(async () => {
      if (excepcion && solicitante.rol !== ROLES.ADMINISTRATIVO) throw new AppError(403, 'La excepción requiere autorización administrativa');
      const oferta = await this.db.one('SELECT periodo_id FROM grupos WHERE id = $1', grupoId);
      if (!oferta) throw new AppError(404, 'Grupo no encontrado');
      const periodo = await this.db.one('SELECT * FROM periodos WHERE id = $1 FOR SHARE', oferta.periodo_id);
      const estudiante = await this.db.one('SELECT * FROM estudiantes WHERE id = $1 FOR UPDATE', estudianteId);
      if (!estudiante) throw new AppError(404, 'Estudiante no encontrado');

      const grupo = await this.db.one(`
        SELECT g.*, p.nombre AS programa_nombre, p.activo AS programa_activo, s.activo AS salon_activo, u.activo AS educador_activo
        FROM grupos g JOIN programas p ON p.id = g.programa_id JOIN salones s ON s.id = g.salon_id JOIN usuarios u ON u.id = g.educador_id
        WHERE g.id = $1 FOR UPDATE OF g FOR SHARE OF p, s, u
      `, grupoId);
      if (!grupo) throw new AppError(404, 'Grupo no encontrado');

      const edad = calcularEdad(estudiante.fecha_nacimiento);

      const politica = this.seleccionarPolitica(edad);
      const { tipoSolicitante, responsableId } = await politica.validar({ estudiante, solicitante, edad, db: this.db });

      await this.validador.validarReglasAcademicas({ estudiante, grupo, periodo, responsableId, excepcion, db: this.db });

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
        ip, excepcion
      });

      await publicadorEventos.emitir('MATRICULA_CONFIRMADA', { matricula, estudiante, grupo, db: this.db });
      return matricula;
    });
  }


  async retirar({ matriculaId, motivoRetiro, actor, ip = null }) {
    if (!motivoRetiro || !motivoRetiro.trim()) {
      throw new AppError(400, 'El motivo de retiro es obligatorio');
    }
    return this.db.transaction(async () => {
      const previo = await this.db.one('SELECT periodo_id FROM matriculas WHERE id = $1', matriculaId);
      if (!previo) throw new AppError(404, 'Matrícula no encontrada');
      await this.db.one('SELECT id FROM periodos WHERE id = $1 FOR SHARE', previo.periodo_id);
      const mat = await this.db.one('SELECT * FROM matriculas WHERE id = $1 FOR UPDATE', matriculaId);
      if (!mat) throw new AppError(404, 'Matrícula no encontrada');

      const estudiante = await this.db.one('SELECT * FROM estudiantes WHERE id = $1', mat.estudiante_id);
      if (actor.rol === ROLES.ESTUDIANTE && estudiante.usuario_id !== actor.id) {
        throw new AppError(403, 'No tiene permiso para retirar la matr?cula de otro estudiante');
      }
      if (actor.rol === ROLES.ACUDIENTE) {
        const esSuMenor = await this.db.one(
          'SELECT 1 FROM acudientes WHERE id = $1 AND usuario_id = $2 AND activo = 1',
          estudiante.acudiente_id, actor.id
        );
        if (!esSuMenor) {
          throw new AppError(403, 'No tiene permiso para retirar la matr?cula de un estudiante que no representa');
        }
      }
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
    });
  }

  async evaluarPerdidaCupoPorAusencias({ estudianteId, grupoId, actor = null, matriculaRegistroId }) {
    const mat = await this.db.one(`
      SELECT m.*, p.max_ausencias_perdida_cupo
      FROM matriculas m
      JOIN periodos p ON p.id = m.periodo_id
      WHERE m.estudiante_id = $1 AND m.grupo_id = $2 AND m.estado = 'activa' AND m.id = $3
      FOR UPDATE OF m
    `, estudianteId, grupoId, matriculaRegistroId);

    if (!mat) return null;

    const { totalAusencias } = await this.db.one(`
      SELECT COUNT(*)::integer AS "totalAusencias"
      FROM asistencias a
      JOIN sesiones s ON s.id = a.sesion_id
      WHERE a.estudiante_id = $1 AND s.grupo_id = $2
        AND s.estado = 'realizada'
        AND a.estado = 'Ausente' AND a.matricula_id = $3
    `, estudianteId, grupoId, matriculaRegistroId);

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