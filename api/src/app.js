import { AppError } from './errors.js';
import monitoreoRoutes from './routes/monitoreo.js';
import express from 'express';
import { resolve } from 'node:path';
import { registrarAuditoria } from './services/auditoria.js';
import { conConexion } from './db/index.js';
import helmet from 'helmet';
import authRoutes from './routes/auth.js';
import usuariosRoutes from './routes/usuarios.js';
import privacidadRoutes from './routes/privacidad.js';
import personasRoutes from './routes/personas.js';
import ofertaRoutes from './routes/oferta.js';
import gruposRoutes from './routes/grupos.js';
import periodosRoutes from './routes/periodos.js';
import matriculasRoutes from './routes/matriculas.js';
import sesionesRoutes from './routes/sesiones.js';
import asistenciaRoutes from './routes/asistencia.js';
import evaluacionesRoutes from './routes/evaluaciones.js';
import observacionesRoutes from './routes/observaciones.js';
import miRoutes from './routes/mi.js';
import dashboardRoutes from './routes/dashboard.js';
import migracionRoutes from './routes/migracion.js';
import reportesRoutes from './routes/reportes.js';
import { publicadorEventos } from './observers/PublicadorEventos.js';
import { ObservadorMatricula } from './observers/ObservadorMatricula.js';
import { ObservadorSeguimiento } from './observers/ObservadorSeguimiento.js';

const obsMatricula = new ObservadorMatricula();
const obsSeguimiento = new ObservadorSeguimiento();

publicadorEventos.suscribir('MATRICULA_CONFIRMADA', obsMatricula);
publicadorEventos.suscribir('PERDIDA_CUPO', obsMatricula);
publicadorEventos.suscribir('CAMBIO_HORARIO', obsSeguimiento);
publicadorEventos.suscribir('SESION_CANCELADA', obsSeguimiento);
publicadorEventos.suscribir('EVALUACION_REGISTRADA', obsSeguimiento);

export function createApp({ connection, jwtSecret, webDist, trustProxy = false } = {}) {
  if (!connection) throw new Error('A PostgreSQL connection pool is required');
  if (typeof jwtSecret !== 'string' || Buffer.byteLength(jwtSecret) < 32) {
    throw new Error('JWT_SECRET must have at least 32 bytes');
  }
  if (process.env.NODE_ENV === 'production' && jwtSecret.startsWith('local-demo-only')) {
    throw new Error('The development JWT secret is prohibited in production');
  }
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', trustProxy);
  app.locals.jwtSecret = jwtSecret;
  app.use((_req, _res, next) => conConexion(connection, next));
  app.use(helmet());
  if (process.env.NODE_ENV === 'production') {
    app.use((req, res, next) => {
      const start = performance.now();
      res.once('finish', () => console.log(JSON.stringify({
        level: 'info', event: 'http_request', method: req.method,
        route: req.route?.path ?? null, status: res.statusCode, durationMs: Math.round(performance.now() - start)
      })));
      next();
    });
  }
  app.use(express.json({ limit: '1mb' }));
  app.get('/api/health', (_req, res) => res.json({ ok: true }));
  app.get('/api/ready', (_req, res, next) => {
    connection.query('SELECT rol_solicitante FROM reportes_jobs LIMIT 1')
      .then(() => res.json({ ok: true }), () => res.status(503).json({
        error: 'Base de datos no disponible',
        code: 'NOT_READY'
      }))
      .catch(next);
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/usuarios', usuariosRoutes);
  app.use('/api/privacidad', privacidadRoutes);
  app.use('/api/grupos', gruposRoutes);
  app.use('/api/periodos', periodosRoutes);
  app.use('/api/matriculas', matriculasRoutes);
  app.use('/api/sesiones', sesionesRoutes);
  app.use('/api/asistencia', asistenciaRoutes);
  app.use('/api/evaluaciones', evaluacionesRoutes);
  app.use('/api/observaciones', observacionesRoutes);
  app.use('/api/mi', miRoutes);
  app.use('/api/dashboard', dashboardRoutes);
  app.use('/api/reportes', reportesRoutes);
  app.use('/api/migracion', migracionRoutes);

  app.use('/api', monitoreoRoutes);
  app.use('/api', ofertaRoutes);
  app.use('/api', personasRoutes);
  app.use('/api', (_req, res) => res.status(404).json({
    error: 'Ruta no encontrada',
    code: 'NOT_FOUND'
  }));
  if (webDist) {
    app.use(express.static(webDist));
    app.get('*', (_req, res) => res.sendFile(resolve(webDist, 'index.html')));
  }
  app.use((err, req, res, next) => {
    if (err.status === 403) {
      return registrarAuditoria({ usuarioId: req.user?.id, rol: req.user?.rol, accion: 'ACCESO_DENEGADO',
        recurso: req.baseUrl + req.path, resultado: 'DENEGADO', ip: req.ip })
        .then(() => next(err), next);
    }
    return next(err);
  });
  app.use((err, _req, res, next) => {
    if (res.headersSent) return next(err);
    const conflict = err.code === '23505' || err.code === '23P01';
    const invalid = ['23503', '23514', '22P02', '22007', '22008'].includes(err.code);
    const status = conflict ? 409 : invalid ? 400 : ['40001','40P01'].includes(err.code) ? 409 : err.status || 500;
    if (status >= 500) console.error(JSON.stringify({ level: 'error', code: err.code ?? 'INTERNAL_ERROR' }));
    const error = conflict ? 'El registro ya existe o entra en conflicto'
      : invalid ? 'Los datos enviados no son válidos'
      : err.type === 'entity.parse.failed' ? 'JSON inválido'
      : status >= 500 ? 'Error interno del servidor'
      : ['40001','40P01'].includes(err.code) ? 'La operación coincidió con otro cambio. Intente de nuevo'
      : err instanceof AppError ? err.message : status===413 ? 'La solicitud supera el tamaño permitido' : 'La solicitud no es válida';
    return res.status(status).json({ error, code: conflict ? 'CONFLICT' : invalid ? 'INVALID_INPUT'
      : status >= 500 ? 'INTERNAL_ERROR' : err.code ?? 'REQUEST_ERROR' });
  });
  return app;
}
