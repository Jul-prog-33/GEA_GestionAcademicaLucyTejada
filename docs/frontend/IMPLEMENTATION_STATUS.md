# Estado de implementación del frontend

Rama `desarrollo/frontend-final`. Base revisada `a6245e8`.

## Integración

- Matrículas con buscadores y paginación de estudiantes y grupos, confirmación, retiro con motivo y excepción administrativa. Oferta y trayectoria por estudiante o menor. Los periodos se crean, editan, activan y cierran con diálogos. Los directorios muestran información académica autorizada.
- Inicio del educador, agenda, participantes, programación, reprogramación y cancelación. La asistencia conserva el estado sin registrar, admite cambios individuales y en bloque y muestra completitud y pérdida de cupo. Evaluaciones con historial y observaciones fechadas usan sus recursos correspondientes.
- Hoja de vida con matrículas actuales e históricas, evaluaciones, detalle de asistencia, observaciones y agenda. Los acudientes tienen selección de menor, datos permitidos y autorización individual.
- Centro de operación TI, cuentas con invitación de un solo uso, roles, estado y restablecimiento de MFA. Política pública con aceptación y gestión separada para publicar. Migración con carga, corrección, conciliación y vínculo de identidades. Indicadores y reportes ofrecen los filtros académicos completos. El catálogo estratégico expone solo identificadores y etiquetas de grupos.
- Acceso, registro, activación, invitación, recuperación y cambio de contraseña. MFA genera un QR local y ofrece configuración manual y copia de los códigos de recuperación. El perfil sincroniza la identidad visible y reporta guardados parciales.
- El frontend utiliza la hoja de diseño aprobada y ajustes de integración. Se retiraron la hoja de estilos anterior y las páginas sin ruta fuera de la gestión académica.

## Pruebas

- PostgreSQL desechable y migrado. Pasaron 23 pruebas de backend y 17 de frontend, incluidos el acceso al detalle de asistencia, el catálogo estratégico, la selección paginada para matrícula y los registros de asistencia pendientes. Pasó la compilación Vite. La auditoría reportó cero vulnerabilidades.
- OpenAPI pasó con tres advertencias de la regla recomendada sobre licencia y respuestas 4xx en los recursos de disponibilidad. La configuración de Compose de producción pasó la validación sintáctica. No se han demostrado un despliegue de producción, SMTP externo, copias fuera del servidor ni disponibilidad mensual.
- La prueba mixta de 200 usuarios utilizó las imágenes de Docker de GEA contra PostgreSQL desechable, API y procesador de reportes separados. Docker Desktop disponía de 8 CPU lógicas y 3,99 GB de memoria. Se registraron 15.462 solicitudes, cero respuestas inesperadas, diez matrículas confirmadas, diez denegadas por cupo y cuatro reportes detallados y agregados descargados.
- Los p95 fueron 545,87 ms HTTP, 272,79 ms acceso, 134,72 ms indicadores, 398,57 ms matrícula y 1,16 s generación de reportes. Todos los umbrales del escenario pasaron. Entre 202 autenticaciones, el p95 de bcrypt incluyendo espera fue 167,2 ms, el de las consultas de límites 96,8 ms, el de búsqueda de cuenta 37,8 ms, el de adquisición e inicio de transacción 28,1 ms y el de transacción 46,3 ms. Las muestras puntuales de PostgreSQL no mostraron esperas por bloqueo. No se requirieron cambios en la seguridad ni en la configuración de hilos para esta ejecución.

- En `gea-final`, la compilación sirvió el paquete nuevo en el puerto 8080 y pasó `/api/ready`. El volumen `gea-final_pgdata` se conservó.
- Chromium verificó navegación directa, recarga, menú móvil y cierre de sesión para los seis perfiles a 1440, 768 y 390 px. En la base desechable se comprobó persistencia de programas, registro y recuperación pública con Mailpit, invitaciones de docente y administrativo, y reemplazo de MFA. Dirección generó y descargó los tres formatos agregados.

## Aceptación pendiente

- La [lista de aceptación](ACEPTACION_VISUAL.md) conserva 67 referencias y su estado. Las capturas de la línea base se conservan como evidencia histórica. Faltan las comparaciones visuales y los recorridos completos de mutación de las referencias que aún están abiertas. No se declara conformidad formal de accesibilidad.
- El registro de Chromium documenta recorridos representativos. Queda pendiente completar la matriz de mutaciones para todos los roles, incluidos los casos de conflicto, transición, cierre académico, corrección histórica, privacidad y cierre de sesiones revocadas para todos los casos.
