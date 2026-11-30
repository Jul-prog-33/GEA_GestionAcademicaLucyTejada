import { useEffect, useState } from 'react';
import { apiFetch } from '../api/client.js';

export default function Periodos() {
  const [periodos, setPeriodos] = useState([]);
  const [nombre, setNombre] = useState('');
  const [fechaInicio, setFechaInicio] = useState('');
  const [fechaFin, setFechaFin] = useState('');
  const [maxAusencias, setMaxAusencias] = useState(3);
  const [vigente, setVigente] = useState(false);
  const [editando, setEditando] = useState(null);
  const [matriculaInicio, setMatriculaInicio] = useState('');
  const [matriculaFin, setMatriculaFin] = useState('');
  const [pendiente, setPendiente] = useState(false);
  const [cerrando, setCerrando] = useState(null);
  const [error, setError] = useState('');

  async function cargar() {
    setPeriodos(await apiFetch('/periodos'));
  }

  useEffect(() => {
    cargar().catch((err) => setError(err.message));
  }, []);

  function cargarFormulario(periodo = null) {
    setEditando(periodo);
    setNombre(periodo?.nombre ?? '');
    setFechaInicio(periodo?.fecha_inicio?.slice(0, 10) ?? '');
    setFechaFin(periodo?.fecha_fin?.slice(0, 10) ?? '');
    setMatriculaInicio(periodo?.matricula_inicio?.slice(0, 10) ?? '');
    setMatriculaFin(periodo?.matricula_fin?.slice(0, 10) ?? '');
    setMaxAusencias(periodo?.max_ausencias_perdida_cupo ?? 3);
    setVigente(false);
    setError('');
  }

  async function guardarPeriodo(e) {
    e.preventDefault();
    setError('');
    setPendiente(true);
    const body = { nombre, maxAusencias: Number(maxAusencias) };
    if (!editando || fechaInicio !== editando.fecha_inicio.slice(0, 10)) body.fechaInicio = fechaInicio;
    if (!editando || fechaFin !== editando.fecha_fin.slice(0, 10)) body.fechaFin = fechaFin;
    if (matriculaInicio) body.matriculaInicio = matriculaInicio;
    if (matriculaFin) body.matriculaFin = matriculaFin;
    if (!editando) body.vigente = vigente;
    try {
      await apiFetch(editando ? '/periodos/' + editando.id : '/periodos', {
        method: editando ? 'PATCH' : 'POST', body
      });
      cargarFormulario();
      await cargar();
    } catch (err) {
      setError(err.message);
    } finally {
      setPendiente(false);
    }
  }

  async function cambiarEstado(periodo, accion) {
    setError('');
    setPendiente(true);
    try {
      await apiFetch('/periodos/' + periodo.id + '/' + accion, { method: 'POST' });
      setCerrando(null);
      if (editando?.id === periodo.id) cargarFormulario();
      await cargar();
    } catch (err) {
      setError(err.message);
    } finally {
      setPendiente(false);
    }
  }

  return (
    <main className="container">
      <h1>Periodos Académicos</h1>
      {error && <div role="alert" className="alert-error">{error}</div>}
      <form onSubmit={guardarPeriodo} className="panel-card">
        <h2>{editando ? "Editar periodo" : "Nuevo periodo"}</h2>
        <label htmlFor="p-nom">Nombre (ej. 2027-1)</label>
        <input id="p-nom" required value={nombre} onChange={(e) => setNombre(e.target.value)} />
        <label htmlFor="p-ini">Fecha inicio</label>
        <input id="p-ini" disabled={editando?.estado === "active"} type="date" required value={fechaInicio} onChange={(e) => setFechaInicio(e.target.value)} />
        <label htmlFor="p-fin">Fecha fin</label>
        <input id="p-fin" disabled={editando?.estado === "active"} type="date" required value={fechaFin} onChange={(e) => setFechaFin(e.target.value)} />
        <label htmlFor="p-aus">Máx. ausencias para pérdida de cupo</label>
        <input id="p-aus" type="number" min="1" max="200" required value={maxAusencias} onChange={(e) => setMaxAusencias(e.target.value)} />
        <label htmlFor="p-mat-ini">Inicio de matrículas</label>
        <input id="p-mat-ini" type="date" value={matriculaInicio} onChange={(e) => setMatriculaInicio(e.target.value)} />
        <label htmlFor="p-mat-fin">Fin de matrículas</label>
        <input id="p-mat-fin" type="date" value={matriculaFin} onChange={(e) => setMatriculaFin(e.target.value)} />
        {!editando && <label><input type="checkbox" checked={vigente} onChange={(e) => setVigente(e.target.checked)} /> Marcar como vigente</label>}
        <button type="submit" disabled={pendiente}>{editando ? "Guardar cambios" : "Crear periodo"}</button>
        {editando && <button type="button" onClick={() => cargarFormulario()} disabled={pendiente}>Cancelar edición</button>}
      </form>

      <section className="panel-card" aria-label="Periodos registrados">
        {periodos.map((p) => (
          <article key={p.id}>
            <h3>{p.nombre}</h3>
            <p>{p.fecha_inicio} a {p.fecha_fin} · {{ planned: 'Planeado', active: 'Vigente', closed: 'Cerrado' }[p.estado]}</p>
            <p>Máximo de ausencias: {p.max_ausencias_perdida_cupo}</p>
            <div className="actions">
              {p.estado !== 'closed' && <button disabled={pendiente} onClick={() => cargarFormulario(p)}>Editar</button>}
              {p.estado === 'planned' && <button disabled={pendiente} onClick={() => cambiarEstado(p, 'activar')}>Activar</button>}
              {p.estado === 'active' && <button disabled={pendiente} onClick={() => setCerrando(p)}>Cerrar periodo</button>}
            </div>
            {cerrando?.id === p.id && <div>
              <p>Al cerrar {p.nombre}, sus matrículas activas pasarán a finalizadas.</p>
              <button disabled={pendiente} onClick={() => cambiarEstado(p, 'cerrar')}>Confirmar cierre</button>
              <button disabled={pendiente} onClick={() => setCerrando(null)}>Cancelar cierre</button>
            </div>}
          </article>
        ))}
      </section>
    </main>
  );
}
