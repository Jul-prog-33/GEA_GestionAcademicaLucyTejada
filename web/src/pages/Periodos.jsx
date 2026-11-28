import { useEffect, useState } from 'react';
import { apiFetch } from '../api/client.js';

export default function Periodos() {
  const [periodos, setPeriodos] = useState([]);
  const [nombre, setNombre] = useState('');
  const [fechaInicio, setFechaInicio] = useState('');
  const [fechaFin, setFechaFin] = useState('');
  const [maxAusencias, setMaxAusencias] = useState(3);
  const [vigente, setVigente] = useState(true);
  const [error, setError] = useState('');

  async function cargar() {
    setPeriodos(await apiFetch('/periodos'));
  }

  useEffect(() => {
    cargar().catch((err) => setError(err.message));
  }, []);

  async function crearPeriodo(e) {
    e.preventDefault();
    setError('');
    try {
      await apiFetch('/periodos', {
        method: 'POST',
        body: { nombre, fechaInicio, fechaFin, maxAusencias: Number(maxAusencias), vigente }
      });
      setNombre('');
      cargar();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <main className="container">
      <h1>Periodos Académicos</h1>
      {error && <div role="alert" className="alert-error">{error}</div>}
      <form onSubmit={crearPeriodo} className="panel-card">
        <label htmlFor="p-nom">Nombre (ej. 2027-1)</label>
        <input id="p-nom" required value={nombre} onChange={(e) => setNombre(e.target.value)} />
        <label htmlFor="p-ini">Fecha inicio</label>
        <input id="p-ini" type="date" required value={fechaInicio} onChange={(e) => setFechaInicio(e.target.value)} />
        <label htmlFor="p-fin">Fecha fin</label>
        <input id="p-fin" type="date" required value={fechaFin} onChange={(e) => setFechaFin(e.target.value)} />
        <label htmlFor="p-aus">Máx. ausencias para pérdida de cupo</label>
        <input id="p-aus" type="number" min="1" required value={maxAusencias} onChange={(e) => setMaxAusencias(e.target.value)} />
        <label><input type="checkbox" checked={vigente} onChange={(e) => setVigente(e.target.checked)} /> Marcar como vigente</label>
        <button type="submit">Crear periodo</button>
      </form>

      <ul>
        {periodos.map((p) => (
          <li key={p.id}>{p.nombre} ({p.fecha_inicio} a {p.fecha_fin}) — Máx. ausencias: {p.max_ausencias_perdida_cupo} {p.vigente ? ' [VIGENTE]' : ''}</li>
        ))}
      </ul>
    </main>
  );
}