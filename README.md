# GEA — Plataforma Web de Gestión de Educación Artística (Centro Cultural Lucy Tejada)

Prototipo funcional académico (**Ingeniería de Software III, UTP**) enfocado en la gestión académica integral de los grupos presenciales desarrollados dentro del edificio del **Centro Cultural Lucy Tejada (Pereira)**, organizados por periodos, programas y grupos.

- **Autores:** Santiago Jaramillo Duque, Victor Correa y Julian Valencia.
- **Docente:** Guillermo Roberto Solarte.
- **Fuentes de verdad:** *Documento de Visión y Alcance* y *Diseño Arquitectónico* (GEA).

> Todos los datos incluidos son **ficticios** para fines académicos y de demostración. No existe integración en vivo con sistemas reales de la Alcaldía de Pereira.

---

## Alcance Funcional (7 Programas Oficiales)

El sistema centraliza exclusivamente la gestión académica de los **7 programas oficiales** del Centro Cultural Lucy Tejada:

1. **Laboratorio de Artes Visuales**
2. **Danza**
3. **Teatro**
4. **Cuerdas Pulsadas**
5. **Cuerdas Sinfónicas**
6. **Banda Músico Marcial**
7. **Coros**

*(Módulos fuera de alcance según Visión y Alcance Sección 2.6: pagos, cobros, facturación, alquiler/reserva de escenarios, gestión de museo/biblioteca/bienes y aplicaciones móviles nativas).*

---

## Requisitos

- **Node.js 22.5 o superior** (probado en Node.js v26.13.1 usando el módulo nativo `node:sqlite`, sin necesidad de compilar binarios C++).
- **npm** (incluido con Node.js).

---

## Online
**https://gea-gestionacademicalucytejada.onrender**


## Cómo hacerlo funcionar (Comandos de instalación y arranque)

1. **Verifica tu versión de Node.js:**

```powershell
node -v
```

2. **Entra a la carpeta del proyecto e instala las dependencias** (API y frontend):

```powershell
cd GEA_Lucy_Tejada
npm install
```

3. **Inicializa y puebla la base de datos SQLite** con los 7 programas oficiales, periodos, grupos, política de privacidad (Ley 1581 de 2012) y usuarios de demostración:

```powershell
npm run seed -w api
```

4. **Compila el frontend y arranca la plataforma completa:**

```powershell
npm start
```

*(Este comando ejecuta `npm run build -w web && npm run start -w api`).*

5. **Abre el navegador en** `http://localhost:3000` (o el puerto configurado en `PORT`) e inicia sesión con los usuarios de la tabla inferior. Para detener el servidor, presiona `Ctrl + C` en la terminal.

### Otros comandos útiles

- **Modo desarrollo (API con auto-recarga):** `npm run dev -w api`
- **Modo desarrollo (Frontend Vite):** `npm run dev -w web`
- **Pruebas automatizadas (Vitest + Supertest):** `npm test -w api`

---

## Guía de Usuarios de Demostración y Autenticación (RBAC + MFA)

La contraseña de **todos** los usuarios precargados por el seed es: **`LucyTejada2026*`**
*(Las cuentas nuevas creadas desde el sistema o cargadas por migración reciben una contraseña temporal aleatoria con cambio obligatorio en su primer ingreso).*

| Perfil / Rol | Correo Electrónico | Requiere MFA | Permisos y Alcance en el Sistema |
| :--- | :--- | :---: | :--- |
| **Representante de TI** | `ti@lucytejada.gov.co` | **Sí** | Administrador del sistema; único autorizado para crear cuentas administrativas, asignar roles, conciliar lotes de migración a producción y administrar políticas de privacidad. |
| **Personal Administrativo** | `admin@lucytejada.gov.co` | **Sí** | Configura periodos, programas, grupos, cupos y horarios; crea cuentas de educadores; realiza matrículas asistidas y retiros con motivo obligatorio; consulta reportes y paneles. |
| **Dirección** | `direccion@lucytejada.gov.co` | No | Consulta los 6 paneles de indicadores estratégicos y exporta reportes especializados (CSV, XLSX, PDF). |
| **Educador (Danza)** | `educador.danza@lucytejada.gov.co` | No | Opera exclusivamente sobre sus grupos asignados: programa/cancela sesiones, registra asistencia (`Presente`/`Ausente`), califica evaluaciones (`Bajo=1`, `Intermedio=2`, `Alto=3`) y registra observaciones fechadas en la hoja de vida. |
| **Educador (Teatro)** | `educador.teatro@lucytejada.gov.co` | No | Mismos permisos académicos restringidos a sus grupos asignados de Teatro. |
| **Acudiente** | `acudiente@ejemplo.com` | No | Gestiona registro, matrícula, hoja de vida académica y comunicaciones únicamente de los menores de 18 años vinculados a su cuenta (`Sofía Londoño`). |
| **Estudiante (>18)** | `estudiante.adulto@ejemplo.com` | No | Gestiona su propio acceso, solicita su matrícula en grupos elegibles y consulta su hoja de vida académica (`Mateo Ospina`). |

### ¿Cómo ingresar con los usuarios que requieren MFA (TI y Administrativo)?

Por seguridad, los roles **Representante de TI** y **Personal Administrativo** tienen activado el segundo factor de autenticación (**TOTP de 6 dígitos**). Al ingresar correo y contraseña, el sistema solicitará un código temporal de 6 dígitos que cambia cada 30 segundos:

- **Llave secreta Base32 de TI (`ti@lucytejada.gov.co`):** `JBSWY3DPEHPK3PXP`
- **Llave secreta Base32 de Admin (`admin@lucytejada.gov.co`):** `JBSWY3DPEHPK3PXQ`

Puedes registrar esas llaves en Google Authenticator o generar el código válido del momento en una segunda terminal de PowerShell ejecutando:

```powershell
# Generar código TOTP actual para Representante de TI:
node -e "import('./api/src/services/mfa.js').then(m => console.log('Código TI:', m.generarCodigoTOTP('JBSWY3DPEHPK3PXP')))"

# Generar código TOTP actual para Personal Administrativo:
node -e "import('./api/src/services/mfa.js').then(m => console.log('Código Admin:', m.generarCodigoTOTP('JBSWY3DPEHPK3PXQ')))"
```

---

## Arquitectura y Patrones Implementados

```text
Navegador (React 18 + Vite)  →  API REST (Node.js + Express)  →  SQLite (node:sqlite WAL)
```

```text
GEA_Lucy_Tejada/
├── api/
│   ├── src/
│   │   ├── db/            # schema.sql (con triggers append-only), index.js y seed.js
│   │   ├── jobs/          # outboxWorker.js (reintentos SMTP) y recordatoriosJob.js (24h antes)
│   │   ├── middleware/    # auth.js (RBAC, validación de propiedad de recurso, MFA y auditoría 403)
│   │   ├── observers/     # PublicadorEventos, ObservadorMatricula y ObservadorSeguimiento
│   │   ├── repositories/  # MatriculaRepository.js (transacciones BEGIN IMMEDIATE)
│   │   ├── routes/        # auth, usuarios, privacidad, periodos, matriculas, sesiones, asistencia, evaluaciones, observaciones, mi, dashboard, reportes, migracion
│   │   ├── services/      # matriculas, ValidadorMatricula, mfa, passwords, notificaciones, reportesExport, migracion, auditoria
│   │   └── strategies/    # PoliticaSolicitanteMatricula, PoliticaAdulto y PoliticaMenorConAcudiente
│   └── tests/             # Pruebas automatizadas de seguridad, cupos, ausencias y migración
└── web/
    └── src/
        ├── api/           # Cliente HTTP fetch con manejo de JWT y descarga de archivos
        ├── auth/          # Contexto de sesión y control de cambio obligatorio de clave
        ├── components/    # Layout y MapaZonasWCAG.jsx (mapa interactivo + tabla accesible WCAG 2.1 AA)
        └── pages/         # Login (con MFA), Dashboard (6 paneles), Matrículas, GrupoDetalle, MiAcadémico, HojaDeVida, Periodos, Reportes, Migración y Privacidad
```

### Reglas de Negocio y Tácticas Arquitectónicas Clave

- **Patrón Strategy (Matrículas):** `MatriculaService` selecciona dinámicamente `PoliticaAdulto` (titularidad propia para mayores o iguales a 18 años) o `PoliticaMenorConAcudiente` (vínculo activo con acudiente responsable para menores de 18 años), soportando también matrícula asistida por personal administrativo.
- **Control Atómico de Cupos (ACID):** La validación y reserva del cupo se ejecuta dentro de una transacción `BEGIN IMMEDIATE` en SQLite con actualización condicionada (`WHERE cupos_ocupados < cupos`), garantizando **0 sobrecupos** y máximo 1 matrícula activa por estudiante y periodo.
- **Asistencia y Pérdida de Cupo:** Solo se admiten estados `Presente` y `Ausente`. Las sesiones `cancelada` se excluyen de los porcentajes y del conteo de fallas. Al alcanzar el límite configurado en el periodo (`max_ausencias_perdida_cupo`), el sistema aplica automáticamente el estado `perdida_cupo` y libera el cupo.
- **Patrón Observer + Outbox SMTP:** Los eventos académicos (`MATRICULA_CONFIRMADA`, `PERDIDA_CUPO`, `CAMBIO_HORARIO`, `EVALUACION_REGISTRADA`) persisten notificaciones en la tabla `outbox_notificaciones` dentro de la misma transacción. Un trabajador asíncrono despacha los correos con reintentos exponenciales; si el destinatario es menor de edad, el envío se dirige exclusivamente al correo de su acudiente.
- **Dashboard de 6 Paneles y Accesibilidad WCAG 2.1 AA:** Incluye indicadores de Matrícula, Distribución Geográfica (agregada por barrio/zona sin exponer domicilios individuales + conmutador a tabla accesible para lectores de pantalla), Asistencia, Desempeño (escala 1–3 excluyendo sin evaluar), Programas y Permanencia/Deserción.
- **Reportes Exportables y Migración con Staging:** Exportación filtrada en **CSV, XLSX y PDF** contando participantes únicos. La migración histórica carga lotes CSV en `migracion_staging`, depura y concilia a producción sin migrar contraseñas anteriores (asignando clave temporal).
- **Auditoría Append-Only y Ley 1581 de 2012:** La tabla `auditoria` está protegida mediante triggers SQLite (`BEFORE UPDATE` y `BEFORE DELETE` con `ABORT`) para garantizar inmutabilidad, y los avisos de privacidad están versionados en base de datos.

---

## Variables de Entorno (Opcionales)

| Variable | Valor por defecto | Descripción |
| :--- | :--- | :--- |
| `PORT` | `3000` | Puerto HTTP donde escucha el servidor Express y sirve la app React |
| `DB_PATH` | `api/gea.sqlite` | Ruta del archivo de base de datos SQLite |
| `JWT_SECRET` | `gea-lucy-tejada-secret-2026` | Clave secreta para firmar los tokens JWT |
| `SMTP_HOST` | *(simulado JSON)* | Servidor SMTP real para el envío de notificaciones desde el Outbox |
| `SMTP_PORT` | `587` | Puerto del servidor SMTP |
| `SMTP_USER` / `SMTP_PASS` | *(vacío)* | Credenciales de autenticación SMTP |