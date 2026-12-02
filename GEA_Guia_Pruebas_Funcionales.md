# GEA — Guía de pruebas funcionales y demostración

**Proyecto:** Gestión Académica Lucy Tejada  
**Asignatura:** Ingeniería de Software II  
**Rama de referencia:** `desarrollo/frontend-final`  
**Commit revisado:** `18d6ebc`  
**Entorno local:** Docker Compose (`gea-final`)

## 1. Objetivo

Comprobar el funcionamiento de las operaciones principales de GEA mediante los seis perfiles de usuario, utilizando la aplicación real, la API y la base de datos PostgreSQL. La prueba sigue el ciclo académico completo: configuración de la oferta, matrícula, seguimiento, consulta de resultados, generación de reportes y supervisión tecnológica.

Esta guía está orientada a la aceptación académica y a la preparación de la sustentación. No sustituye las pruebas automatizadas ni constituye una certificación de producción. Las casillas deben marcarse únicamente después de verificar el resultado indicado.

## 2. Preparación del entorno

### 2.1. Retirar contenedores temporales

Si Codex ya terminó sus pruebas, los contenedores `gea-final-accept-db` y `gea-final-accept-mail` pueden detenerse y retirarse. Antes de eliminarlos, comprobar que sus montajes no contienen datos que sea necesario conservar y que no comparten recursos del entorno principal:

```bash
docker inspect --format '{{json .Mounts}}' gea-final-accept-db gea-final-accept-mail
```

Si se confirma que son desechables:

```bash
docker stop gea-final-accept-db gea-final-accept-mail
docker rm gea-final-accept-db gea-final-accept-mail
```

La eliminación de contenedores puede descartar información guardada en su capa escribible. No utilizar `-v`, no eliminar los volúmenes de GEA y no realizar una limpieza general de Docker. El proyecto `aerolinea-web` es independiente y debe conservarse.

### 2.2. Actualizar la aplicación

Ejecutar desde WSL, en la raíz del repositorio:

```bash
git status
git switch desarrollo/frontend-final
git pull --ff-only origin desarrollo/frontend-final
git log -1 --oneline
```

Si existen modificaciones locales sin guardar, conservarlas antes de cambiar de rama o actualizar. Reconstruir el entorno principal:

```bash
docker compose -p gea-final up --build -d --force-recreate --wait
```

Cargar los datos ficticios iniciales si se requieren:

```bash
docker compose -p gea-final --profile demo run --rm seed
```

El seed es idempotente y no está diseñado para restablecer contraseñas, estados o configuraciones MFA de cuentas existentes. No debe ejecutarse en producción.

Verificar la disponibilidad:

```bash
docker compose -p gea-final ps -a
curl -fsS http://localhost:8080/api/ready
```

| Servicio | Función | Estado esperado |
|---|---|---|
| `db` | PostgreSQL y persistencia | En ejecución, saludable |
| `api` | API y frontend compilado | En ejecución, saludable |
| `nginx` | Acceso HTTP | En ejecución |
| `worker` | Notificaciones | En ejecución |
| `reporting` | Generación de reportes | En ejecución |
| `mailpit` | Correo de desarrollo | En ejecución |
| `backup` | Copias de seguridad | En ejecución |
| `migrate` | Migraciones y preparación de roles | Finalizado con código 0 |

El contenedor `migrate` no necesita permanecer activo. Es normal que Docker Desktop muestre el proyecto como parcialmente activo por esta razón.

### 2.3. Direcciones de acceso

| Recurso | Dirección |
|---|---|
| Aplicación GEA | <http://localhost:8080> |
| Inicio de sesión | <http://localhost:8080/login> |
| Mailpit | <http://localhost:8025> |
| Disponibilidad de API | <http://localhost:8080/api/ready> |

Las direcciones corresponden a los puertos predeterminados de Compose. Si se modificaron `GEA_PORT` o `MAILPIT_PORT` en `.env`, utilizar los puertos configurados.

### 2.4. Copia de seguridad previa

Antes de realizar operaciones que alteren registros, conservar una copia de la base principal:

```bash
mkdir -p ~/gea-backups
docker compose -p gea-final exec -T db \
  pg_dump -U gea -d gea -Fc \
  > ~/gea-backups/antes-de-pruebas.dump
```

Comprobar que el comando terminó correctamente y que el archivo no está vacío:

```bash
ls -lh ~/gea-backups/antes-de-pruebas.dump
```

No ejecutar `docker compose down -v` ni eliminar `gea-final_pgdata` o `gea-final_backups`. Realizar pruebas destructivas únicamente sobre una base desechable.

## 3. Cuentas sintéticas de demostración

Las siguientes cuentas se definen en `api/src/db/seed.js`. Son identidades ficticias para desarrollo local; las direcciones de correo no requieren buzones reales, puesto que Mailpit captura los mensajes.

**Contraseña inicial común:** `LucyTejada2026*`

| Perfil | Nombre | Correo electrónico | Contraseña inicial | MFA |
|---|---|---|---|---|
| Administrativo | Laura Gómez | `admin@lucytejada.gov.co` | `LucyTejada2026*` | Sí |
| Representante de TI | Carlos Mendoza | `ti@lucytejada.gov.co` | `LucyTejada2026*` | Sí |
| Dirección | Martha Salazar | `direccion@lucytejada.gov.co` | `LucyTejada2026*` | No |
| Educador de Teatro | Diana Castaño | `educador.teatro@lucytejada.gov.co` | `LucyTejada2026*` | No |
| Educador de Danza | Andrés Ríos | `educador.danza@lucytejada.gov.co` | `LucyTejada2026*` | No |
| Estudiante adulto | Mateo Ospina | `estudiante.adulto@ejemplo.com` | `LucyTejada2026*` | No |
| Acudiente | Patricia Londoño | `acudiente@ejemplo.com` | `LucyTejada2026*` | No |

### 3.1. Perfiles académicos disponibles

| Persona | Información inicial | Grupo compatible para la prueba |
|---|---|---|
| Mateo Ospina | Estudiante adulto; nacimiento: 14/05/2001 | Teatro, adultos |
| Sofía Londoño | Estudiante menor; nacimiento: 22/09/2014 | Danza, infantil |
| Patricia Londoño | Acudiente de Sofía | Gestiona la matrícula y consulta académica de Sofía |

Sofía no dispone de cuenta de acceso independiente en el seed. Su información es gestionada por Patricia.

Las credenciales, estados, relaciones y autorizaciones anteriores corresponden a la carga inicial. Si una cuenta fue modificada en una ejecución anterior, su estado real puede ser distinto. No utilizar estas credenciales en producción ni compartirlas como credenciales de un entorno institucional real.

## 4. Autenticación multifactor (MFA)

Las cuentas de Administración y TI tienen MFA preconfigurado en la carga inicial. Después de introducir el correo y la contraseña, la aplicación solicita un código TOTP de seis dígitos.

### 4.1. Opción A: generar el código desde WSL

Esta es la alternativa más sencilla para las pruebas locales. Ejecutar en la raíz del repositorio, con `gea-final` en funcionamiento.

**Administración:**

```bash
docker compose -p gea-final exec -T api node --input-type=module -e "import { generarCodigoTOTP } from './api/src/services/mfa.js'; console.log(generarCodigoTOTP('JBSWY3DPEHPK3PXQ'))"
```

**Representante de TI:**

```bash
docker compose -p gea-final exec -T api node --input-type=module -e "import { generarCodigoTOTP } from './api/src/services/mfa.js'; console.log(generarCodigoTOTP('JBSWY3DPEHPK3PXP'))"
```

Procedimiento:

1. Abrir GEA y escribir el correo y la contraseña de la cuenta elegida.
2. Pulsar **Iniciar sesión**.
3. Cuando aparezca la verificación MFA, ejecutar el comando correspondiente.
4. Copiar el código de seis dígitos, incluidos posibles ceros iniciales.
5. Introducirlo inmediatamente y pulsar **Verificar código**.

El código cambia cada 30 segundos y no puede reutilizarse en la misma cuenta. Si expira o ya fue utilizado, esperar al siguiente intervalo y generar otro.

### 4.2. Opción B: configurar un autenticador

Añadir una cuenta manualmente en una aplicación compatible con TOTP, por ejemplo Google Authenticator o Microsoft Authenticator.

| Parámetro | Administración | Representante de TI |
|---|---|---|
| Nombre sugerido | GEA - Administración | GEA - TI |
| Clave Base32 de demostración | `JBSWY3DPEHPK3PXQ` | `JBSWY3DPEHPK3PXP` |
| Tipo | TOTP (basado en tiempo) | TOTP (basado en tiempo) |
| Algoritmo | SHA-1 | SHA-1 |
| Dígitos | 6 | 6 |
| Intervalo | 30 segundos | 30 segundos |

Si la configuración MFA fue restablecida, o el seed utilizó secretos personalizados, las claves anteriores no serán válidas. En ese caso seguir la configuración real ofrecida por GEA o utilizar la recuperación autorizada. No desactivar MFA ni modificar directamente las tablas para evitar el proceso de autenticación.

### 4.3. Prueba adicional del ciclo MFA

Realizar preferiblemente con una cuenta nueva de administrativo invitada por TI, no con las cuentas principales de demostración:

- [ ] Recibir y aceptar la invitación en Mailpit.
- [ ] Establecer una contraseña válida.
- [ ] Iniciar sesión y comprobar la configuración inicial de MFA.
- [ ] Escanear el QR o configurar manualmente el autenticador.
- [ ] Verificar un código TOTP válido.
- [ ] Guardar los códigos de recuperación de forma segura.
- [ ] Cerrar sesión, volver a ingresar y probar un código de recuperación.
- [ ] Configurar el nuevo autenticador cuando el sistema lo solicite.

No capturar ni divulgar secretos MFA o códigos de recuperación activos fuera del entorno de pruebas.

## 5. Datos académicos iniciales

### 5.1. Periodos

| Periodo | Inicio | Fin | Estado inicial |
|---|---|---|---|
| 2026-1 | 01/02/2026 | 30/06/2026 | Cerrado |
| 2026-2 | 01/08/2026 | 15/12/2026 | Activo |

El periodo 2026-2 permite matrículas del 1 de agosto al 15 de diciembre de 2026 y establece tres ausencias como umbral para la pérdida de cupo. Si se prueba fuera de estas fechas, crear o configurar un periodo de demostración vigente mediante las operaciones administrativas permitidas. No cerrar el periodo activo antes de completar las pruebas de matrícula y seguimiento.

### 5.2. Grupos activos del seed

| Propiedad | Teatro | Danza |
|---|---|---|
| Código | `TEA-2026-2-ADU` | `DAN-2026-2-INF` |
| Educador | Diana Castaño | Andrés Ríos |
| Salón | Salón 402 - Teatro | Salón 301 - Danza |
| Horario recurrente | Miércoles y viernes, 18:00–20:00 | Martes y jueves, 15:00–17:00 |
| Rango de edad | 18–60 años | 8–15 años |
| Capacidad | 15 | 20 |
| Estudiante de prueba | Mateo Ospina | Sofía Londoño |

Existe además un grupo histórico `TEA-2026-1-ADU`, inactivo, correspondiente al periodo cerrado.

Los siete programas iniciales son Laboratorio de Artes Visuales, Danza, Teatro, Cuerdas Pulsadas, Cuerdas Sinfónicas, Banda Músico Marcial y Coros.

El seed ordinario no precarga un historial completo de matrículas, sesiones, asistencias, evaluaciones y observaciones. Por ello, los dashboards pueden mostrar valores vacíos o cero al principio. Las pruebas siguientes generan información real en la base de datos a través de la interfaz.

## 6. Flujo de pruebas funcionales

Orden recomendado:

```text
Administración académica
        ↓
Matrícula del estudiante adulto y del menor por su acudiente
        ↓
Seguimiento académico por el educador
        ↓
Consulta de resultados en las hojas de vida
        ↓
Indicadores y reportes de Dirección
        ↓
Supervisión de TI y verificación de persistencia
```

Utilizar perfiles de navegador separados para conservar sesiones simultáneas de distintos roles. También se puede cerrar sesión y entrar con la siguiente cuenta. No confiar en dos pestañas normales como aislamiento de sesión, ya que el comportamiento de almacenamiento depende del navegador.

### Prueba 1. Administración académica

**Cuenta:** `admin@lucytejada.gov.co` (MFA).

| Verificación | Resultado esperado |
|---|---|
| [ ] Iniciar sesión y abrir el dashboard | Panel administrativo disponible, sin errores de carga |
| [ ] Consultar estudiantes y acudientes | Mateo, Sofía y Patricia aparecen según el directorio correspondiente |
| [ ] Consultar educadores | Diana y Andrés aparecen en el directorio |
| [ ] Consultar programas | Aparecen los siete programas iniciales |
| [ ] Consultar grupos, salones y horarios | Los dos grupos activos tienen educador, salón, capacidad y horario |
| [ ] Consultar periodos | 2026-2 activo y 2026-1 cerrado, si no se modificaron |
| [ ] Crear un programa o salón de prueba | Registro visible tras guardar y recargar |
| [ ] Editar el registro creado | Cambios persistidos y visibles tras recargar |

Como prueba adicional, crear un grupo con un salón disponible y verificar que una superposición en ese mismo salón se rechaza. Dos clases simultáneas en salones diferentes deben permitirse, aunque coincida el educador. No modificar los grupos base si son necesarios para las siguientes pruebas.

### Prueba 2. Matrícula del estudiante adulto

**Cuenta:** `estudiante.adulto@ejemplo.com`.  
**Grupo:** `TEA-2026-2-ADU`.

- [ ] Iniciar sesión como Mateo Ospina.
- [ ] Abrir Oferta y matrículas.
- [ ] Seleccionar el grupo de Teatro.
- [ ] Revisar horario, edad, salón y cupos disponibles.
- [ ] Confirmar la matrícula.
- [ ] Comprobar que figura como activa en el listado de matrículas.
- [ ] Recargar y verificar que se conserva.
- [ ] Intentar repetir la misma matrícula; comprobar que el sistema la impide.

**Resultado esperado:** existe una sola matrícula activa de Mateo en Teatro y el grupo refleja el cupo ocupado. Si ya está matriculado por una prueba anterior, utilizar una cuenta o grupo de demostración adicional; no retirar una matrícula solo para forzar la repetición del escenario.

### Prueba 3. Matrícula mediante acudiente

**Cuenta:** `acudiente@ejemplo.com`.  
**Menor:** Sofía Londoño.  
**Grupo:** `DAN-2026-2-INF`.

- [ ] Iniciar sesión como Patricia Londoño.
- [ ] Abrir Menores a cargo y seleccionar a Sofía.
- [ ] Verificar la autorización de tratamiento de datos vigente.
- [ ] Si se requiere, otorgar explícitamente la autorización para Sofía.
- [ ] Abrir la oferta académica para el menor seleccionado.
- [ ] Confirmar la matrícula en Danza.
- [ ] Comprobar la matrícula activa en su hoja de vida.
- [ ] Recargar y comprobar persistencia.
- [ ] Registrar opcionalmente otro menor ficticio y comprobar la selección entre ambos.

**Resultado esperado:** Patricia puede gestionar únicamente a sus menores representados. Sofía queda matriculada en Danza y su registro es visible en los directorios y hojas de vida autorizados.

### Prueba 4. Seguimiento académico del educador

**Cuenta principal:** `educador.teatro@lucytejada.gov.co`.  
**Grupo:** `TEA-2026-2-ADU`.  
**Participante:** Mateo Ospina.

#### Programación y asistencia

1. Iniciar sesión después de completar la matrícula de Mateo.
2. Abrir Seguimiento de Grupo y seleccionar Teatro.
3. Comprobar que Mateo aparece en el listado de participantes.
4. Programar una sesión para unos minutos después de la matrícula, dentro del periodo académico y en una franja sin conflictos de salón.
5. Una vez alcanzada la hora de inicio de la sesión, abrir **Asistencia**.
6. Seleccionar **Presente** para Mateo y guardar.
7. Consultar nuevamente la sesión y comprobar el estado registrado.

**Restricción importante:** la sesión debe haber comenzado y la matrícula debe estar vigente en el momento de su inicio. No programar la sesión con fecha u hora anterior a la matrícula recién creada. No alterar el reloj del sistema ni la base de datos para saltarse esta regla.

- [ ] El participante aparece en la planilla.
- [ ] El registro de asistencia persiste tras recargar.
- [ ] La planilla distingue Presente, Ausente y Sin registrar.
- [ ] Los participantes sin registrar no se convierten automáticamente en ausentes.

#### Evaluaciones y observaciones

- [ ] Abrir **Evaluación e historial** para Mateo.
- [ ] Registrar nivel `Alto` con un comentario pedagógico.
- [ ] Consultar la evaluación guardada.
- [ ] Modificarla a `Intermedio` y comprobar que el historial conserva la revisión anterior.
- [ ] Registrar una observación pedagógica fechada.
- [ ] Comprobar que la observación permanece tras recargar.

Comentario de ejemplo: `Demuestra interés en las actividades de expresión corporal y participa activamente en los ejercicios de improvisación teatral.`

#### Gestión de sesiones

- [ ] Crear una segunda sesión futura sin conflictos.
- [ ] Reprogramarla a otra franja válida.
- [ ] Comprobar la fecha y hora actualizadas.
- [ ] Crear una tercera sesión y cancelarla con un motivo.
- [ ] Verificar el estado Cancelada y que no pueda registrarse asistencia en ella.

Motivo de ejemplo: `Ajuste de la programación académica por disponibilidad del grupo.`

Para repetir el seguimiento con un menor, utilizar `educador.danza@lucytejada.gov.co`, el grupo de Danza y Sofía Londoño.

### Prueba 5. Consulta de la hoja de vida académica

**Cuentas:** `estudiante.adulto@ejemplo.com` y, para el menor, `acudiente@ejemplo.com`.

- [ ] Iniciar sesión como Mateo después de las operaciones del educador.
- [ ] Abrir la hoja de vida académica.
- [ ] Verificar la matrícula activa en Teatro.
- [ ] Consultar el resumen y el detalle de asistencia por sesión.
- [ ] Comprobar la evaluación vigente y la observación pedagógica.
- [ ] Consultar la agenda cuando existan sesiones futuras dentro del intervalo mostrado.
- [ ] Ingresar como Patricia y consultar la hoja de vida de Sofía.
- [ ] Verificar que la información corresponde al menor seleccionado.

**Resultado esperado:** la información registrada por el educador se refleja en la vista académica del estudiante o del acudiente, sin introducirla nuevamente y sin acceder a registros de terceros.

### Prueba 6. Dirección e indicadores

**Cuenta:** `direccion@lucytejada.gov.co`.

- [ ] Iniciar sesión y consultar el dashboard estratégico.
- [ ] Filtrar por periodo 2026-2.
- [ ] Filtrar por Teatro y consultar los indicadores.
- [ ] Verificar que matrícula, asistencia, desempeño y permanencia reflejan las operaciones realizadas.
- [ ] Abrir Reportes estratégicos y consultar una vista previa.
- [ ] Solicitar un reporte PDF; esperar a que esté disponible y descargarlo.
- [ ] Repetir la generación y descarga para XLSX y CSV.
- [ ] Abrir los archivos descargados y comprobar que contienen datos coherentes con los filtros.
- [ ] Comprobar que Dirección no tiene controles de reportería individual detallada ni acceso a la administración de estudiantes.

**Resultado esperado:** los reportes se generan de manera asíncrona, pasan a estado Disponible y contienen información agregada. Dirección no debe tener acceso a datos individuales detallados.

### Prueba 7. Administración tecnológica

**Cuenta:** `ti@lucytejada.gov.co` (MFA).

- [ ] Iniciar sesión y abrir el Centro de operación.
- [ ] Consultar el directorio de usuarios y filtrar por rol.
- [ ] Invitar a un educador ficticio mediante **Invitar usuario**.
- [ ] Abrir Mailpit en <http://localhost:8025>.
- [ ] Localizar el correo de invitación y copiar el código correspondiente.
- [ ] Desde otra sesión, abrir <http://localhost:8080/invitacion>.
- [ ] Introducir el código y establecer una contraseña válida siguiendo los requisitos de GEA.
- [ ] Iniciar sesión con la nueva cuenta y verificar el perfil asignado.
- [ ] Volver a TI y consultar auditoría y notificaciones.
- [ ] Verificar que las operaciones realizadas aparecen en los registros correspondientes.
- [ ] Consultar la política de privacidad vigente.
- [ ] Consultar la sección de migración histórica.

Datos sugeridos para la invitación: nombre `Docente`, apellido `Prueba`, correo `educador.prueba@example.com`, rol `educador`. Si el correo ya existe, utilizar otro correo ficticio único.

No desactivar las cuentas principales de Administración o TI ni publicar una nueva política de privacidad durante las pruebas principales, dado que puede requerir nuevas aceptaciones e interferir con la matrícula. Probar estos casos únicamente después del recorrido central, preferiblemente en una base desechable.

### Prueba 8. Persistencia y disponibilidad

Una vez completadas las operaciones, reiniciar el entorno sin eliminar volúmenes:

```bash
docker compose -p gea-final restart
docker compose -p gea-final up -d --wait
curl -fsS http://localhost:8080/api/ready
```

- [ ] La API vuelve a responder correctamente.
- [ ] Las cuentas conservan su acceso.
- [ ] Las matrículas, asistencias, evaluaciones y observaciones persisten.
- [ ] Los indicadores siguen reflejando la información registrada.
- [ ] Los reportes disponibles pueden consultarse mientras no hayan expirado.

## 7. Pruebas adicionales (después del recorrido principal)

Estas pruebas complementan la demostración, pero no es necesario realizarlas antes de comprobar el ciclo académico esencial.

| Caso | Resultado esperado |
|---|---|
| Matrícula con edad incompatible | Rechazo con mensaje de validación |
| Grupo sin cupos | Rechazo sin sobrecupo |
| Retiro administrativo | Motivo obligatorio y actualización de estado |
| Tres ausencias en sesiones elegibles distintas | Pérdida de cupo conforme al periodo de prueba, sin reactivación automática |
| Excepción administrativa | Nueva matrícula autorizada conforme a las reglas de negocio, con justificación y auditoría |
| Periodo cerrado | Se bloquean las operaciones académicas que requieren periodo abierto |
| Acceso del estudiante a `/usuarios` | Acceso denegado |
| Educador consulta grupo no asignado | Acceso denegado |
| Importación histórica | Carga CSV/XLSX, validación, corrección y conciliación por TI |
| Privacidad | Aceptación explícita de la versión vigente y autorización individual del menor |

Para migración histórica, existen ejemplos en `docs/backend/examples/historico.csv` y `docs/backend/examples/historico.xlsx`. Utilizar el periodo histórico 2026-1 y comprobar el resultado antes de conciliar. Para pérdida de cupo, cierre de periodo y publicación de políticas, utilizar registros específicos de prueba o una base aislada, no los datos reservados para la sustentación.

## 8. Comandos de diagnóstico y operación

| Operación | Comando |
|---|---|
| Estado de servicios | `docker compose -p gea-final ps -a` |
| Logs de API | `docker compose -p gea-final logs -f api` |
| Logs de correo | `docker compose -p gea-final logs -f worker` |
| Logs de reportería | `docker compose -p gea-final logs -f reporting` |
| Logs de Nginx | `docker compose -p gea-final logs -f nginx` |
| Detener sin eliminar datos | `docker compose -p gea-final stop` |
| Iniciar nuevamente | `docker compose -p gea-final up -d --wait` |
| Reconstruir aplicación | `docker compose -p gea-final up --build -d --force-recreate --wait` |
| Disponibilidad | `curl -fsS http://localhost:8080/api/ready` |

Si una operación falla, registrar el perfil, la ruta, los datos ficticios utilizados, el resultado esperado, el mensaje recibido y los logs pertinentes. No registrar contraseñas, tokens, secretos MFA ni códigos de recuperación activos.

## 9. Registro de resultados

| Recorrido | Estado | Observaciones |
|---|---|---|
| Administración académica | Pendiente | |
| Matrícula adulta | Pendiente | |
| Matrícula por acudiente | Pendiente | |
| Seguimiento académico | Pendiente | |
| Hoja de vida académica | Pendiente | |
| Dirección y reportería | Pendiente | |
| Administración TI | Pendiente | |
| Persistencia y disponibilidad | Pendiente | |

**Criterio de aceptación académica:** los recorridos principales deben completarse desde la interfaz, con información persistida, sin errores que impidan la operación y respetando las restricciones de acceso. Un rechazo por una regla de negocio válida es un resultado correcto cuando el escenario pretende comprobar esa regla.

## 10. Preparación de la sustentación

Se recomienda mantener abiertas sesiones de los perfiles en navegadores o perfiles separados, verificar MFA antes de presentar y conservar un conjunto de datos ficticios suficiente para ilustrar los dashboards. Reservar estudiantes o grupos sin matrícula para demostrar una inscripción nueva, y sesiones ya iniciadas con participantes elegibles para registrar asistencia sin depender de esperas durante la exposición.

El recorrido central de la demostración debe evidenciar que una matrícula real permite el seguimiento académico, que los resultados aparecen en la hoja de vida y que las operaciones se reflejan en los indicadores institucionales y reportes. Esta secuencia muestra la integración de los componentes del sistema y el propósito funcional de GEA.

## Referencias del repositorio

- [Rama desarrollo/frontend-final](https://github.com/Jul-prog-33/GEA_GestionAcademicaLucyTejada/tree/desarrollo/frontend-final)
- [Seed de datos sintéticos](https://github.com/Jul-prog-33/GEA_GestionAcademicaLucyTejada/blob/18d6ebcff263dfa60ba227eab9d0f5059ba3c7a4/api/src/db/seed.js)
- [Configuración Docker Compose](https://github.com/Jul-prog-33/GEA_GestionAcademicaLucyTejada/blob/18d6ebcff263dfa60ba227eab9d0f5059ba3c7a4/compose.yaml)
- [README](https://github.com/Jul-prog-33/GEA_GestionAcademicaLucyTejada/blob/18d6ebcff263dfa60ba227eab9d0f5059ba3c7a4/README.md)
- [Estado de implementación frontend](https://github.com/Jul-prog-33/GEA_GestionAcademicaLucyTejada/blob/18d6ebcff263dfa60ba227eab9d0f5059ba3c7a4/docs/frontend/IMPLEMENTATION_STATUS.md)

**Nota:** esta guía se basa en el commit revisado y en las instrucciones de operación previamente establecidas. No presupone que la base local conserve exactamente el estado inicial ni que las pruebas manuales hayan sido ejecutadas.
