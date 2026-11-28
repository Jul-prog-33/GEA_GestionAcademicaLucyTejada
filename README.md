# Plataforma Web de Gestión Académica y Cultural — Centro Cultural Lucy Tejada

Prototipo funcional académico (Ingeniería de Software III, UTP) con dos módulos:

- **Gestión académica** (obligatorio): estudiantes, educadores, programas, grupos, matrículas con control de cupo, asistencia, evaluaciones cualitativas, reportes, dashboard y auditoría.
- **Gestión de escenarios culturales** (elegido): alquiler y reserva de escenarios (sin reservas superpuestas) y mantenimiento preventivo y correctivo con seguimiento, remisión a otras dependencias, evidencia e historial.

Autores: Jorge Luis Araque Gómez, Santiago Ángel Franco y Camilo Muñoz. Docente: Guillermo Roberto Solarte.
Fuente de verdad: *Documento de Visión y Alcance* (17/09/2026). Diseño y plan en [`docs/superpowers`](docs/superpowers).

> Todos los datos son **ficticios**. No hay integración con sistemas reales de la Alcaldía de Pereira.

## Requisitos

- Node.js 20 o superior (probado con Node 24) y npm.

## Cómo hacerlo funcionar

1. **Instala Node.js** (versión 20 o superior) desde https://nodejs.org. Comprueba con `node -v`.
2. **Descarga el proyecto** y entra a su carpeta:

```powershell
git clone https://github.com/Jorginho918/plataforma-lucy-tejada.git
cd plataforma-lucy-tejada
```

3. **Instala las dependencias** (API y frontend, una sola vez):

```powershell
npm install
```

4. **Crea la base de datos con los datos de demostración** (una sola vez; si lo repites, borra y recrea todo):

```powershell
npm run seed
```

5. **Arranca la plataforma** (compila el frontend y levanta todo):

```powershell
npm start
```

6. **Abre http://localhost:3001** en el navegador e inicia sesión con alguno de los usuarios de la tabla de abajo (contraseña `Lucy2026!`). Para detener el servidor, `Ctrl+C` en la terminal.

Si cambias de puerto o algo no arranca: el puerto 3001 debe estar libre (ver variables de entorno al final).

Para desarrollar con recarga automática: `npm run dev` (API en el puerto 3001 y frontend en http://localhost:5173).

Pruebas automáticas (API + frontend): `npm test`.

## Usuarios de demostración

Contraseña de **todos**: `Lucy2026!` (solo para esta demo; las cuentas creadas desde la plataforma reciben una clave temporal que deben cambiar en su primer ingreso).

| Rol | Correo |
|---|---|
| Administrador del sistema | `admin@lucytejada.test` |
| Personal administrativo | `administrativo@lucytejada.test` |
| Educador | `educador@lucytejada.test` |
| Estudiante | `estudiante@lucytejada.test` |
| Solicitante de escenario | `solicitante@lucytejada.test` |
| Responsable de escenarios | `resp.escenarios@lucytejada.test` |
| Solicitante de mantenimiento | `sol.mantenimiento@lucytejada.test` |
| Responsable de mantenimiento | `resp.mantenimiento@lucytejada.test` |

El guion para presentar el prototipo está en [`docs/GUION-DEMO.md`](docs/GUION-DEMO.md).

## Arquitectura

```
Navegador (React + Vite)  →  API REST (Express)  →  SQLite
```

```
api/   Express + better-sqlite3
  src/routes/      una ruta por módulo (permisos por rol en cada ruta)
  src/services/    reglas de negocio: cupos, solapamiento, estados, CSV, evidencia
  src/db/          schema.sql, seed.js y datos de demostración
  tests/           pruebas de reglas críticas y de aceptación (20 criterios)
web/   React 18 + React Router + Recharts
docs/  diseño, plan y guion de demostración
```

Reglas clave:

- **Cupo:** matricular y contar cupos ocurre en una transacción; no hay sobrecupo ni matrículas duplicadas.
- **Reservas:** un escenario no puede tener dos reservas aprobadas superpuestas. Se valida al aprobar (transacción inmediata) y, como última defensa, con un *trigger* de la base. Los periodos son `[inicio, fin)`: terminar justo cuando empieza otra reserva no es conflicto.
- **Mantenimiento:** `Pendiente → En revisión → Asignada/Remitida → En proceso → Finalizada`. Remitir solo registra el destino; no hay comunicación automática con la otra dependencia.
- **Seguridad:** contraseñas con bcrypt, sesión con JWT (8 h), permisos por rol verificados en el servidor, bitácora de accesos y acciones, validación de archivos adjuntos (tipo, firma y tamaño máx. 5 MB) servidos solo a usuarios autorizados.

## Decisiones y alcance

Fuera del prototipo (según el documento de Visión y Alcance): app móvil nativa, pasarela de pagos, facturación, firma electrónica, contratos automáticos, integraciones con SECOP o sistemas de la Alcaldía, contabilidad, inventarios, mantenimiento predictivo, IoT e IA. Pagos y contratos solo podrían registrarse como referencia o estado.

Simplificaciones del prototipo:

- No se envían correos: la clave temporal se muestra **una sola vez** al personal que crea la cuenta y debe cambiarse al primer ingreso. Las notificaciones automáticas quedan fuera.
- El autoregistro público (`/registro`, enlazado desde el inicio de sesión) solo crea cuentas de *solicitante de escenario*.
- Los estudiantes y educadores se crean desde sus secciones (con su perfil), no desde *Usuarios*; su rol no se puede cambiar después.
- Los reportes se exportan en **CSV** (abre en Excel). PDF y Excel nativo quedan como mejora.
- La escala de evaluación cualitativa es Inicial / En proceso / Logrado / Destacado sobre cuatro indicadores sembrados (Compromiso, Técnica, Participación, Progreso).
- La tarifa de cada escenario es solo informativa.

## Recomendaciones para un uso real (no incluidas en el prototipo)

Autenticación de dos factores, HTTPS/TLS, respaldos automáticos y plan de recuperación, entorno de pruebas previo a producción, límite de intentos de inicio de sesión, almacenamiento de archivos fuera del servidor de la aplicación, secreto JWT por variable de entorno (`JWT_SECRET`), pruebas de carga para 200 usuarios concurrentes y cumplimiento formal de la Ley 1581 de 2012.

## Variables de entorno (opcionales)

| Variable | Por defecto | Uso |
|---|---|---|
| `PORT` | `3001` | Puerto de la API |
| `DB_PATH` | `api/data/lucytejada.db` | Ruta de la base SQLite |
| `JWT_SECRET` | aleatorio en cada arranque | Firma de las sesiones. Sin definirla, las sesiones se cierran al reiniciar el servidor; defínela para que persistan |
