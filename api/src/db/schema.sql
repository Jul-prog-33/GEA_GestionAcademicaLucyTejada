PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;

CREATE TABLE IF NOT EXISTS politicas_privacidad (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  version TEXT NOT NULL UNIQUE,
  titulo TEXT NOT NULL,
  contenido_html TEXT NOT NULL,
  vigente INTEGER NOT NULL DEFAULT 0 CHECK (vigente IN (0, 1)),
  creado_en TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS usuarios (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  correo TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  rol TEXT NOT NULL CHECK (rol IN ('estudiante', 'acudiente', 'educador', 'administrativo', 'ti', 'direccion')),
  nombres TEXT NOT NULL,
  apellidos TEXT NOT NULL,
  activo INTEGER NOT NULL DEFAULT 1 CHECK (activo IN (0, 1)),
  debe_cambiar_clave INTEGER NOT NULL DEFAULT 0 CHECK (debe_cambiar_clave IN (0, 1)),
  mfa_habilitado INTEGER NOT NULL DEFAULT 0 CHECK (mfa_habilitado IN (0, 1)),
  mfa_secreto TEXT,
  creado_en TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS acudientes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  usuario_id INTEGER NOT NULL UNIQUE REFERENCES usuarios(id) ON DELETE RESTRICT,
  tipo_doc TEXT NOT NULL,
  numero_doc TEXT NOT NULL UNIQUE,
  telefono TEXT NOT NULL,
  direccion TEXT NOT NULL,
  barrio_zona TEXT NOT NULL,
  ciudad_origen TEXT NOT NULL DEFAULT 'Pereira',
  acepto_privacidad_version TEXT NOT NULL REFERENCES politicas_privacidad(version),
  creado_en TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS estudiantes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  usuario_id INTEGER UNIQUE REFERENCES usuarios(id) ON DELETE RESTRICT,
  acudiente_id INTEGER REFERENCES acudientes(id) ON DELETE RESTRICT,
  tipo_doc TEXT NOT NULL,
  numero_doc TEXT NOT NULL UNIQUE,
  nombres TEXT NOT NULL,
  apellidos TEXT NOT NULL,
  fecha_nacimiento TEXT NOT NULL,
  genero TEXT NOT NULL CHECK (genero IN ('Femenino', 'Masculino', 'No binario', 'Prefiere no decir')),
  telefono TEXT,
  direccion TEXT NOT NULL,
  barrio_zona TEXT NOT NULL,
  ciudad_origen TEXT NOT NULL DEFAULT 'Pereira',
  acepto_privacidad_version TEXT NOT NULL REFERENCES politicas_privacidad(version),
  creado_en TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK (usuario_id IS NOT NULL OR acudiente_id IS NOT NULL)
);

CREATE TABLE IF NOT EXISTS programas (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  codigo TEXT NOT NULL UNIQUE,
  nombre TEXT NOT NULL UNIQUE,
  descripcion TEXT NOT NULL,
  activo INTEGER NOT NULL DEFAULT 1 CHECK (activo IN (0, 1))
);

CREATE TABLE IF NOT EXISTS periodos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nombre TEXT NOT NULL UNIQUE,
  fecha_inicio TEXT NOT NULL,
  fecha_fin TEXT NOT NULL,
  vigente INTEGER NOT NULL DEFAULT 0 CHECK (vigente IN (0, 1)),
  max_ausencias_perdida_cupo INTEGER NOT NULL DEFAULT 3 CHECK (max_ausencias_perdida_cupo > 0)
);

CREATE TABLE IF NOT EXISTS grupos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  programa_id INTEGER NOT NULL REFERENCES programas(id) ON DELETE RESTRICT,
  periodo_id INTEGER NOT NULL REFERENCES periodos(id) ON DELETE RESTRICT,
  educador_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE RESTRICT,
  codigo TEXT NOT NULL UNIQUE,
  salon TEXT NOT NULL,
  horario_texto TEXT NOT NULL,
  edad_minima INTEGER NOT NULL CHECK (edad_minima >= 4),
  edad_maxima INTEGER NOT NULL CHECK (edad_maxima >= edad_minima),
  cupos INTEGER NOT NULL CHECK (cupos > 0),
  cupos_ocupados INTEGER NOT NULL DEFAULT 0 CHECK (cupos_ocupados >= 0 AND cupos_ocupados <= cupos),
  activo INTEGER NOT NULL DEFAULT 1 CHECK (activo IN (0, 1))
);

CREATE TABLE IF NOT EXISTS matriculas (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  estudiante_id INTEGER NOT NULL REFERENCES estudiantes(id) ON DELETE RESTRICT,
  grupo_id INTEGER NOT NULL REFERENCES grupos(id) ON DELETE RESTRICT,
  periodo_id INTEGER NOT NULL REFERENCES periodos(id) ON DELETE RESTRICT,
  solicitante_usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE RESTRICT,
  tipo_solicitante TEXT NOT NULL CHECK (tipo_solicitante IN ('adulto', 'acudiente', 'asistida')),
  estado TEXT NOT NULL DEFAULT 'activa' CHECK (estado IN ('activa', 'retirada', 'perdida_cupo', 'finalizada')),
  motivo_retiro TEXT,
  creado_en TEXT NOT NULL DEFAULT (datetime('now')),
  actualizado_en TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK (estado != 'retirada' OR (motivo_retiro IS NOT NULL AND length(trim(motivo_retiro)) > 0))
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_matricula_activa_periodo
  ON matriculas(estudiante_id, periodo_id)
  WHERE estado = 'activa';

CREATE TABLE IF NOT EXISTS sesiones (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  grupo_id INTEGER NOT NULL REFERENCES grupos(id) ON DELETE RESTRICT,
  fecha TEXT NOT NULL,
  hora_inicio TEXT NOT NULL,
  hora_fin TEXT NOT NULL,
  estado TEXT NOT NULL DEFAULT 'programada' CHECK (estado IN ('programada', 'realizada', 'cancelada')),
  motivo_cancelacion TEXT,
  recordatorio_enviado INTEGER NOT NULL DEFAULT 0 CHECK (recordatorio_enviado IN (0, 1))
);

CREATE TABLE IF NOT EXISTS asistencias (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sesion_id INTEGER NOT NULL REFERENCES sesiones(id) ON DELETE RESTRICT,
  estudiante_id INTEGER NOT NULL REFERENCES estudiantes(id) ON DELETE RESTRICT,
  estado TEXT NOT NULL CHECK (estado IN ('Presente', 'Ausente')),
  registrado_por INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE RESTRICT,
  actualizado_en TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (sesion_id, estudiante_id)
);

CREATE TABLE IF NOT EXISTS evaluaciones (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  matricula_id INTEGER NOT NULL UNIQUE REFERENCES matriculas(id) ON DELETE RESTRICT,
  estudiante_id INTEGER NOT NULL REFERENCES estudiantes(id) ON DELETE RESTRICT,
  grupo_id INTEGER NOT NULL REFERENCES grupos(id) ON DELETE RESTRICT,
  periodo_id INTEGER NOT NULL REFERENCES periodos(id) ON DELETE RESTRICT,
  educador_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE RESTRICT,
  nivel TEXT NOT NULL CHECK (nivel IN ('Bajo', 'Intermedio', 'Alto')),
  puntaje INTEGER NOT NULL CHECK (puntaje IN (1, 2, 3)),
  comentario TEXT,
  creado_en TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS observaciones (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  estudiante_id INTEGER NOT NULL REFERENCES estudiantes(id) ON DELETE RESTRICT,
  grupo_id INTEGER NOT NULL REFERENCES grupos(id) ON DELETE RESTRICT,
  educador_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE RESTRICT,
  fecha TEXT NOT NULL,
  texto TEXT NOT NULL,
  creado_en TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS outbox_notificaciones (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  evento_tipo TEXT NOT NULL,
  destinatario_correo TEXT NOT NULL,
  asunto TEXT NOT NULL,
  cuerpo TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  estado TEXT NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente', 'enviado', 'fallido')),
  reintentos INTEGER NOT NULL DEFAULT 0,
  ultimo_error TEXT,
  proximo_intento TEXT NOT NULL DEFAULT (datetime('now')),
  creado_en TEXT NOT NULL DEFAULT (datetime('now')),
  enviado_en TEXT
);

CREATE TABLE IF NOT EXISTS auditoria (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  usuario_id INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
  rol TEXT,
  accion TEXT NOT NULL,
  recurso TEXT NOT NULL,
  recurso_id TEXT,
  resultado TEXT NOT NULL CHECK (resultado IN ('EXITO', 'DENEGADO', 'ERROR')),
  detalle_json TEXT,
  ip TEXT,
  creado_en TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TRIGGER IF NOT EXISTS trg_auditoria_no_update
BEFORE UPDATE ON auditoria
BEGIN
  SELECT RAISE(ABORT, 'La tabla auditoria es estrictamente append-only (UPDATE prohibido)');
END;

CREATE TRIGGER IF NOT EXISTS trg_auditoria_no_delete
BEFORE DELETE ON auditoria
BEGIN
  SELECT RAISE(ABORT, 'La tabla auditoria es estrictamente append-only (DELETE prohibido)');
END;

CREATE TABLE IF NOT EXISTS migracion_staging (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  lote_id TEXT NOT NULL,
  fila_numero INTEGER NOT NULL,
  periodo_origen TEXT NOT NULL,
  procedencia TEXT NOT NULL,
  datos_crudos_json TEXT NOT NULL,
  estado TEXT NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente', 'valido', 'error', 'conciliado')),
  errores_json TEXT,
  creado_en TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (lote_id, fila_numero)
);