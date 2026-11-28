import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { apiFetch } from '../api/client.js';

export default function HojaDeVida() {
  const { estudianteId } = useParams();
  const [hoja, setHoja] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    apiFetch(`/mi/hoja-vida/${estudianteId}`).then(setHoja).catch((err) => setError(err.message));
  }, [estudianteId]);

  if (error) return <div role="alert" className="alert-error">{error}</div>;
  if (!hoja) return <p aria-busy="true">Cargando hoja de vida...</p>;

  return (
    <main className="container">
      <h1>Hoja de Vida Académica — {hoja.estudiante.nombres} {hoja.estudiante.apellidos}</h1>
      <section className="panel-card">
        <h2>Resumen de Asistencia</h2>
        <p>
          Sesiones realizadas: {hoja.asistenciaResumen.total_sesiones_realizadas || 0} |
          Presentes: {hoja.asistenciaResumen.presentes || 0} |
          Ausentes: {hoja.asistenciaResumen.ausentes || 0}
        </p>
      </section>

      <section className="panel-card">
        <h2>Historial de Matrículas</h2>
        <ul>
          {hoja.matriculas.map((m) => (
            <li key={m.id}>
              {m.periodo_nombre} — {m.programa_nombre} ({m.grupo_codigo}, {m.salon}) — Estado: <strong>{m.estado}</strong>
              {m.motivo_retiro && ` (${m.motivo_retiro})`}
            </li>
          ))}
        </ul>
      </section>

      <section className="panel-card">
        <h2>Evaluaciones</h2>
        <ul>
          {hoja.evaluaciones.map((ev) => (
            <li key={ev.id}>{ev.periodo_nombre} — {ev.programa_nombre}: <strong>{ev.nivel} ({ev.puntaje}/3)</strong> — {ev.comentario}</li>
          ))}
        </ul>
      </section>

      <section className="panel-card">
        <h2>Observaciones Fechadas</h2>
        <ul>
          {hoja.observaciones.map((o) => (
            <li key={o.id}>[{o.fecha}] ({o.grupo_codigo} — {o.educador_nombre}): {o.texto}</li>
          ))}
        </ul>
      </section>
    </main>
  );
}