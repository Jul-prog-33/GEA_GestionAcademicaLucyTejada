# Guion de demostración (≈ 15 minutos)

Antes de empezar: `npm run seed` y `npm start`; abrir http://localhost:3001. Contraseña de todos los usuarios demo: `Lucy2026!`.
Cada paso indica el criterio de aceptación del Documento de Visión y Alcance (§6.1) que demuestra.

## 1. Gestión académica — Release 1.0

1. **Personal administrativo** (`administrativo@lucytejada.test`) — *criterios 1, 2, 3*
   - Inicio de sesión y menú propio del rol.
   - *Programas*: se ven los 7 programas del caso. *Grupos*: crear uno con cupo 3.
   - *Estudiantes → Registrar y matricular*: registrar una estudiante y matricularla en el grupo; **copiar la clave temporal** (se muestra una sola vez).
   - *Matrículas*: elegir **Danza · Danza Infantil** (cupo 4 de 4, «Grupo lleno») e intentar matricular a otra persona → **«El grupo no tiene cupos disponibles»**.
2. **Estudiante nueva** — iniciar sesión con la clave temporal → el sistema obliga a **cambiarla** (política: 8+ caracteres, mayúscula, número y carácter especial).
3. **Educador** (`educador@lucytejada.test`) — *criterios 4, 5, 6*
   - *Mis grupos* → un grupo → **Asistencia**: elegir la fecha y guardar. Volver a guardar el mismo día actualiza sin duplicar.
   - **Evaluación cualitativa**: estudiante, indicador, valoración y comentario.
4. **Estudiante** (`estudiante@lucytejada.test`) — *criterio 7*: *Mi información* muestra matrícula, grupo, educador, horario, salón y progreso. *Mi perfil*: actualizar teléfono y barrio.

## 2. Administración y consultas — Release 1.1

5. **Personal administrativo** — *criterio 8*
   - *Estudiantes*: filtros por programa, grupo, género, barrio y ciudad.
   - *Reportes*: descargar el CSV de estudiantes (abre en Excel) y el de asistencia de un grupo.
   - *Dashboard*: matrículas, género, asistencia por grupo/mes/educador, evaluaciones y deserción (cada gráfica tiene su tabla de datos).
6. **Administrador** (`admin@lucytejada.test`): *Usuarios* (crear, desactivar) y *Auditoría* (accesos fallidos y acciones, con filtros).

## 3. Escenarios — alquiler y reserva — Release 1.2

7. **Responsable de escenarios** (`resp.escenarios@lucytejada.test`) — *criterio 9*: *Escenarios* (Auditorio Lucy Tejada, Teatro Municipal Santiago Londoño, Salón de la Ciudadanía, Expo-rampa…); registrar uno nuevo.
8. **Solicitante** (`solicitante@lucytejada.test`) — *criterios 10, 11, 13*
   - *Escenarios → Disponibilidad* del Auditorio en la fecha de la reserva aprobada: se ve ocupado; consultar un horario libre.
   - *Solicitar escenario*; luego *Mis solicitudes* con los estados (Pendiente, En revisión, Aprobada, Rechazada, Finalizada).
9. **Responsable de escenarios** — *criterios 12, 14*
   - *Solicitudes de escenarios*: aprobar «Función de teatro infantil»; rechazar con observación.
   - Aprobar **«Ensayo general de obra de teatro»** (se cruza con el concierto ya aprobado) → **«El escenario ya tiene una reserva aprobada en ese horario»**. Es la regla central: nunca hay dos reservas aprobadas superpuestas.

## 4. Mantenimiento preventivo y correctivo

10. **Solicitante de mantenimiento** (`sol.mantenimiento@lucytejada.test`) — *criterio 15*: *Mantenimiento → Nueva solicitud* sobre un escenario o bien (ascensor, planta eléctrica, motobomba, alarma, sillería, luminarias).
11. **Responsable de mantenimiento** (`resp.mantenimiento@lucytejada.test`) — *criterios 16 a 20*
    - Abrir la solicitud nueva → **Pasar a revisión** → **clasificar** (preventivo/correctivo).
    - **Asignarme** la solicitud, o **remitir** a otra dependencia (solo se registra; no hay integración).
    - **Iniciar trabajo** → **Finalizar** con descripción obligatoria y evidencia (foto/PDF ≤ 5 MB o referencia de texto).
    - *Historial de mantenimiento*: por escenario o por bien (ver el del ascensor, con sus 5 estados).

## Cierre

- Mostrar `npm test`: pruebas automáticas, incluidas las **20 pruebas de aceptación**, una por criterio.
- Mencionar lo que queda fuera por decisión del alcance: pagos, contratos, integraciones, correo real, app móvil e IA.
