# Sistema de diseño GEA

## 1. Concepto e identidad

GEA es una plataforma institucional para formación artística, no una plataforma comercial ni una landing publicitaria. La identidad combina sobriedad administrativa y una sensibilidad cultural mediante un motivo geométrico de arcos y formas inspiradas en el espacio creativo, sin atribuirse la identidad oficial de la Alcaldía o del centro. La marca tipográfica `gea.` y sus arcos son una propuesta original. La interfaz usa fondos cálidos, verde profundo, una navegación estable y pequeños acentos terrosos. Evitar gradientes llamativos, glassmorphism, sombras intensas, ilustraciones fotográficas de stock y adornos ajenos al flujo.

### Tokens

| Token | Valor | Uso |
|---|---|---|
| `--deep` | `#183B38` | Marca, navegación, fondos de autenticación |
| `--teal` | `#23635A` | Acción principal, selección, visualización de datos |
| `--canvas` | `#F6F5F0` | Fondo de aplicación |
| `--surface` | `#FFFFFF` | Paneles, diálogos, formularios |
| `--ink` | `#202D2B` | Texto principal |
| `--muted` | `#61716E` | Metadatos y texto secundario |
| `--line` | `#DFE5DF` | Divisores y límites |
| `--sage` | `#DCECE3` | Selección y éxito suave |
| `--gold` | `#D69C50` | Acento artístico y foco de teclado |
| `--danger` | `#A44239` | Acciones destructivas y errores |

Tipografía: `Inter, Segoe UI, system-ui, sans-serif` sin fuente externa obligatoria. Encabezado 34 px/720, título de panel 19 px/680, texto 13–14 px, metadatos 11–12 px. Respetar contraste AA: texto de baja jerarquía no debe ser ilegible. Escala espacial 4, 8, 12, 16, 20, 24, 32, 40 px. Radio de tarjetas 14 px; campos 8 px; controles 40–44 px. Iconos lineales de 16–24 px, siempre acompañados de texto o nombre accesible.

## 2. Arquitectura de información

- Administración: panel, estudiantes, acudientes, educadores, matrículas, programas, grupos, periodos, salones, reportes operacionales, migración.
- Dirección: panel estratégico y reportes agregados; nunca filas individuales.
- Educador: inicio, grupos asignados, sesiones, asistencia, evaluación, observaciones.
- Estudiante adulto: inicio, oferta, matrícula propia, hoja de vida.
- Acudiente: inicio, menores, oferta, matrícula por menor, hoja de vida de los vinculados.
- TI: operación, cuentas/roles, auditoría, notificaciones, migración, políticas.
- Todos: perfil, política de privacidad y cierre de sesión. Antes del acceso: registro, activación/invitación, recuperación, MFA/configuración/recuperación, cambio de contraseña obligatorio.

La navegación se deriva del rol autenticado en producción; las URLs por rol del prototipo solo muestran el diseño. No son un control de seguridad. Ningún selector de rol deberá existir en el producto integrado.

## 3. Layout y comportamiento

Escritorio: sidebar 248 px, topbar 72 px, contenido con margen 32 px y ancho máximo 1600 px. Navegación por grupos semánticos, ruta activa visible, botón principal al final del título. Paneles informativos con cabecera clara, tablas con encabezado contrastado, filtros por encima, paginación al pie. Para catálogo de programas se usan tarjetas con geometría decorativa y capacidad. Para registros complejos se usa formulario en modal con scroll propio y pie fijo, preferiblemente con campos agrupados. Confirmaciones destructivas deben ser explícitas; no usar diálogos nativos del navegador.

Tableta <=900 px: sidebar desplegable, dos columnas de métricas y paneles apilados. Móvil <=560 px: formulario y catálogo de una columna, acciones visibles, tabla con scroll horizontal interno, menú lateral superpuesto con botón de cierre. Evitar desbordamiento del documento. La tabla de asistencia conserva controles etiquetados por estudiante. No ocultar funcionalidades esenciales en móvil.

## 4. Componentes y estados

| Componente | Regla |
|---|---|
| Button | Acción primaria única por sección; secundaria para navegar y modificar; destructiva con confirmación. Disabled mientras procesa. |
| Status pill | Texto + color; estados semánticos del servidor. Verde activo/éxito, ámbar pendiente, rojo denegado/retirado, neutro histórico/inactivo. |
| Table | Búsqueda debounced, filtros reales, paginación de API, selección y detalle por identificador no visible. |
| Modal | Etiqueta, focus trap, Escape, retorno de foco, error inline, confirmación y cierre tras éxito. No enviar cambios al cerrar. |
| Metric | Valor y definición/denominador; nunca mostrar 0 por falta de datos o red. |
| Charts | Etiquetas, números, descripción alternativa. No depender solo del color. Recharts disponible si es necesario; mantener paleta y estructura de referencia. |
| Form | Label explícito, campo obligatorio indicado, validación de formatos y errores por campo, no solo placeholder. |
| Loading | Skeleton y `aria-busy`; conservar filtros y posición, bloquear doble envío. |
| Empty | Mensaje específico, CTA si existe permiso; distinguir sin datos de sin coincidencias. |
| Error | Mensaje de backend seguro y botón reintentar. 401 redirige a acceso; 403 pantalla de acceso denegado; 409 conflicto concreto. |
| Feedback | Confirmación tras respuesta HTTP exitosa, errores `role=alert`, feedback accesible. No usar la notificación simulada del prototipo en producción. |

Las capturas son un patrón de composición; los estados vacíos/carga/error/denegado se incluyen en la galería. No sustituirlos por pantallas blancas. Probar navegación con teclado, nombres accesibles, foco visible, contraste, zoom al 200%, lector de pantalla y 390/768/1440 px. La referencia no constituye una auditoría WCAG completa.

## 5. Reglas UX específicas

**Matrícula:** seleccionar estudiante por nombre (propio o representado), periodo, programa y grupo. Mostrar edad, ocupación, fecha/horario, salón y ventana. La confirmación solo ocurre tras HTTP 201. No inferir cupos desde números de ejemplo. El retiro requiere motivo y confirmación. Una matrícula activa por periodo; excepción de reingreso exclusiva de administración, con justificación. No pagos.

**Horarios:** grupos simultáneos en espacios distintos permitidos, incluso cuando el educador coincida, según la última decisión aprobada. Solo impedir solapamiento del mismo salón. Mostrar los espacios y las franjas exactas en el error 409. No implementar una regla global de exclusividad ni alquiler de espacios.

**Asistencia:** elegir grupo y sesión desde datos reales. Estados Presente, Ausente, Sin registrar. No convertir registros faltantes en ausencias. Mostrar registrados/elegibles, porcentajes y advertencia de posible pérdida de cupo; el servidor decide. Corregir únicamente en contexto autorizado. Evaluación Bajo, Intermedio y Alto, con comentario y revisión anterior; no agregar escala 0–5 ni calificaciones LMS.

**Menores:** selección limitada a representados vigentes; alta con autorización de privacidad explícita por menor. Nunca mostrar opciones de apropiación de identidad existente. Mayoría de edad se gestiona por administración y elimina el acceso del acudiente.

**Reportes:** Dirección recibe agregados únicamente; administración elige datos operacionales o agregados. Seleccionar formato CSV/XLSX/PDF, mostrar estados pendiente/procesando/listo/fallido; descargar solo desde un job listo y propio. No prometer tiempos sin evidencia. Mantener filtros originales al reintentar.

**Migración:** flujo cargar/validar/revisar/corregir/conciliar. La conciliación corresponde a TI. Mostrar errores por fila, coincidencias históricas y confirmación de vínculo, nunca unir automáticamente identidades ambiguas.

**Seguridad:** formularios de activación e invitación se diferencian según la respuesta real. MFA nunca usa secreto ficticio, código QR inventado ni contraseña almacenada. Los códigos de recuperación se muestran una sola vez y no se guardan en localStorage. La política de privacidad visible procede de la API, no del texto ilustrativo.
