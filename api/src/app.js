import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import authRoutes from './routes/auth.js';
import usuariosRoutes from './routes/usuarios.js';
import privacidadRoutes from './routes/privacidad.js';
import periodosRoutes from './routes/periodos.js';
import matriculasRoutes from './routes/matriculas.js';
import sesionesRoutes from './routes/sesiones.js';
import asistenciaRoutes from './routes/asistencia.js';
import evaluacionesRoutes from './routes/evaluaciones.js';
import observacionesRoutes from './routes/observaciones.js';
import miRoutes from './routes/mi.js';
import dashboardRoutes from './routes/dashboard.js';
import reportesRoutes from './routes/reportes.js';
import migracionRoutes from './routes/migracion.js';
import { publicadorEventos } from './observers/PublicadorEventos.js';
import { ObservadorMatricula } from './observers/ObservadorMatricula.js';
import { ObservadorSeguimiento } from './observers/ObservadorSeguimiento.js';

const obsMatricula = new ObservadorMatricula();
const obsSeguimiento = new ObservadorSeguimiento();

publicadorEventos.suscribir('MATRICULA_CONFIRMADA', obsMatricula);
publicadorEventos.suscribir('PERDIDA_CUPO', obsMatricula);
publicadorEventos.suscribir('CAMBIO_HORARIO', obsSeguimiento);
publicadorEventos.suscribir('EVALUACION_REGISTRADA', obsSeguimiento);

const app = express();
app.use(helmet());
app.use(cors());
app.use(express.json({ limit: '5mb' }));

app.use('/api/auth', authRoutes);
app.use('/api/usuarios', usuariosRoutes);
app.use('/api/privacidad', privacidadRoutes);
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

app.use((err, _req, res, _next) => {
  const status = err.status || 500;
  res.status(status).json({
    error: err.message || 'Error interno del servidor',
    code: err.code || 'INTERNAL_ERROR'
  });
});

export default app;