import { useEffect, useState } from 'react';
import { apiFetch } from '../api/client.js';
import MapaZonasWCAG from '../components/MapaZonasWCAG.jsx';

export default function Dashboard() {
  const [periodos, setPeriodos] = useState([]);
  const [periodoId, setPeriodoId] = useState('');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    apiFetch('/periodos').then(setPeriodos).catch(() => {});
  }, []);

  useEffect(() => {
    const query = periodoId ? `?periodoId=${periodoId}` : '';
    apiFetch(`/dashboard${query}`)
      .then(setData)
      .catch((err) => setError(err.message));
  }, [periodoId]);

  if (error) return <div role="alert" className="alert-error">{error}</div>;
  if (!data) return <p aria-busy="true">Cargando indicadores...</p>;

  return (
    <main className="container">
      <header className="page-header">
        <h1>Paneles de Indicadores — GEA Lucy Tejada</h1>
        <label htmlFor="filtro-periodo">
          Periodo:
          <select id="filtro-periodo" value={periodoId} onChange={(e) => setPeriodoId(e.target.value)}>
            <option value="">Todos los periodos</option>
            {periodos.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
          </select>
        </label>
      </header>

      <div className="dashboard-grid">
        <section className="panel-card" aria-labelledby="p1">
          <h2 id="p1">1. Matrícula</h2>
          <p>Total matrículas: <strong>{data.matricula.total_matriculas}</strong></p>
          <p>Participantes únicos: <strong>{data.matricula.participantes_unicos}</strong></p>
          <p>Activas: <strong>{data.matricula.activas || 0}</strong></p>
        </section>

        <section className="panel-card" aria-labelledby="p3">
          <h2 id="p3">3. Asistencia (sin sesiones canceladas)</h2>
          <p>Porcentaje global: <strong>{data.asistencia.porcentaje_asistencia ?? 'N/D'}%</strong></p>
          <p>Presentes: {data.asistencia.presentes || 0} | Ausentes: {data.asistencia.ausentes || 0}</p>
        </section>

        <section className="panel-card" aria-labelledby="p4">
          <h2 id="p4">4. Desempeño (Escala 1–3)</h2>
          <p>Índice promedio: <strong>{data.desempeno.promedio_puntaje ?? 'Sin evaluaciones'}</strong></p>
          <p>Alto (3): {data.desempeno.nivel_alto || 0} | Intermedio (2): {data.desempeno.nivel_intermedio || 0} | Bajo (1): {data.desempeno.nivel_bajo || 0}</p>
        </section>

        <section className="panel-card" aria-labelledby="p6">
          <h2 id="p6">6. Permanencia y Deserción</h2>
          <p>Tasa de permanencia: <strong>{data.permanencia.tasa_permanencia ?? 0}%</strong></p>
          <p>Retiros con motivo: {data.permanencia.retirados || 0} | Pérdida de cupo: {data.permanencia.perdida_cupo || 0}</p>
        </section>
      </div>

      <MapaZonasWCAG datos={data.distribucionGeografica} />

      <section className="panel-card" aria-labelledby="p5">
        <h2 id="p5">5. Programas (7 Programas Oficiales)</h2>
        <table>
          <thead>
            <tr>
              <th scope="col">Programa</th>
              <th scope="col">Grupos Activos</th>
              <th scope="col">Cupos Ocupados / Totales</th>
            </tr>
          </thead>
          <tbody>
            {data.programas.map((pr) => (
              <tr key={pr.id}>
                <td>{pr.nombre}</td>
                <td>{pr.total_grupos}</td>
                <td>{pr.cupos_ocupados} / {pr.cupos_totales}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </main>
  );
}