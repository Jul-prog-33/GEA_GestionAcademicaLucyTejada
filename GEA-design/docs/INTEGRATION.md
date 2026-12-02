# Contrato de integración frontend → backend

## Regla fundamental

El código entregado es una implementación visual ejecutable. Los datos de `data.js` y las cifras incrustadas en pantallas son modelos ilustrativos, no respuestas reales ni datos institucionales. Los botones de demostración no persisten información. El parámetro opcional `adapter` de `App` solo es un punto de entrada para mutaciones: **no activar ese parámetro sin reemplazar simultáneamente todos los datos y controles de demostración**. Codex deberá convertir cada pantalla a datos de servidor, conectar sus estados locales y validar sus flujos. No debe reescribir el estilo visual.

Fuente de contratos: OpenAPI actualizado de `desarrollo/backend-final`; `src/api-contract.js` diferencia rutas verificadas en el commit `71d6850` de las propuestas en la corrección que se ejecutaba. Usar `web/src/api/client.js`, `AuthContext.jsx` y `RequireRole.jsx` del proyecto como base. Mantener el backend independiente. Las rutas en la tabla tienen prefijo `/api` implícito. Las rutas nuevas marcadas * requieren confirmar su nomenclatura y contrato final; si faltan, reportar el bloqueo, no simular su éxito ni crear reglas por cuenta propia.

## 1. Integración del shell

- Copiar `src` bajo `web/src/design` o integrar los componentes en `web/src` sin tocar los archivos del backend. Usar una sola entrada React y un solo BrowserRouter. Mantener las rutas públicas del producto y proteger las privadas. Los prefijos de rol del prototipo pueden ser reemplazados por rutas normales y menús dependientes de `usuario.rol`; nunca autorizar por un segmento URL.
- Derivar identidad, nombre y permisos del usuario autenticado. Eliminar `people`, `demo-role`, `demo-access`, `demo-label` y toda navegación de demo en producción. Usar `apiFetch` con Bearer y sesión persistente del backend. Cerrar sesión por endpoint y limpiar el estado en 401. Mantener la exigencia de cambio de clave y MFA.
- Para cada vista, modelar `loading`, `error`, `empty`, `data` y mutaciones `pending`; abortar solicitudes obsoletas al cambiar de filtros. El backend es fuente de verdad para permisos, validaciones y resultados.
- En selects usar `{ value: String(id), label: nombre }` obtenido de API. El nombre visible NO es el ID enviado. Formularios envían identificadores y números tipados, no etiquetas. Nunca mostrar al usuario un campo de ID de base de datos. No usar el índice de una fila como ID. Conservar IDs en modelos de vista aunque no se muestren. En tablas, aplicar búsqueda, filtros y paginación de servidor y no filtrar únicamente la primera página.

## 2. Mapa por pantalla

| Pantalla / referencia | Lectura y mutaciones | Reglas de conexión |
|---|---|---|
| Login / 01 | POST `/auth/login`; POST `/auth/logout` | Si `mfaRequerido`, mantener desafío en memoria y mostrar 06/07; si devuelve token, usar AuthContext. |
| Registro / 02 | GET `/privacidad/vigente`; POST `/auth/registro` | Cargar versión real y aceptación explícita. Validar rol, fecha, identidad, género según esquema. |
| Recuperación y clave / 03–05,09 | POST `/auth/recuperar`, `/auth/restablecer`, `/auth/activar`, `/auth/cambiar-clave` | Distinguir registro público (activación) de invitación asistida con clave nueva. Mostrar campos según contrato final. Token de un uso; conservar credencial solo en memoria. |
| MFA / 06–08 | POST `/auth/mfa/verificar`, `/auth/mfa/recuperar` | Usar `mfaToken` real; configurar con URI del servidor; presentar secreto/QR real y códigos de recuperación si existen. Mostrar una vez y permitir copiar/guardar. No mostrar datos del desafío en logs. |
| Administración y Dirección / 10,22 | GET `/dashboard` con periodoId, programaId, grupoId, genero, barrioZona, ciudadOrigen, estado | Mapear `matricula`, `distribucionGeografica`, `asistencia`, `desempeno`, `programas`, `permanencia`. Mantener denominadores del backend y distinguir ocupación física de participantes filtrados. |
| Estudiantes / 11,42 | GET/POST `/estudiantes`; GET/PATCH `/estudiantes/:id`; POST `/estudiantes/:id/mayoria-edad` | Alta asistida, distinguir adulto/menor; mostrar solo campos aplicables; elegir acudiente desde catálogo autorizado. Detalle, edición, desactivación y mayoría de edad con confirmación. |
| Acudientes / 12,43 | GET/POST `/acudientes`; GET/PATCH `/acudientes/:id` | Alta, edición y desactivación con dependencias; relación con menores. |
| Educadores / 13,44 | GET/POST `/educadores`; GET/PATCH `/educadores/:id` | Editar datos permitidos; gestión de estado según permiso y endpoint final. |
| Matrículas / 14,45,55 | GET `/matriculas`*, GET `/matriculas/:id`*, POST `/matriculas`; POST `/matriculas/:id/retirar` | Elegir estudiante y grupo reales; consultar oferta, cupos y elegibilidad; mostrar detalle y retiro. Administrador puede registrar excepción auditada. |
| Programas / 15,47 | GET/POST `/programas`; PATCH `/programas/:id` | Crear, editar, desactivar con confirmación; respetar histórico. |
| Grupos / 16,19,25,46 | GET/POST `/grupos`; GET/PATCH `/grupos/:id`; GET `/grupos/:id/matriculas`; GET `/grupos/:id/estudiantes`* | Mapear horarios estructurados, edad, cupos, salón. Los educadores solo ven sus grupos y no editan la oferta. No aplicar restricciones de simultaneidad entre salones distintos. |
| Periodos / 17,48 | GET/POST `/periodos`; PATCH `/periodos/:id`; POST `/periodos/:id/activar` y `/cerrar` | Acciones por estado, confirmación de cierre y validación de ventana. |
| Salones / 18,49 | GET/POST `/salones`; PATCH `/salones/:id` | Catálogo de espacios académicos; edición y desactivación con dependencias. |
| Reportes / 20,23 | GET `/reportes/trabajos`; POST `/reportes/trabajos`; GET `/reportes/trabajos/:id`; GET `/reportes/trabajos/:id/archivo` | Consultar estado con polling moderado (1–2 s, cancelable); mostrar error y descargar blob autorizado. Tipo/scope según contrato nuevo. Dirección solo agregados, sin datos individuales. |
| Migración / 21,58 | GET `/migracion/lotes`; POST multipart `/migracion/staging`; GET `/migracion/lotes/:id/errores`; PATCH `/migracion/lotes/:id`; POST `/migracion/conciliar/:id`; reconciliación de identidad* | Cargar, listar y editar errores por fila; confirmar conciliación TI; buscar y resolver vínculos históricos con datos reales. No usar los ejemplos de errores como registros. |
| Inicio docente / 24 | GET `/grupos`, GET `/sesiones/grupo/:grupoId`, GET `/grupos/:id/matriculas` | Derivar resumen de recursos asignados; no usar agregados globales. |
| Sesiones / 26,52–54 | GET `/sesiones/grupo/:grupoId`; POST `/sesiones`; PATCH `/sesiones/:id/reprogramar`; PATCH `/sesiones/:id/cancelar` | Identificar grupo y sesión desde el contexto, cargar estados, validar temporalidad, mostrar conflictos por salón. |
| Asistencia / 27 | GET `/asistencia/sesion/:id`*; POST `/asistencia/sesion/:id` | Usar listado elegible de esa sesión, conservar pendientes, enviar `registros` con ID y estado. No enviar Sin registrar. Mostrar `perdidasCupo` si existe. |
| Evaluación / 28 | GET `/evaluaciones/matricula/:id`*; GET `/evaluaciones/matricula/:id/historial`*; POST `/evaluaciones` | Elegir matrícula activa/elegible y mostrar valoración anterior. Enviar `matriculaId`, `nivel`, `comentario`. |
| Observaciones / 29,56 | GET `/observaciones/grupo/:id`*; POST `/observaciones` | Seleccionar estudiante del grupo; guardar texto y fecha real; listado con paginación. |
| Inicio estudiante/acudiente / 30,33 | GET `/mi/estudiantes`; GET `/mi/hoja-vida/:id`; oferta | Resumen solo de propios/vinculados. Próximas sesiones: usar API autorizada que provea el backend definitivo, no consultar endpoints de educador con otro rol. Si no existe, reportar la brecha. |
| Oferta / 31 | GET `/programas`, `/grupos`, `/periodos`; POST `/matriculas` | Seleccionar propio/vinculado. No ofrecer grupo lleno o no elegible como matriculable. |
| Hoja de vida / 32,35 | GET `/mi/hoja-vida/:estudianteId` | Mapear matrículas, asistencia, evaluaciones, observaciones e histórico. Selector de menores reales. |
| Menores / 34,50 | GET `/mi/estudiantes`; POST `/mi/estudiantes`*; PATCH `/mi/estudiantes/:id`* | Consentimiento por menor, datos limitados, ID del acudiente derivado por servidor. |
| Inicio TI / 36 | GET `/usuarios`, `/auditoria`*, `/notificaciones`*, `/ready` | No inventar estado de servicios; usar endpoints reales disponibles. |
| Usuarios / 37,51 | GET/POST `/usuarios`; PATCH `/usuarios/:id` | Crear invitaciones, rol, activar/desactivar, reset MFA con confirmación y error de última cuenta. |
| Auditoría / 38 | GET `/auditoria`* | Solo TI. Filtros por actor, acción, recurso, resultado y fechas. Solo lectura. |
| Notificaciones / 39 | GET `/notificaciones`* | Solo TI. Metadata segura, sin cuerpo ni credenciales; filtros de eventos/estado. |
| Privacidad / 40,57 | GET `/privacidad/vigente`; POST `/privacidad`; POST `/privacidad/aceptar` | Publicar solo TI. Renderizar HTML sanitizado, no HTML de ejemplo. Aceptar versión explícita. |
| Perfil / 41 | GET/PATCH `/usuarios/perfil`; GET/PATCH `/mi/perfil` | Separar identidad y datos de contacto, guardar según rol. |

## 3. Componentes que requieren datos y callbacks reales

- `Table`: sustituir arrays de strings por modelos con `id`, campos visibles y acciones permitidas; preservar layout. Selección por fila abre detalle real y carga registros completos. Los modales de edición deben precargar el registro y distinguir create/update; retirar, cancelar, desactivar, activar, cierre y MFA reset requieren confirmación y conservar el ID seleccionado. El prototipo no simula estas mutaciones en listas.
- `Catalog`: renderizar programas/grupos del backend, con filtros de servidor y capacidad efectiva; navegar a detalle con ID. `Tracking`: usar grupos/sesiones/matrículas reales y controles dependientes; `History`: recuperar persona elegida y recalcular solo presentación, no reglas académicas.
- `Dashboard`, `Overview`: sustituir métricas y gráficas estáticas. Mantener definiciones y estado sin datos, no mostrar `0` ante error. `Reports`: reemplazar `jobs` de ejemplo y eliminar inserción simulada; cargar y actualizar desde API. `Migration`: reemplazar resúmenes y pasos ilustrativos por lotes y errores reales; incorporar edición de filas y estados de conciliación.
- `Public`: gestionar transición real de auth, formulario `required` y validación por campo; resetear secretos al cambiar pantalla. Quitar accesos ficticios. En MFA, agregar visualización real de configuración y códigos de recuperación en el layout existente (no usar QR de ejemplo). `Profile`: navegación de seguridad basada en flujo autorizado, no generar MFA fuera del contrato.
- `Modal`: mantener estructura, usar schemas finales, validar campos requeridos, separar alta/edición, devolver error inline y conservar datos ante 4xx. El prototipo incluye ejemplos de campos y horarios, no pretende definir esquemas finales. Los ejemplos de detalle y estados son visuales.

## 4. Criterios de aceptación de integración

1. `npm ci`, `npm test`, `npm run build` pasan en el repositorio con sus dependencias y Docker Compose.
2. Se verifican los seis roles con cuentas de prueba reales y se prueban rutas profundas, recargas, logout, MFA, recuperación y revocación.
3. Todos los botones permitidos completan operaciones reales y actualizan los datos tras éxito. No hay estadísticas, registros, enlaces, estados de éxito ni permisos ficticios en modo producción.
4. La UI maneja 400/401/403/404/409/429/500, red caída, carga, datos vacíos y reintentos; nunca revela secretos.
5. En 390/768/1440 px no existe scroll horizontal del documento; teclado, zoom, foco y etiquetas accesibles. Conservar composición y tokens de las capturas. Comparar visualmente pantallas principales y modales con el paquete.
6. Probar matrícula completa, menor, asistencia histórica/corrección, evaluación, retiro, cierre, horarios simultáneos en diferentes espacios, conflicto mismo espacio, reportes agregados/detallados, migración y auditoría.
7. Los componentes, datos ficticios, selector de roles y `vista-previa.html` no forman parte del bundle de producción. Si el backend definitivo carece de un contrato requerido, registrar exactamente el bloqueo en lugar de simularlo.
