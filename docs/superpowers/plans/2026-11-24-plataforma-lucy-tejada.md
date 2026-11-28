# Plataforma Lucy Tejada Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Prototipo web que corre (`npm install` + `npm start`) con gestión académica y gestión de escenarios (alquiler/reserva y mantenimiento) del Centro Cultural Lucy Tejada.

**Architecture:** Monorepo npm workspaces. `api/` = Express + SQLite, capas rutas → servicios → db, permisos por rol en el servidor. `web/` = React + Vite consumiendo `/api`. Se construye por releases: 1.0 académico, 1.1 administración, 1.2 escenarios.

**Tech Stack:** Node 24, Express 4, better-sqlite3, jsonwebtoken, bcryptjs, zod, multer, Vitest + Supertest (api); React 18, React Router 6, Vite, Recharts (web).

**Spec:** `docs/superpowers/specs/2026-11-24-plataforma-lucy-tejada-design.md` (fuente de verdad: `Visión y Alcance.pdf`).

## Global Constraints

- UI y mensajes de error en **español**; código de dominio con nombres en español (`matriculas`, `escenarios`).
- Roles (strings exactos): `admin`, `administrativo`, `educador`, `estudiante`, `solicitante_escenario`, `resp_escenarios`, `solicitante_mantenimiento`, `resp_mantenimiento`.
- Estados exactos. Solicitud de escenario: `Pendiente`, `En revisión`, `Aprobada`, `Rechazada`, `Finalizada`. Mantenimiento: `Pendiente`, `En revisión`, `Asignada/Remitida`, `En proceso`, `Finalizada`.
- Fechas/horas: strings locales sin zona `YYYY-MM-DDTHH:mm`. Periodos `[inicio, fin)`: `fin` igual al `inicio` de otro **no** se superpone.
- Errores JSON: `{ "error": { "code": string, "message": string } }`. 400 validación, 401 sin sesión, 403 rol/propiedad, 404, 409 conflicto (cupo, solapamiento, duplicado).
- Contraseñas: bcrypt (`bcryptjs`, costo 10). Política: ≥8 caracteres, 1 mayúscula, 1 número, 1 carácter especial. JWT expira en 8 h. Clave temporal solo se devuelve una vez en la respuesta de creación.
- Cada ruta declara `requireRole(...)`; el frontend solo oculta menús. Logins exitosos/fallidos y cambios relevantes van a `auditoria`.
- Fuera de alcance: pagos, facturación, contratos, integraciones, MFA, correo real, app móvil, IA. Pagos/contratos solo como referencia de texto.
- Puertos: api 3001; web dev 5173 con proxy `/api` → 3001. En producción la api sirve `web/dist` si existe.
- Commits frecuentes en Git dentro de `plataforma-lucy-tejada/`.

## Review Focus

1. Reserva que toca el borde de otra (`fin_a == inicio_b`) se aprueba; parcial, contenida o idéntica da 409 (Task 14).
2. Matricular con cupo lleno o repetir la misma matrícula (doble clic) da 409 sin crear fila (Task 6).
3. Un educador no lee ni escribe asistencia de grupos ajenos; un estudiante, solicitante o resp. no ve datos de otro usuario por cambiar el id en la URL (Tasks 7, 8, 14, 15).
4. Fechas inválidas, `fin <= inicio` o en el pasado, y JSON malformado dan 400, no 500 (Tasks 8, 14, 15).
5. Reportes CSV con comas, comillas, tildes y celdas que empiezan con `=`, `+`, `-`, `@` salen escapados (Task 12).

---

### Task 1: Esqueleto del monorepo, base de datos y esquema

**Files:**
- Create: `package.json` (raíz, workspaces `api`, `web`; scripts `install:all`, `dev`, `start`, `seed`, `test`), `.gitignore`, `README.md`, `api/package.json`, `api/src/db/schema.sql`, `api/src/db/index.js`, `api/src/app.js`, `api/src/server.js`, `api/tests/helpers.js`, `api/tests/health.test.js`

**Interfaces:**
- Produces: `openDb(path = ':memory:'): Database` (aplica `schema.sql`, `PRAGMA foreign_keys=ON`); `createApp(db): Express` (monta `/api/health`, parser JSON, manejador de errores que devuelve el formato de error); `class HttpError(status, code, message)` en `api/src/errors.js`; `makeTestApp(): { app, db }` en `tests/helpers.js`.
- `schema.sql` contiene **todas** las tablas del spec §7 (`usuarios`, `estudiantes`, `educadores`, `programas`, `grupos`, `matriculas`, `asistencias`, `indicadores`, `evaluaciones`, `escenarios`, `solicitudes_escenario`, `reservas`, `bienes`, `mantenimientos`, `mantenimiento_eventos`, `auditoria`) con FKs, `UNIQUE(estudiante_id, grupo_id)` en matrículas, `UNIQUE(grupo_id, estudiante_id, fecha)` en asistencias, e índices en FKs y fechas. Incluye un **trigger** `reservas_no_solapadas` (BEFORE INSERT en `reservas`, `RAISE(ABORT,'solapamiento')` si existe otra `Aprobada` del mismo escenario con `inicio < NEW.fin AND fin > NEW.inicio`).

- [ ] **Step 1:** Crear la estructura, `git init`, dependencias de `api` (`express better-sqlite3 jsonwebtoken bcryptjs zod multer cors` + dev `vitest supertest`).
- [ ] **Step 2: Test que falla** `health.test.js`: `GET /api/health` → 200 `{ok:true}`; ruta inexistente → 404 con formato de error; un `INSERT` directo de dos reservas `Aprobada` solapadas en el mismo escenario lanza error del trigger, y una que solo toca el borde no.
- [ ] **Step 3:** Run `npm test -w api` → FAIL.
- [ ] **Step 4:** Implementar los archivos de arriba. Si `better-sqlite3` no instala en Windows, usar `node:sqlite` (`DatabaseSync`) con la misma interfaz síncrona y anotarlo en el README.
- [ ] **Step 5:** Run `npm test -w api` → PASS. `npm start` arranca y `curl localhost:3001/api/health` responde.
- [ ] **Step 6:** Commit `chore: esqueleto, esquema sqlite y trigger de solapamiento`.

### Task 2: Autenticación, roles y auditoría de acceso (CAR-01, CAR-25)

**Files:**
- Create: `api/src/middleware/auth.js`, `api/src/services/passwords.js`, `api/src/services/auditoria.js`, `api/src/routes/auth.js`, `api/tests/auth.test.js`
- Modify: `api/src/app.js`, `api/tests/helpers.js`

**Interfaces:**
- Produces: `requireAuth` (pone `req.user = {id, rol, nombre}`), `requireRole(...roles)`; `hashPassword(plain): Promise<string>`, `verifyPassword(plain, hash)`, `validarPolitica(plain): string | null` (mensaje de error o null), `generarClaveTemporal(): string` (cumple la política); `registrarAuditoria(db, {usuarioId, accion, entidad, entidadId, detalle})`; en helpers `crearUsuario(db, {rol, correo?, clave?}) → usuario` y `agenteComo(app, db, rol): supertest agent con token`.
- Rutas: `POST /api/auth/login {correo, clave}` → `{token, usuario:{id,nombre,rol,debeCambiarClave}}`; `POST /api/auth/cambiar-clave {claveActual, claveNueva}` (requireAuth); `GET /api/auth/yo`.

- [ ] **Step 1: Tests que fallan:** login correcto devuelve token; clave errónea → 401 y queda fila `auditoria` con acción `login_fallido`; usuario `activo=0` → 401; sin token → 401; rol equivocado → 403; `validarPolitica('abc')` ≠ null y `validarPolitica('Abcdef1!')` = null; cambiar clave con política débil → 400, con válida pone `debe_cambiar_clave=0`; token vencido → 401.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implementar. **Step 4:** Run → PASS. **Step 5:** Commit `feat: autenticación jwt, roles y auditoría de login`.

### Task 3: Usuarios y autoregistro (CAR-01)

**Files:**
- Create: `api/src/routes/usuarios.js`, `api/tests/usuarios.test.js`
- Modify: `api/src/app.js`

**Interfaces:**
- Rutas: `GET/POST /api/usuarios`, `PATCH /api/usuarios/:id` (solo `admin`; crear devuelve `{usuario, claveTemporal}` con `debe_cambiar_clave=1`); `POST /api/auth/registro {nombre, correo, clave}` público, **crea siempre rol `solicitante_escenario`** (ignora cualquier `rol` enviado).

- [ ] **Step 1: Tests que fallan:** no-admin → 403; crear usuario devuelve clave temporal válida; correo repetido → 409; registro público con `rol:'admin'` en el body crea `solicitante_escenario`; desactivar usuario impide login.
- [ ] **Step 2–4:** FAIL → implementar → PASS. **Step 5:** Commit `feat: gestión de usuarios y registro de solicitantes`.

### Task 4: Estudiantes y educadores (CAR-02)

**Files:**
- Create: `api/src/routes/estudiantes.js`, `api/src/routes/educadores.js`, `api/tests/estudiantes.test.js`
- Modify: `api/src/app.js`

**Interfaces:**
- Rutas (roles `administrativo`, `admin`): `POST /api/estudiantes` crea usuario (rol `estudiante`) + perfil con campos del spec (documento, fecha_nacimiento, género, teléfono, dirección, barrio, ciudad_origen) y devuelve `{estudiante, claveTemporal}`; `GET /api/estudiantes?programaId&grupoId&barrio&ciudad&genero&q`; `GET/PATCH /api/estudiantes/:id`. `POST/GET /api/educadores` análogo (devuelve clave temporal).
- Documento único; la UI "Registrar y matricular" llamará estudiantes y luego matrículas.

- [ ] **Step 1: Tests que fallan:** alta válida → 201 con clave temporal y `debe_cambiar_clave=1`; documento repetido → 409; campos faltantes → 400; rol `estudiante` → 403; filtro por `genero` y `q` devuelve solo coincidencias.
- [ ] **Step 2–4:** FAIL → implementar → PASS. **Step 5:** Commit `feat: registro de estudiantes y educadores`.

### Task 5: Programas y grupos (CAR-03)

**Files:**
- Create: `api/src/routes/programas.js`, `api/src/routes/grupos.js`, `api/tests/grupos.test.js`
- Modify: `api/src/app.js`

**Interfaces:**
- Rutas: `GET/POST/PATCH /api/programas`; `GET/POST/PATCH /api/grupos` (campos: `programa_id, nombre, educador_id, cupo>0, horario, salon, periodo`). Escritura solo `administrativo`/`admin`; lectura de autenticados. `GET /api/grupos` incluye `cupoOcupado`, `educadorNombre`, `programaNombre`.

- [ ] **Step 1: Tests que fallan:** crear grupo con `cupo:0` → 400; educador inexistente → 400; listado incluye `cupoOcupado`; PATCH `cupo` menor que ocupados → 409.
- [ ] **Step 2–4:** FAIL → implementar → PASS. **Step 5:** Commit `feat: programas y grupos`.

### Task 6: Matrículas con verificación de cupo (CAR-04)

**Files:**
- Create: `api/src/services/matriculas.js`, `api/src/routes/matriculas.js`, `api/tests/matriculas.test.js`
- Modify: `api/src/app.js`

**Interfaces:**
- Produces: `matricular(db, {estudianteId, grupoId}): Matricula` — transacción que cuenta matrículas `Activa` del grupo, lanza `HttpError(409,'CUPO_LLENO')` o `HttpError(409,'MATRICULA_DUPLICADA')`. `POST /api/matriculas`, `DELETE /api/matriculas/:id` (marca `Retirada` y libera cupo), `GET /api/matriculas?grupoId`. Roles `administrativo`/`admin`.

- [ ] **Step 1: Tests que fallan:** matricula con cupo → 201; con `cupo=1` la segunda persona → 409 `CUPO_LLENO` y el conteo sigue en 1; la misma persona dos veces → 409 `MATRICULA_DUPLICADA` y una sola fila; retirar libera cupo y permite otra matrícula; estudiante o grupo inexistente → 404.
- [ ] **Step 2–4:** FAIL → implementar → PASS. **Step 5:** Commit `feat: matrícula con cupo y sin duplicados`.

### Task 7: Consulta académica del estudiante y grupos del educador (CAR-05, CAR-06)

**Files:**
- Create: `api/src/routes/mi.js`, `api/tests/mi.test.js`
- Modify: `api/src/app.js`

**Interfaces:**
- Rutas: `GET /api/mi/academico` (rol `estudiante`): matrículas activas con programa, grupo, educador, horario, salón y evaluaciones recientes; `PATCH /api/mi/perfil` (teléfono, dirección, barrio; **no** documento ni rol). `GET /api/mi/grupos` (rol `educador`): grupos asignados con programa; `GET /api/grupos/:id/estudiantes` (educador dueño o `administrativo`/`admin`).

- [ ] **Step 1: Tests que fallan:** estudiante A solo ve sus matrículas, nunca las de B; educador ve solo sus grupos; educador pidiendo estudiantes de un grupo ajeno → 403; PATCH perfil con `documento` o `rol` en el body no los cambia.
- [ ] **Step 2–4:** FAIL → implementar → PASS. **Step 5:** Commit `feat: consulta del estudiante y grupos del educador`.

### Task 8: Asistencia y evaluaciones cualitativas (CAR-07, CAR-08)

**Files:**
- Create: `api/src/routes/asistencia.js`, `api/src/routes/evaluaciones.js`, `api/tests/asistencia.test.js`, `api/tests/evaluaciones.test.js`
- Modify: `api/src/app.js`

**Interfaces:**
- Rutas (rol `educador`, dueño del grupo): `PUT /api/grupos/:id/asistencia {fecha:'YYYY-MM-DD', registros:[{estudianteId, estado:'presente'|'ausente'|'excusa'}]}` (upsert por día); `GET /api/grupos/:id/asistencia?desde&hasta`; `GET /api/indicadores`; `POST /api/matriculas/:id/evaluaciones {indicadorId, valoracion:'Inicial'|'En proceso'|'Logrado'|'Destacado', comentario?}`; `GET /api/matriculas/:id/evaluaciones`.

- [ ] **Step 1: Tests que fallan:** educador registra y re-registra la misma fecha sin duplicar filas; grupo ajeno → 403; estudiante no matriculado en el grupo → 400; fecha `2026-13-45` → 400; valoración fuera de la escala → 400; evaluar matrícula de grupo ajeno → 403.
- [ ] **Step 2–4:** FAIL → implementar → PASS. **Step 5:** Commit `feat: asistencia y evaluaciones cualitativas`.

### Task 9: Base del frontend (Vite, sesión, navegación por rol)

**Files:**
- Create: `web/package.json`, `web/vite.config.js` (proxy `/api`), `web/index.html`, `web/src/main.jsx`, `web/src/api/client.js`, `web/src/auth/AuthContext.jsx`, `web/src/auth/RequireRole.jsx`, `web/src/components/Layout.jsx`, `web/src/pages/Login.jsx`, `web/src/pages/CambiarClave.jsx`, `web/src/styles.css`, `web/src/auth/RequireRole.test.jsx`

**Interfaces:**
- Produces: `api(path, {method, body}): Promise<json>` (agrega JWT, lanza `Error` con `message` del servidor); `useAuth(): {usuario, login, logout}`; `<RequireRole roles={[...]}>`; `menuPorRol: Record<rol, {ruta, etiqueta}[]>` en `Layout.jsx`. Si `debeCambiarClave`, toda ruta redirige a `/cambiar-clave`.
- Accesibilidad base: `<label>` en todo input, foco visible, contraste AA, `lang="es"`, layout responsive (menú colapsable en móvil).

- [ ] **Step 1: Test que falla** (Vitest + Testing Library): `RequireRole` muestra el hijo con rol permitido, redirige a `/login` sin sesión y muestra "Acceso denegado" con rol no permitido.
- [ ] **Step 2–4:** FAIL → implementar → PASS; `npm run build -w web` termina sin errores.
- [ ] **Step 5:** Commit `feat: shell del frontend, login y navegación por rol`.

### Task 10: Pantallas de Release 1.0

**Files:**
- Create en `web/src/pages/`: `Estudiantes.jsx`, `EstudianteForm.jsx` (con "Registrar y matricular" y muestra de clave temporal una sola vez), `Programas.jsx`, `Grupos.jsx`, `Matriculas.jsx`, `MiAcademico.jsx`, `MisGrupos.jsx`, `GrupoDetalle.jsx` (toma de asistencia + evaluación)
- Modify: `web/src/main.jsx` (rutas)

**Interfaces:** consume los endpoints de Tasks 4–8; mensajes 409 del servidor se muestran tal cual.

- [ ] **Step 1:** Implementar las pantallas y rutas con `RequireRole`.
- [ ] **Step 2:** Run `npm run build -w web` → éxito.
- [ ] **Step 3: Verificación manual** (tras Task 11 con seed): iniciar sesión como `administrativo`, registrar y matricular un estudiante, ver cupo lleno rechazado; como `educador`, tomar asistencia y evaluar; como `estudiante`, ver su información.
- [ ] **Step 4:** Commit `feat: pantallas del release 1.0`.

### Task 11: Seed académico y usuarios de demostración

**Files:**
- Create: `api/src/db/seed.js`, `api/src/db/seed-data/academico.js`; Modify: `README.md`, `package.json` (`seed`)

**Interfaces:**
- Produces: `sembrar(db): void` idempotente (borra y recrea). Datos del spec §10: 7 programas, ~12 grupos, 6 educadores, ~40 estudiantes, asistencia y evaluaciones de varias semanas, 4 indicadores (Compromiso, Técnica, Participación, Progreso), **un usuario por cada uno de los 8 roles** (`admin@lucytejada.test`, etc.). Contraseñas de prueba documentadas **solo** en `README.md`.

- [ ] **Step 1: Test que falla** `api/tests/seed.test.js`: tras `sembrar`, hay 7 programas, ≥1 usuario por rol y todo usuario del seed puede iniciar sesión; ejecutar `sembrar` dos veces no duplica.
- [ ] **Step 2–4:** FAIL → implementar → PASS. **Step 5:** Commit `feat: datos de demostración académicos`.

### Task 12: Filtros, reportes, CSV y dashboard (CAR-09, CAR-10, CAR-11)

**Files:**
- Create: `api/src/services/csv.js`, `api/src/routes/reportes.js`, `api/src/routes/dashboard.js`, `api/tests/csv.test.js`, `api/tests/reportes.test.js`
- Modify: `api/src/app.js`

**Interfaces:**
- Produces: `toCsv(columnas: string[], filas: object[]): string` (comillas dobles escapadas, separador `,`, BOM UTF-8, y prefijo `'` en celdas que empiecen por `= + - @`). Rutas (roles `administrativo`, `admin`): `GET /api/reportes/estudiantes.csv?<filtros de Task 4>`, `GET /api/reportes/asistencia.csv?grupoId`; `GET /api/dashboard` → `{matriculasPorPrograma, matriculasPorGrupo, matriculasPorGenero, asistenciaPromedioPorGrupo, evaluacionesPorNivel, programas:{estudiantes, educadores, gruposActivos}}`.

- [ ] **Step 1: Tests que fallan:** `toCsv` con `"Ana, \"La Flaca\""` queda entre comillas con comillas duplicadas; celda `=CMD()` sale como `'=CMD()`; tildes y ñ se conservan; dashboard con datos sembrados suma igual que un conteo directo; rol `educador` → 403.
- [ ] **Step 2–4:** FAIL → implementar → PASS. **Step 5:** Commit `feat: reportes csv y dashboard`.

### Task 13: Auditoría consultable y perfil (CAR-25, CAR-26) + pantallas del Release 1.1

**Files:**
- Create: `api/src/routes/auditoria.js`, `api/tests/auditoria.test.js`; `web/src/pages/Reportes.jsx`, `Dashboard.jsx` (Recharts), `Perfil.jsx`, `Auditoria.jsx`
- Modify: `api/src/app.js`, `web/src/main.jsx`; registrar auditoría en altas/ediciones/matrículas/aprobaciones

**Interfaces:**
- Rutas: `GET /api/auditoria?usuarioId&accion&desde&hasta` (solo `admin`); `GET/PATCH /api/perfil` (cualquier rol autenticado; campos permitidos: nombre, teléfono; correo no).

- [ ] **Step 1: Tests que fallan:** crear una matrícula deja fila de auditoría con usuario, entidad y fecha; `GET /api/auditoria` por no-admin → 403; PATCH perfil ignora `rol`.
- [ ] **Step 2–4:** FAIL → implementar API → PASS; implementar pantallas y `npm run build -w web` → éxito.
- [ ] **Step 5:** Commit `feat: release 1.1 administración, dashboard y auditoría`.

### Task 14: Escenarios, disponibilidad, solicitudes y reservas (CAR-12 a CAR-18)

**Files:**
- Create: `api/src/services/reservas.js`, `api/src/routes/escenarios.js`, `api/src/routes/solicitudes-escenario.js`, `api/tests/escenarios.test.js`, `api/tests/solapamiento.test.js`
- Modify: `api/src/app.js`

**Interfaces:**
- Produces: `hayConflicto(db, escenarioId, inicio, fin, excluirReservaId?): boolean`; `aprobarSolicitud(db, solicitudId, usuarioId): Reserva` (transacción `BEGIN IMMEDIATE`: verifica estado, conflicto, inserta reserva `Aprobada`, pone solicitud `Aprobada`; conflicto → `HttpError(409,'SOLAPAMIENTO')`).
- Rutas: `GET/POST/PATCH /api/escenarios` (escritura `resp_escenarios`/`admin`; `tarifa_referencia` informativa); `GET /api/escenarios/:id/disponibilidad?fecha=YYYY-MM-DD` → franjas ocupadas del día; `POST /api/solicitudes-escenario {escenarioId, inicio, fin, motivo, referenciaSoporte?}` (rol `solicitante_escenario`); `GET /api/solicitudes-escenario` (solicitante: solo las suyas; `resp_escenarios`/`admin`: todas); `POST /:id/revisar`, `/aprobar`, `/rechazar {observacion}` (rol `resp_escenarios`), `/finalizar`.

- [ ] **Step 1: Tests que fallan** (`solapamiento.test.js`, con escenario E y reserva aprobada 10:00–12:00): solicitud 12:00–14:00 se aprueba (borde); 11:00–13:00 → 409 `SOLAPAMIENTO`; 10:30–11:30 (contenida) → 409; 09:00–13:00 (envuelve) → 409; 10:00–12:00 (idéntica) → 409; mismo horario en **otro** escenario se aprueba; dos aprobaciones seguidas de solicitudes pendientes solapadas: la segunda falla y la primera queda intacta; rechazar sin observación → 400; `fin <= inicio` → 400; inicio en el pasado → 400; fechas no ISO → 400; solicitante A pidiendo `GET` de solicitud de B → 403/404; disponibilidad solo muestra franjas `Aprobada`.
- [ ] **Step 2–4:** FAIL → implementar → PASS. **Step 5:** Commit `feat: escenarios, solicitudes y reservas sin solapamiento`.

### Task 15: Mantenimiento preventivo y correctivo (CAR-19 a CAR-24)

**Files:**
- Create: `api/src/services/mantenimiento.js`, `api/src/routes/mantenimiento.js`, `api/tests/mantenimiento.test.js`
- Modify: `api/src/app.js`; carpeta `api/uploads/` en `.gitignore`

**Interfaces:**
- Produces: `TRANSICIONES: Record<string, string[]>` (`Pendiente→['En revisión']`, `En revisión→['Asignada/Remitida']`, `Asignada/Remitida→['En proceso']`, `En proceso→['Finalizada']`); `cambiarEstado(db, id, nuevoEstado, usuarioId, {descripcion?, evidencia?})` agrega fila en `mantenimiento_eventos` y lanza `HttpError(409,'TRANSICION_INVALIDA')`.
- Rutas: `POST /api/mantenimientos {escenarioId?|bienId?, descripcion, tipo?}` (`solicitante_mantenimiento`, `resp_mantenimiento`); `GET /api/mantenimientos` (solicitante: solo los suyos); `POST /:id/clasificar {tipo:'preventivo'|'correctivo'}`; `POST /:id/asignar {responsableId}` o `/:id/remitir {remitidoA}` (solo guarda texto, sin integración); `POST /:id/estado {estado, descripcion?, evidencia?}` (multipart opcional con `multer`, máx 5 MB, solo imagen/PDF); `GET /api/escenarios/:id/mantenimientos` y `GET /api/bienes/:id/mantenimientos` (historial con eventos). Finalizar exige `descripcion`.

- [ ] **Step 1: Tests que fallan:** flujo completo Pendiente → Finalizada deja 5 eventos en el historial; saltar de `Pendiente` a `En proceso` → 409; finalizar sin descripción → 400; remitir guarda `remitido_a` y estado `Asignada/Remitida`; solicitante ve solo los suyos; archivo `.exe` → 400; sin `escenarioId` ni `bienId` → 400.
- [ ] **Step 2–4:** FAIL → implementar → PASS. **Step 5:** Commit `feat: mantenimiento con estados, remisión e historial`.

### Task 16: Pantallas del Release 1.2

**Files:**
- Create en `web/src/pages/`: `Escenarios.jsx`, `Disponibilidad.jsx`, `NuevaSolicitud.jsx`, `MisSolicitudes.jsx`, `BandejaSolicitudes.jsx`, `Mantenimientos.jsx`, `MantenimientoDetalle.jsx` (clasificar, asignar/remitir, cambiar estado, evidencia, historial), `NuevoMantenimiento.jsx`
- Modify: `web/src/main.jsx`, `menuPorRol`

**Interfaces:** consume Tasks 14–15; el conflicto 409 `SOLAPAMIENTO` se muestra con el mensaje del servidor al aprobar.

- [ ] **Step 1:** Implementar pantallas y rutas por rol. **Step 2:** `npm run build -w web` → éxito.
- [ ] **Step 3: Verificación manual** (con seed de Task 17): solicitante crea solicitud y ve su estado; `resp_escenarios` aprueba una y la segunda en conflicto muestra el error; `resp_mantenimiento` lleva un mantenimiento hasta Finalizada y se ve el historial.
- [ ] **Step 4:** Commit `feat: pantallas del release 1.2`.

### Task 17: Seed de escenarios y mantenimiento

**Files:**
- Create: `api/src/db/seed-data/escenarios.js`; Modify: `api/src/db/seed.js`, `api/tests/seed.test.js`

**Interfaces:** `sembrar` también crea: escenarios (Auditorio Lucy Tejada, Teatro Municipal Santiago Londoño, Salón de la Ciudadanía, Expo-rampa, 2 salones de eventos) con capacidad y tarifa de referencia; bienes; 1 reserva aprobada con una solicitud pendiente en conflicto (para la demo); mantenimientos preventivos del manual (ascensores Lucy Tejada, plantas eléctricas, motobombas, alarma contra incendios, sillería, luminarias) en distintos estados con historial.

- [ ] **Step 1: Test que falla:** tras `sembrar` hay ≥6 escenarios, ≥6 mantenimientos en ≥3 estados distintos y `aprobarSolicitud` sobre la solicitud en conflicto lanza `SOLAPAMIENTO`.
- [ ] **Step 2–4:** FAIL → implementar → PASS. **Step 5:** Commit `feat: datos de demostración de escenarios`.

### Task 18: Prueba de humo de los 20 criterios, accesibilidad y entrega

**Files:**
- Create: `api/tests/aceptacion.test.js` (un `it` por criterio 1–20 de §6.1, nombrado `criterio 01 …`), `docs/GUION-DEMO.md`; Modify: `README.md`

**Interfaces:** ninguno nuevo; ejercita la API con los usuarios del seed.

- [ ] **Step 1:** Escribir los 20 `it` (login por rol y restricciones; registrar/consultar estudiantes, programas, grupos; matrícula; educador consulta grupos, asistencia y evaluación; estudiante consulta; admin filtra y ve dashboard; escenarios, disponibilidad, solicitud, aprobar/rechazar, estado, no superposición; mantenimiento: solicitar, clasificar, asignar/remitir, estados, evidencia, historial).
- [ ] **Step 2:** Run `npm test` en la raíz → todo en verde; si alguno falla, corregir el código del criterio, no el test.
- [ ] **Step 3: Revisión manual en Chrome y Edge**, a 375 px y escritorio: navegación con teclado, etiquetas en formularios, contraste, sin scroll horizontal. Anotar hallazgos corregidos.
- [ ] **Step 4:** `README.md` con requisitos, `npm run install:all`, `npm run seed`, `npm start`, usuarios de prueba y recomendaciones para producción (MFA, SSL, respaldos, staging). `GUION-DEMO.md` con el recorrido por los 8 roles.
- [ ] **Step 5:** Commit `docs: aceptación, guion de demo y README`.
