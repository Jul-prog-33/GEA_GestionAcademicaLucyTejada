import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiFetch } from '../api/client.js';
import { useAuth } from '../auth/AuthContext.jsx';
import { Icon } from '../icons.js';

const limit = 12;
const days = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
const slot = () => ({ dia: 1, inicio: '', fin: '' });
const numeric = ['programa_id', 'periodo_id', 'educador_id', 'salon_id', 'edad_minima', 'edad_maxima', 'cupos'];

export default function MisGrupos() {
  const { usuario } = useAuth();
  const admin = usuario?.rol === 'administrativo';
  const modal = useRef(null);
  const [search, setSearch] = useState('');
  const [state, setState] = useState('');
  const [page, setPage] = useState(1);
  const [revision, refresh] = useState(0);
  const [result, setResult] = useState({});
  const [catalog, setCatalog] = useState(null);
  const [catalogError, setCatalogError] = useState('');
  const [editor, setEditor] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const params = new URLSearchParams({ pagina: page, limite: limit });
  if (search.trim()) params.set('buscar', search.trim());
  if (state) params.set('activo', state);
  const query = params.toString();

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    apiFetch('/grupos?' + query, { signal })
      .then(rows => { if (!signal.aborted) setResult({ query, revision, rows }); })
      .catch(err => { if (!signal.aborted) setResult({ query, revision, error: err.message }); });
    return () => controller.abort();
  }, [query, revision]);

  useEffect(() => {
    if (!admin) return;
    const controller = new AbortController();
    const { signal } = controller;
    const paths = ['programas', 'periodos', 'educadores', 'salones'];
    Promise.all(paths.map(path => apiFetch('/' + path + '?limite=100', { signal })))
      .then(options => { if (!signal.aborted) setCatalog(Object.fromEntries(paths.map((path, index) => [path, options[index]]))); })
      .catch(err => { if (!signal.aborted) setCatalogError(err.message); });
    return () => controller.abort();
  }, [admin]);

  useEffect(() => {
    if (editor && !modal.current.open) modal.current.showModal();
  }, [editor]);

  function open(record = null) {
    setError('');
    setEditor(record ? { ...record, horarios: record.horarios.length ? record.horarios : [slot()] } :
      { codigo: '', edad_minima: 4, edad_maxima: 130, cupos: '', activo: true, horarios: [slot()] });
  }

  function update(event) {
    const { name, type, value, checked } = event.target;
    setEditor(previous => ({ ...previous, [name]: type === 'checkbox' ? checked : value }));
  }

  function updateSchedule(index, name, value) {
    setEditor(previous => ({ ...previous, horarios: previous.horarios.map((entry, position) =>
      index === position ? { ...entry, [name]: value } : entry) }));
  }

  async function save(event) {
    event.preventDefault();
    if (busy) return;
    setError('');
    if (editor.horarios.some(h => h.inicio >= h.fin)) {
      setError('La hora final de cada franja debe ser posterior a su inicio.');
      return;
    }
    setBusy(true);
    const body = Object.fromEntries(numeric.map(name => [name, Number(editor[name])]));
    Object.assign(body, { codigo: editor.codigo.trim(), activo: Boolean(editor.activo), horarios: editor.horarios });
    try {
      await apiFetch(editor.id ? '/grupos/' + editor.id : '/grupos', { method: editor.id ? 'PATCH' : 'POST', body });
      modal.current.close();
      refresh(value => value + 1);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const loading = result.query !== query || result.revision !== revision;
  const rows = loading ? [] : result.rows ?? [];
  const selectors = [
    ['programa_id', 'Programa', 'programas'], ['periodo_id', 'Periodo', 'periodos'],
    ['educador_id', 'Educador', 'educadores'], ['salon_id', 'Salón', 'salones']
  ];

  return <>
    <header className="page-title"><div><h1>{admin ? 'Grupos académicos' : 'Mis grupos'}</h1>
      <p>{admin ? 'Gestiona la oferta, los cupos y los horarios semanales.' : 'Consulta los grupos asignados y su seguimiento académico.'}</p></div>
      {admin && <div className="actions"><button className="btn primary" disabled={!catalog} onClick={() => open()}>
        <Icon name="plus" /> Nuevo grupo</button></div>}
    </header>
    {catalogError && <p role="alert">No se pudieron cargar los catálogos para editar grupos. {catalogError}</p>}
    <section className="panel table-panel" aria-label="Grupos">
      <div className="table-tools">
        <label className="search"><Icon name="search" /><input aria-label="Buscar por código o programa"
          placeholder="Buscar por código o programa" value={search} maxLength={120}
          onChange={event => { setSearch(event.target.value); setPage(1); }} /></label>
        <label>Estado <select value={state} onChange={event => { setState(event.target.value); setPage(1); }}>
          <option value="">Todos</option><option value="1">Activos</option><option value="0">Inactivos</option>
        </select></label>
      </div>
      {loading ? <p className="empty" role="status">Cargando grupos…</p>
        : result.error ? <p className="empty" role="alert">{result.error}</p>
        : !rows.length ? <p className="empty">No hay grupos para esta búsqueda.</p>
        : <div className="table-scroll"><table>
          <thead><tr><th scope="col">Grupo</th><th scope="col">Periodo</th><th scope="col">Salón y horario</th>
            <th scope="col">Cupos</th><th scope="col">Estado</th><th scope="col">Acciones</th></tr></thead>
          <tbody>{rows.map(group => <tr key={group.id}>
            <th scope="row">{group.codigo}<br /><small>{group.programa_nombre}</small></th>
            <td>{group.periodo}</td><td>{group.salon}<br /><small>{group.horario_texto || 'Sin horario semanal'}</small></td>
            <td>{group.cupos_ocupados}/{group.cupos}</td>
            <td><span className={group.activo ? 'pill success' : 'pill neutral'}>{group.activo ? 'Activo' : 'Inactivo'}</span></td>
            <td><div className="actions"><Link className="btn ghost" to={'/grupos/' + group.id}>Ver grupo</Link>
              {admin && <button className="btn secondary" disabled={!catalog} onClick={() => open(group)}>Editar</button>}</div></td>
          </tr>)}</tbody>
        </table></div>}
      <div className="table-footer"><span>Página {page}</span><div className="pagination">
        <button className="btn secondary" disabled={page === 1 || loading} onClick={() => setPage(page - 1)}>Anterior</button>
        <button className="btn secondary" disabled={rows.length < limit || loading} onClick={() => setPage(page + 1)}>Siguiente</button>
      </div></div>
    </section>
    <dialog ref={modal} className="modal" aria-labelledby="group-editor" onCancel={event => { if (busy) event.preventDefault(); }}
      onClose={() => setEditor(null)}>
      {editor && <form onSubmit={save}>
        <header className="modal-header"><h2 id="group-editor">{editor.id ? 'Editar grupo' : 'Nuevo grupo'}</h2></header>
        <div className="modal-body">
          {error && <p role="alert">{error}</p>}
          <div className="form-grid">
            <label>Código<input name="codigo" required maxLength={120} value={editor.codigo} onChange={update} /></label>
            {selectors.map(([name, label, table]) => <label key={name}>{label}
              <select required name={name} value={editor[name] ?? ''} onChange={update}
                disabled={Boolean(editor.id && ['programa_id', 'periodo_id'].includes(name))}>
                <option value="">Selecciona</option>
                {catalog[table].filter(item => item.id === Number(editor[name]) || (table === 'periodos' ? item.estado !== 'closed' : item.activo))
                  .map(item => <option key={item.id} value={item.id}>{item.nombre}</option>)}
              </select></label>)}
            {[['edad_minima', 'Edad mínima', 4, 130], ['edad_maxima', 'Edad máxima', 4, 130], ['cupos', 'Cupos', 1, 1000]]
              .map(([name, label, min, max]) => <label key={name}>{label}
                <input required type="number" name={name} min={min} max={max} value={editor[name]} onChange={update} /></label>)}
            <label><input type="checkbox" name="activo" checked={Boolean(editor.activo)} onChange={update} /> Grupo activo</label>
          </div>
          <fieldset className="schedule-edit"><legend>Horario semanal</legend>
            {editor.horarios.map((entry, index) => <div className="schedule-row" key={index}>
              <label>Día <select value={entry.dia} onChange={event => updateSchedule(index, 'dia', Number(event.target.value))}>
                {days.map((day, position) => <option key={day} value={position + 1}>{day}</option>)}</select></label>
              <label>Inicio<input required type="time" value={entry.inicio} onChange={event => updateSchedule(index, 'inicio', event.target.value)} /></label>
              <label>Fin<input required type="time" value={entry.fin} onChange={event => updateSchedule(index, 'fin', event.target.value)} /></label>
              <button type="button" className="btn icon" aria-label={'Quitar franja ' + (index + 1)}
                disabled={editor.horarios.length === 1} onClick={() => setEditor({ ...editor, horarios: editor.horarios.filter((_, i) => i !== index) })}>
                <Icon name="close" /></button>
            </div>)}
            <button type="button" className="btn secondary" disabled={editor.horarios.length >= 28}
              onClick={() => setEditor({ ...editor, horarios: [...editor.horarios, slot()] })}><Icon name="plus" /> Añadir franja</button>
          </fieldset>
        </div>
        <div className="modal-footer">
          <button type="button" className="btn secondary" disabled={busy} onClick={() => modal.current.close()}>Cancelar</button>
          <button className="btn primary" disabled={busy}>{busy ? 'Guardando…' : 'Guardar grupo'}</button>
        </div>
      </form>}
    </dialog>
  </>;
}
