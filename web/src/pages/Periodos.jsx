import { useEffect, useRef, useState } from 'react';
import { apiFetch } from '../api/client.js';
import { Icon } from '../icons.js';

const labels = { planned: 'Planeado', active: 'Vigente', closed: 'Cerrado' };
const limit = 12;
const defaults = { nombre: '', fechaInicio: '', fechaFin: '', matriculaInicio: '', matriculaFin: '', maxAusencias: 3 };
const fields = [
  ['nombre', 'Nombre del periodo', 'text'], ['fechaInicio', 'Inicio académico', 'date'], ['fechaFin', 'Fin académico', 'date'],
  ['matriculaInicio', 'Inicio de matrículas', 'date'], ['matriculaFin', 'Fin de matrículas', 'date'],
  ['maxAusencias', 'Ausencias para pérdida de cupo', 'number']
];

export default function Periodos() {
  const dialog = useRef(null);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [data, setData] = useState({});
  const [action, setAction] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const params = new URLSearchParams({ pagina: page, limite: limit, buscar: search.trim() });
  if (status) params.set('estado', status);
  const query = params.toString();

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    apiFetch('/periodos?' + query, { signal })
      .then(rows => { if (!signal.aborted) setData({ query, revision, rows }); })
      .catch(err => { if (!signal.aborted) setData({ query, revision, error: err.message }); });
    return () => controller.abort();
  }, [query, revision]);

  useEffect(() => {
    if (action && !dialog.current.open) dialog.current.showModal();
  }, [action]);

  function open(row = null, operation = 'edit') {
    setError('');
    setNotice('');
    setAction({ row, operation, values: row ? {
      nombre: row.nombre, fechaInicio: row.fecha_inicio?.slice(0, 10), fechaFin: row.fecha_fin?.slice(0, 10),
      matriculaInicio: row.matricula_inicio?.slice(0, 10), matriculaFin: row.matricula_fin?.slice(0, 10),
      maxAusencias: row.max_ausencias_perdida_cupo
    } : defaults });
  }

  async function save(event) {
    event.preventDefault();
    if (busy) return;
    const { row, operation, values } = action;
    const base = row ? '/periodos/' + row.id : '/periodos';
    setBusy(true);
    setError('');
    try {
      if (operation === 'edit') {
        const body = { nombre: values.nombre.trim(), maxAusencias: Number(values.maxAusencias) };
        if (!row || values.fechaInicio !== row.fecha_inicio.slice(0, 10)) body.fechaInicio = values.fechaInicio;
        if (!row || values.fechaFin !== row.fecha_fin.slice(0, 10)) body.fechaFin = values.fechaFin;
        if (values.matriculaInicio) body.matriculaInicio = values.matriculaInicio;
        if (values.matriculaFin) body.matriculaFin = values.matriculaFin;
        await apiFetch(base, { method: row ? 'PATCH' : 'POST', body });
      } else {
        await apiFetch(base + '/' + operation, { method: 'POST' });
      }
      setNotice(operation === 'cerrar' ? 'Periodo cerrado y matrículas activas finalizadas.' : 'Periodo guardado.');
      dialog.current.close();
      setRevision(value => value + 1);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const loading = data.query !== query || data.revision !== revision;
  const rows = loading ? [] : data.rows ?? [];
  return <>
    <header className="page-title"><div><h1>Periodos académicos</h1><p>Gestiona el calendario, las inscripciones y el cierre académico.</p></div>
      <div className="actions"><button className="btn primary" onClick={() => open()}><Icon name="plus" /> Nuevo periodo</button></div>
    </header>
    {notice && <p role="status">{notice}</p>}
    <section className="panel table-panel" aria-label="Periodos registrados">
      <div className="table-tools">
        <label className="search"><Icon name="search" /><input aria-label="Buscar periodo" placeholder="Buscar periodo" maxLength={120}
          value={search} onChange={e => { setSearch(e.target.value); setPage(1); }} /></label>
        <label>Estado <select value={status} onChange={e => { setStatus(e.target.value); setPage(1); }}>
          <option value="">Todos</option>{Object.entries(labels).map(([key, label]) => <option value={key} key={key}>{label}</option>)}
        </select></label>
      </div>
      {loading ? <p className="empty" role="status">Cargando periodos…</p> : data.error ? <p className="empty" role="alert">{data.error}</p> :
        !rows.length ? <p className="empty">No hay periodos para esta búsqueda.</p> : <div className="table-scroll"><table>
          <thead><tr><th scope="col">Periodo</th><th scope="col">Fechas académicas</th><th scope="col">Matrículas</th>
            <th scope="col">Estado</th><th scope="col">Acciones</th></tr></thead>
          <tbody>{rows.map(row => <tr key={row.id}><th scope="row">{row.nombre}</th>
            <td>{row.fecha_inicio} – {row.fecha_fin}</td><td>{row.matricula_inicio} – {row.matricula_fin}</td>
            <td><span className={'pill ' + (row.estado === 'active' ? 'success' : 'neutral')}>{labels[row.estado]}</span></td>
            <td><div className="actions">
              {row.estado !== 'closed' && <button className="btn ghost" onClick={() => open(row)}>Editar</button>}
              {row.estado === 'planned' && <button className="btn secondary" onClick={() => open(row, 'activar')}>Activar</button>}
              {row.estado === 'active' && <button className="btn danger" onClick={() => open(row, 'cerrar')}>Cerrar periodo</button>}
            </div></td>
          </tr>)}</tbody>
        </table></div>}
      <div className="table-footer"><span>Página {page}</span><div className="pagination">
        <button className="btn secondary" disabled={page === 1 || loading} onClick={() => setPage(page - 1)}>Anterior</button>
        <button className="btn secondary" disabled={rows.length !== limit || loading} onClick={() => setPage(page + 1)}>Siguiente</button>
      </div></div>
    </section>
    <dialog ref={dialog} className="modal" aria-labelledby="period-dialog" onClose={() => setAction(null)}
      onCancel={e => { if (busy) e.preventDefault(); }}>
      {action && <form onSubmit={save}>
        <header className="modal-header"><h2 id="period-dialog">{action.operation === 'edit' ?
          action.row ? 'Editar periodo' : 'Nuevo periodo' : (action.operation === 'cerrar' ? 'Cerrar ' : 'Activar ') + action.row.nombre}</h2></header>
        <div className="modal-body">
          {error && <p role="alert">{error}</p>}
          {action.operation === 'edit' ? <div className="form-grid">{fields.map(([name, label, type]) => <label key={name}>{label}
            <input type={type} value={action.values[name] ?? ''} required={!name.startsWith('matricula')}
              maxLength={type === 'text' ? 120 : undefined} min={type === 'number' ? 1 : undefined} max={type === 'number' ? 200 : undefined}
              disabled={action.row?.estado === 'active' && (name === 'fechaInicio' || name === 'fechaFin')}
              onChange={e => setAction({ ...action, values: { ...action.values, [name]: e.target.value } })} />
          </label>)}</div> : <p>{action.operation === 'cerrar'
            ? 'Al cerrar el periodo, sus matrículas activas pasarán a finalizadas.'
            : 'Al activar el periodo se validarán los horarios de sus grupos.'}</p>}
        </div>
        <footer className="modal-footer"><button type="button" className="btn secondary" disabled={busy}
          onClick={() => dialog.current.close()}>Cancelar</button><button className="btn primary" disabled={busy}>
            {busy ? 'Guardando…' : action.operation === 'edit' ? 'Guardar periodo' : 'Confirmar'}</button></footer>
      </form>}
    </dialog>
  </>;
}
