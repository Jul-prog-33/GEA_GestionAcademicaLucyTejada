import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { apiFetch } from '../api/client.js';

export default function GrupoDetalle() {
  const { grupoId } = useParams();
  const [matriculas, setMatriculas] = useState([]);
  const [asistenciaActual,setAsistenciaActual] = useState(null);
  const [sesiones, setSesiones] = useState([]);
  const [fecha, setFecha] = useState('');
  const [horaInicio, setHoraInicio] = useState('15:00');
  const [horaFin, setHoraFin] = useState('17:00');
  const [asistSesionId, setAsistSesionId] = useState('');
  const [asistEstId, setAsistEstId] = useState('');
  const [asistEstado, setAsistEstado] = useState('Presente');
  const [evalMatId, setEvalMatId] = useState('');
  const [evalNivel, setEvalNivel] = useState('Alto');
  const [evalComentario, setEvalComentario] = useState('');
  const [obsEstId, setObsEstId] = useState('');
  const [obsTexto, setObsTexto] = useState('');
  const [mensaje, setMensaje] = useState('');
  const [error, setError] = useState('');

  async function cargarSesiones() {
    const data = await apiFetch(`/grupos/${grupoId}/sesiones`);
    setSesiones(data);
  }

  useEffect(() => {
    cargarSesiones().catch((err) => setError(err.message));
    apiFetch('/grupos/'+grupoId+'/estudiantes?limite=100').then(setMatriculas).catch(err => setError(err.message));
  }, [grupoId]);

  useEffect(() => {
    setAsistEstId('');
    setAsistenciaActual(null);
    if (!asistSesionId) return;
    let vigente=true;
    apiFetch('/asistencia/sesion/'+asistSesionId)
      .then(data => { if (vigente) setAsistenciaActual(data); })
      .catch(err => { if (vigente) setError(err.message); });
    return () => { vigente=false; };
  },[asistSesionId]);

  async function crearSesion(e) {
    e.preventDefault();
    setError('');
    try {
      await apiFetch('/sesiones', {
        method: 'POST',
        body: { grupoId: Number(grupoId), fecha, horaInicio, horaFin }
      });
      setMensaje('Sesión programada.');
      cargarSesiones();
    } catch (err) {
      setError(err.message);
    }
  }

  async function cancelarSesion(id) {
    const motivoCancelacion = window.prompt('Motivo de cancelación (obligatorio):');
    if (!motivoCancelacion) return;
    try {
      await apiFetch(`/sesiones/${id}/cancelar`, { method: 'PATCH', body: { motivoCancelacion } });
      setMensaje('Sesión cancelada. No generará ausencias.');
      cargarSesiones();
    } catch (err) {
      setError(err.message);
    }
  }

  async function registrarAsistencia(e) {
    e.preventDefault();
    setError('');
    try {
      const res = await apiFetch(`/asistencia/sesion/${asistSesionId}`, {
        method: 'POST',
        body: { registros: [{ estudianteId: Number(asistEstId), estado: asistEstado }] }
      });
      setAsistenciaActual(res);
      setMensaje(
        res.perdidasCupo?.length
          ? 'Asistencia registrada. Se aplicó pérdida de cupo por acumulación de ausencias.'
          : 'Asistencia registrada correctamente.'
      );
      cargarSesiones();
    } catch (err) {
      setError(err.message);
    }
  }

  async function registrarEvaluacion(e) {
    e.preventDefault();
    setError('');
    try {
      await apiFetch('/evaluaciones', {
        method: 'POST',
        body: { matriculaId: Number(evalMatId), nivel: evalNivel, comentario: evalComentario }
      });
      setMensaje('Evaluación guardada y notificación encolada.');
    } catch (err) {
      setError(err.message);
    }
  }

  async function registrarObservacion(e) {
    e.preventDefault();
    setError('');
    try {
      await apiFetch('/observaciones', {
        method: 'POST',
        body: { estudianteId: Number(obsEstId), grupoId: Number(grupoId), texto: obsTexto }
      });
      setMensaje('Observación fechada agregada a la hoja de vida.');
      setObsTexto('');
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <main className="container">
      <h1>Seguimiento Académico — Grupo #{grupoId}</h1>
      {mensaje && <div role="status" className="alert-success">{mensaje}</div>}
      {error && <div role="alert" className="alert-error">{error}</div>}

      <section className="panel-card">
        <h2>Sesiones del Grupo</h2>
        <form onSubmit={crearSesion} className="inline-form">
          <input type="date" aria-label="Fecha de sesión" required value={fecha} onChange={(e) => setFecha(e.target.value)} />
          <input type="time" aria-label="Hora inicio" required value={horaInicio} onChange={(e) => setHoraInicio(e.target.value)} />
          <input type="time" aria-label="Hora fin" required value={horaFin} onChange={(e) => setHoraFin(e.target.value)} />
          <button type="submit">Programar sesión</button>
        </form>
        <ul>
          {sesiones.map((s) => (
            <li key={s.id}>
              #{s.id} — {s.fecha} ({s.hora_inicio}-{s.hora_fin}) — <strong>{s.estado}</strong>
              {s.estado === 'programada' && (
                <button type="button" onClick={() => cancelarSesion(s.id)}>Cancelar sesión</button>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section className="panel-card">
        <h2>Registrar Asistencia (Presente / Ausente)</h2>
        {asistenciaActual && <p>{asistenciaActual.registrados} de {asistenciaActual.elegibles} asistencias registradas</p>}
        <form onSubmit={registrarAsistencia} className="inline-form">
          <select aria-label="Sesión" required value={asistSesionId} onChange={e => setAsistSesionId(e.target.value)}>
            <option value="">Seleccione</option>
            {sesiones.filter(s => s.estado !== 'cancelada').map(row => <option key={row.id} value={row.id}>{row.fecha} · {row.hora_inicio}</option>)}
          </select>
          <select aria-label="Estudiante en la sesión" required value={asistEstId} onChange={e => setAsistEstId(e.target.value)}>
            <option value="">Seleccione</option>
            {(asistenciaActual?.estudiantes ?? []).map(row => <option key={row.estudiante_id} value={row.estudiante_id}>{row.nombres} {row.apellidos} · {row.estado ?? "Sin registrar"}</option>)}
          </select>
          <select value={asistEstado} onChange={(e) => setAsistEstado(e.target.value)}>
            <option value="Presente">Presente</option>
            <option value="Ausente">Ausente</option>
          </select>
          <button type="submit">Guardar asistencia</button>
        </form>
      </section>

      <section className="panel-card">
        <h2>Evaluación por Periodo (Bajo=1, Intermedio=2, Alto=3)</h2>
        <form onSubmit={registrarEvaluacion} className="inline-form">
          <select aria-label="Matrícula para evaluación" required value={evalMatId} onChange={e => setEvalMatId(e.target.value)}>
            <option value="">Seleccione</option>
            {matriculas.map(row => <option key={row.matricula_id} value={row.matricula_id}>{row.nombres} {row.apellidos} · {row.estado}</option>)}
          </select>
          <select value={evalNivel} onChange={(e) => setEvalNivel(e.target.value)}>
            <option value="Bajo">Bajo (1)</option>
            <option value="Intermedio">Intermedio (2)</option>
            <option value="Alto">Alto (3)</option>
          </select>
          <input type="text" placeholder="Comentario cualitativo" value={evalComentario} onChange={(e) => setEvalComentario(e.target.value)} />
          <button type="submit">Guardar evaluación</button>
        </form>
      </section>

      <section className="panel-card">
        <h2>Observación Fechada en Hoja de Vida</h2>
        <form onSubmit={registrarObservacion}>
          <select aria-label="Estudiante para observación" required value={obsEstId} onChange={e => setObsEstId(e.target.value)}>
            <option value="">Seleccione</option>
            {matriculas.map(row => <option key={row.estudiante_id} value={row.estudiante_id}>{row.nombres} {row.apellidos}</option>)}
          </select>
          <textarea placeholder="Observación pedagógica..." required value={obsTexto} onChange={(e) => setObsTexto(e.target.value)} />
          <button type="submit">Agregar observación</button>
        </form>
      </section>
    </main>
  );
}