# Diseño: Plataforma Web de Gestión Académica y Cultural – Centro Cultural Lucy Tejada

Fecha: 2026-11-24 · Equipo: Jorge Luis Araque, Santiago Ángel, Camilo Muñoz · Curso: Ingeniería de Software III (UTP)

## 1. Intención y por qué

Construir un **prototipo web funcional que corra** con los dos módulos definidos en el *Documento de Visión y Alcance* (17/09/2026):

- **Gestión académica** (módulo obligatorio): estudiantes, programas, grupos, matrículas, asistencia, evaluaciones, reportes.
- **Gestión de escenarios culturales** (módulo elegido): alquiler/reserva y mantenimiento preventivo/correctivo.

Por qué: el Centro Cultural Lucy Tejada no tiene plataforma propia; depende del portal de inscripción de la Alcaldía. El entregable es académico (supuesto 6.3: prototipo funcional, datos ficticios, sin integraciones reales), y debe poder **demostrarse** ante el docente (Guillermo Solarte).

Fuentes: `Visión y Alcance.pdf` (fuente de verdad), `Proyecto de Plataforma de Gestión.pdf` (enunciado del caso), `Manual_de_Procedimientos_Cultura_2024.xlsx` (hoja ESCENARIOS: procesos reales). El PDF "-obs" es solo la plantilla de formato (caso TusBoletos); no aporta requisitos.

## 2. Objetivos, no-objetivos, anti-objetivos

**Objetivos**
- Cubrir las 26 características (CAR-01…26) y los 20 criterios de aceptación de la sección 6.1.
- Un flujo académico completo y demostrable de punta a punta (Release 1.0) antes de lo demás.
- Regla central de escenarios: **nunca dos reservas aprobadas con periodos superpuestos** sobre el mismo escenario.
- Que se instale y corra con dos comandos, en cualquier PC con Node.

**No-objetivos** (sección 4.2 del documento): app móvil nativa, pasarela de pagos, facturación, firma electrónica, contratos automáticos, integración con SECOP/Alcaldía/otras dependencias, contabilidad, control físico de acceso, inventarios/compras, mantenimiento predictivo, IoT, IA, geolocalización avanzada. Pagos, contratos y trámites externos se representan **solo como referencia/soporte/estado**.

**Anti-objetivos** (fallaría aunque "funcione"): permisos por rol que se pueden saltar llamando a la API directo; reservas superpuestas por una condición de carrera; contraseñas en texto plano; un mantenimiento "remitido" que simule integrar con otra dependencia; convertirlo en un sistema de BI o de mantenimiento industrial.

## 3. Restricciones

- Un semestre, 3 estudiantes; construcción incremental por releases (1.0 → 1.1 → 1.2); primero prioridad Alta.
- Aplicación web **responsive**; navegadores Chrome, Edge, Firefox, Safari.
- Arquitectura cliente-servidor: Navegador → Backend/API → Base de datos, con separación clara de responsabilidades y control de versiones (Git).
- Seguridad: contraseñas con hash (bcrypt), acceso por rol. Accesibilidad básica (etiquetas, navegación por teclado, contraste).
- Entorno local: Node 24, npm 11, Python 3.13, Java 21, Git. Sin carpeta con Git aún (se inicializa en el proyecto).

## 4. Enfoques considerados

| | Enfoque | Ventaja | Costo |
|---|---|---|---|
| A | Node + Express + SQLite + HTML/JS plano | Mínimo de herramientas | Frontend difícil de mantener con 8 roles y dashboards |
| **B** | **Node + Express + SQLite + React (Vite)** | Un solo lenguaje; API y UI separadas como pide el documento; mantenible; corre con `npm install` + `npm start` | Dos carpetas y algo más de configuración |
| C | FastAPI (Python) + SQLite + React | Bueno si el equipo domina Python | Dos lenguajes en el mismo proyecto |

**Elegido por el usuario: B.**

## 5. Arquitectura

```
plataforma-lucy-tejada/
  api/                 Express + SQLite (better-sqlite3)
    src/
      routes/          una por módulo (auth, estudiantes, programas, grupos, matriculas,
                       asistencia, evaluaciones, reportes, dashboard, escenarios,
                       solicitudes-escenario, reservas, mantenimiento, usuarios, auditoria)
      services/        reglas de negocio (cupos, solapamiento, máquinas de estados)
      db/              schema.sql, migraciones simples, seed.js
      middleware/      auth (JWT), requireRole, auditoría, validación
    tests/             pruebas automáticas (Vitest/Supertest) de las reglas críticas
  web/                 React + Vite + React Router
    src/ pages/ components/ api/ (cliente) auth/
  docs/
  package.json (raíz)  scripts: install:all, dev (api+web), seed, test
```

- **Autenticación:** login con usuario/correo + contraseña → JWT (expira en 8 h). Contraseñas con bcrypt. Middleware `requireRole(...)` en **cada** ruta; el frontend solo oculta menús.
- **Base de datos:** SQLite (archivo `api/data/lucytejada.db`), con claves foráneas y restricciones. Se reconstruye con `npm run seed`.
- **Validación:** esquema (zod) en cada endpoint; errores en JSON con mensajes en español.
- **Una sola URL de entrega:** en producción local la API sirve el build de `web/`, o `npm run dev` levanta ambos.

## 6. Roles y permisos (8 roles)

| Rol | Puede |
|---|---|
| Administrador del sistema | Gestionar usuarios y roles; ver auditoría; todo lo demás de lectura |
| Personal administrativo | CRUD estudiantes, programas, grupos; matricular; filtros; reportes; dashboard |
| Educador | Ver sus programas/grupos y estudiantes; registrar asistencia y evaluaciones cualitativas |
| Estudiante | Ver su matrícula, grupo, educador, horario, salón y progreso; editar datos de contacto permitidos |
| Solicitante de escenario | Ver escenarios y disponibilidad; crear solicitud; ver estado de **sus** solicitudes; adjuntar referencia/soporte |
| Responsable de escenarios | Gestionar escenarios; revisar, aprobar o rechazar solicitudes; ver reservas |
| Solicitante de mantenimiento | Registrar solicitudes de mantenimiento; ver estado de **las suyas** |
| Responsable de mantenimiento | Revisar, clasificar (preventivo/correctivo), asignar o remitir, actualizar estado, registrar trabajo y evidencia; ver historial |

Todos pueden editar ciertos datos de su propio perfil (CAR-26).

## 7. Modelo de datos (resumen)

- `usuarios` (id, nombre, correo, hash, rol, debe_cambiar_clave, activo, creado/modificado)
- `estudiantes` (usuario_id, documento, fecha_nacimiento, género, teléfono, dirección, barrio, ciudad_origen)
- `educadores` (usuario_id, especialidad, teléfono)
- `programas` (id, nombre, descripción, activo) — seed: Laboratorio de Artes Visuales, Danza, Teatro, Cuerdas Pulsadas, Cuerdas Sinfónicas, Banda Músico Marcial, Coros
- `grupos` (id, programa_id, nombre, educador_id, cupo, horario[días/horas], salón, periodo, activo)
- `matriculas` (id, estudiante_id, grupo_id, fecha, estado) — único (estudiante, grupo)
- `asistencias` (id, grupo_id, estudiante_id, fecha, estado: presente/ausente/excusa) — único por día
- `indicadores` (id, nombre) y `evaluaciones` (id, matricula_id, indicador_id, valoración cualitativa, comentario, fecha, educador_id)
- `escenarios` (id, nombre, tipo, capacidad, descripción, tarifa_referencia, activo)
- `solicitudes_escenario` (id, escenario_id, solicitante_id, inicio, fin, motivo, estado, referencia_soporte, observación_revisión, revisado_por)
- `reservas` (id, solicitud_id, escenario_id, inicio, fin, estado) — creada al aprobar
- `bienes` (id, nombre, escenario_id opcional)
- `mantenimientos` (id, escenario_id/bien_id, solicitante_id, tipo[preventivo|correctivo], descripción, estado, responsable_id, remitido_a, creado/modificado)
- `mantenimiento_eventos` (id, mantenimiento_id, fecha, estado, descripción del trabajo, evidencia[nombre/URL/archivo], usuario_id) — da el **historial**
- `auditoria` (id, usuario_id, acción, entidad, entidad_id, fecha, detalle) — logins exitosos/fallidos y cambios relevantes (CAR-25)

## 8. Reglas de negocio y máquinas de estados

**Matrícula:** solo si `matrículas activas del grupo < cupo`. La verificación y el insert van en una transacción. No se duplica (estudiante, grupo). Al matricular un estudiante nuevo se genera usuario con **clave temporal** (se muestra una sola vez al personal administrativo) y `debe_cambiar_clave = true`; el primer login obliga a cambiarla (mín. 8 caracteres, mayúscula, número y carácter especial).

**Asistencia:** el educador solo registra/edita grupos que tiene asignados. Un registro por estudiante y fecha.

**Solicitud de escenario:** `Pendiente → En revisión → Aprobada | Rechazada` (+ `Finalizada` cuando termina el periodo). Flujo: consulta → disponibilidad → solicitud → revisión → aprobación/rechazo → reserva → finalización.
- **Regla de solapamiento:** dos reservas aprobadas del mismo escenario no pueden cumplir `inicio_a < fin_b AND fin_a > inicio_b`. Se valida **al aprobar**, dentro de una transacción, y además con una restricción en la capa de datos. Si hay conflicto, la aprobación falla con mensaje claro. Solicitudes pendientes pueden solaparse; solo la aprobación bloquea.
- Rechazo exige observación. Fin debe ser posterior al inicio y no en el pasado.

**Mantenimiento:** `Pendiente → En revisión → Asignada/Remitida → En proceso → Finalizada`. El responsable clasifica (preventivo/correctivo) y decide: asignar a un responsable interno o **remitir** (solo se guarda "remitido a" y se actualiza el estado; sin integración). Cada cambio de estado agrega un evento al historial; al finalizar se pide descripción del trabajo y evidencia básica.

## 9. Pantallas por release

- **1.0 – Gestión académica fundamental (CAR-01…08):** login y cambio de clave; estudiantes (lista, alta, edición); programas y grupos; matrícula con verificación de cupo; "Mi información académica" (estudiante); "Mis grupos" (educador) con listado de estudiantes, toma de asistencia y evaluación cualitativa.
- **1.1 – Administración y consultas (CAR-09, 10, 11, 25, 26):** filtros (programa, grupo, barrio, ciudad de origen, género); reportes en tabla con exportación **CSV**; dashboard simple (matrículas por programa/grupo/género, asistencia promedio, evaluaciones, programas, y deserción básica si hay tiempo); perfil; auditoría.
- **1.2 – Escenarios (CAR-12…24):** catálogo y alta de escenarios; calendario/consulta de disponibilidad por fecha y hora; crear solicitud; bandeja de revisión (aprobar/rechazar); "Mis solicitudes" con estado; mantenimiento: crear solicitud, bandeja de revisión/clasificación, asignación o remisión, actualización de estado, registro de trabajo y evidencia, historial por escenario o bien.

## 10. Datos de prueba (seed) y demostración

Un usuario por rol con contraseñas de prueba documentadas **solo en el README del seed**. Datos ficticios realistas: 7 programas, ~12 grupos, ~40 estudiantes, 6 educadores, asistencia y evaluaciones de varias semanas. Escenarios: Auditorio Lucy Tejada, Teatro Municipal Santiago Londoño, Salón de la Ciudadanía, Expo-rampa, salones para eventos. Mantenimientos preventivos de ejemplo tomados del manual: ascensores del Lucy Tejada, plantas eléctricas, motobombas, alarma contra incendios, sillería y luminarias. Incluye una reserva aprobada y una solicitud en conflicto para demostrar la regla de solapamiento.

## 11. Calidad (sección 6.2) y cómo se verifica

- **Seguridad:** bcrypt, JWT, permisos por rol en el servidor, auditoría de logins. Prueba: cada rol recibe 403 en rutas ajenas.
- **Usabilidad/Accesibilidad:** interfaz en español, formularios con etiquetas, foco visible, contraste AA, navegación por teclado.
- **Rendimiento:** consultas con índices; operaciones habituales < 3 s con los datos del seed.
- **Mantenibilidad:** capas separadas (rutas/servicios/db), Git, README, pruebas automáticas en reglas críticas (cupos, solapamiento, estados, permisos).
- **Compatibilidad:** responsive; revisión manual en Chrome y Edge como mínimo.
- **Criterios de aceptación 1–20:** se convierten en una lista de comprobación demostrable (script de prueba de humo + guion de demo).

## 12. Decisiones que tomé yo (marcadas, corregibles)

1. **Interfaz en español**; código con nombres claros en español para el dominio.
2. **Sin correo real:** la clave temporal se muestra una sola vez en pantalla al personal administrativo. Las "notificaciones" son avisos dentro de la aplicación, y quedan como Baja prioridad.
3. **Autoregistro público** solo para el rol *Solicitante de escenario*; el resto de usuarios los crea el administrador/personal administrativo.
4. **Exportación:** CSV desde 1.1; PDF/Excel solo si sobra tiempo (el documento exige "reportes básicos").
5. **MFA, 200 usuarios concurrentes, SSL, DRP, staging** del enunciado del caso: **fuera del prototipo**; se mencionan como recomendaciones para producción. El documento de Visión y Alcance los recorta.
6. **Escala cualitativa** de evaluación: Inicial / En proceso / Logrado / Destacado, sobre indicadores sembrados (Compromiso, Técnica, Participación, Progreso). El Centro puede redefinirlos.
7. **Tarifa de referencia** (informativa) por escenario y **encuesta de satisfacción** opcional al finalizar una reserva: se incluyen por el manual, sin cobro ni trámite.
8. **Evidencia de mantenimiento:** nombre/URL de archivo o foto subida a una carpeta local; sin almacenamiento externo.
9. Gráficas con una librería de React ligera (Recharts).

## 13. Para el constructor / pendiente

- Elección fina de librerías (zod, Vitest, Recharts, estilos) y estructura exacta de carpetas.
- Esquema SQL definitivo e índices.
- Textos de interfaz y diseño visual (sencillo, consistente, con los colores institucionales si se consiguen).
- Orden de las tareas dentro de cada release (se define en el plan de implementación).
- **Sin confirmar:** fecha de entrega/sustentación (condiciona si entra el dashboard de deserción y la exportación PDF/Excel).
