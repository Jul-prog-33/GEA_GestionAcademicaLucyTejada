import { useEffect, useRef, useState } from 'react';
import { apiFetch } from '../api/client.js';
import { Icon } from '../icons.js';

const pageSize = 12;
const emptyForm = { nombre: '', codigo: '', descripcion: '' };

export default function Programas() {
  const dialog = useRef(null);
  const [search, setSearch] = useState('');
  const [activity, setActivity] = useState('');
  const [page, setPage] = useState(1);
  const [revision, refresh] = useState(0);
  const [result, setResult] = useState({});
  const [editor, setEditor] = useState(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const params = new URLSearchParams({ pagina: page, limite: pageSize });
  if (search.trim()) params.set('buscar', search.trim());
  if (activity) params.set('activo', activity);
  const query = params.toString();

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    apiFetch('/programas?' + query, { signal })
      .then(rows => { if (!signal.aborted) setResult({ query, revision, rows }); })
      .catch(error => { if (!signal.aborted) setResult({ query, revision, error: error.message }); });
    return () => controller.abort();
  }, [query, revision]);

  useEffect(() => {
    if (editor && !dialog.current.open) dialog.current.showModal();
  }, [editor]);

  function open(record = null, confirming = false) {
    setActionError('');
    setEditor({
      record, confirming,
      form: record ? { nombre: record.nombre, codigo: record.codigo ?? '', descripcion: record.descripcion ?? '' } : emptyForm
    });
  }

  async function save(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setActionError('');
    const { record, confirming, form } = editor;
    const body = confirming ? { activo: !record.activo } : { nombre: form.nombre.trim(), descripcion: form.descripcion.trim() };
    if (!confirming && form.codigo.trim()) body.codigo = form.codigo.trim();
    try {
      await apiFetch(record ? '/programas/' + record.id : '/programas', { method: record ? 'PATCH' : 'POST', body });
      dialog.current.close();
      refresh(value => value + 1);
    } catch (error) {
      setActionError(error.message);
    } finally {
      setBusy(false);
    }
  }

  async function activate(record) {
    if (busy) return;
    setBusy(true);
    setActionError('');
    try {
      await apiFetch('/programas/' + record.id, { method: 'PATCH', body: { activo: true } });
      refresh(value => value + 1);
    } catch (error) {
      setActionError(error.message);
    } finally {
      setBusy(false);
    }
  }

  function update(event) {
    setEditor({ ...editor, form: { ...editor.form, [event.target.name]: event.target.value } });
  }

  const loading = result.query !== query || result.revision !== revision;
  const rows = loading ? [] : result.rows ?? [];
  return <>
    <header className="page-title">
      <div><h1>Programas formativos</h1><p>Gestiona los programas de formación artística.</p></div>
      <div className="actions"><button className="btn primary" onClick={() => open()}><Icon name="plus" /> Nuevo programa</button></div>
    </header>
    {!editor && actionError && <p role="alert">{actionError}</p>}
    <section className="panel table-panel" aria-label="Programas">
      <div className="table-tools">
        <label className="search"><Icon name="search" /><input value={search} maxLength={120}
          onChange={event => { setSearch(event.target.value); setPage(1); }}
          placeholder="Buscar programa" aria-label="Buscar programa" /></label>
        <label>Estado <select value={activity} onChange={event => { setActivity(event.target.value); setPage(1); }}>
          <option value="">Todos</option><option value="1">Activos</option><option value="0">Inactivos</option>
        </select></label>
      </div>
      {loading ? <p className="empty" role="status">Cargando programas…</p>
        : result.error ? <p className="empty" role="alert">{result.error}</p>
        : rows.length === 0 ? <p className="empty">No hay programas para esta página.</p>
        : <div className="table-scroll"><table>
          <thead><tr><th scope="col">Programa</th><th scope="col">Código</th><th scope="col">Descripción</th><th scope="col">Estado</th><th scope="col">Acciones</th></tr></thead>
          <tbody>{rows.map(record => <tr key={record.id}>
            <th scope="row">{record.nombre}</th><td>{record.codigo}</td><td>{record.descripcion || '—'}</td>
            <td><span className={record.activo ? 'pill success' : 'pill neutral'}>{record.activo ? 'Activo' : 'Inactivo'}</span></td>
            <td><div className="actions">
              <button className="btn ghost" aria-label={'Editar ' + record.nombre} onClick={() => open(record)}><Icon name="edit" /></button>
              <button className="btn secondary" disabled={busy} onClick={() => record.activo ? open(record, true) : activate(record)}>{record.activo ? 'Desactivar' : 'Activar'}</button>
            </div></td>
          </tr>)}</tbody>
        </table></div>}
      <div className="table-footer"><span>Página {page}</span><div className="pagination">
        <button className="btn secondary" disabled={page === 1 || loading} onClick={() => setPage(page - 1)}>Anterior</button>
        <button className="btn secondary" disabled={rows.length < pageSize || loading} onClick={() => setPage(page + 1)}>Siguiente</button>
      </div></div>
    </section>
    <dialog ref={dialog} className="modal" aria-labelledby="program-editor" onCancel={event => { if (busy) event.preventDefault(); }}
      onClose={() => { setEditor(null); setActionError(''); }}>
      {editor && <form onSubmit={save}>
        <header className="modal-header"><h2 id="program-editor">{editor.confirming
          ? (editor.record.activo ? 'Desactivar ' : 'Activar ') + editor.record.nombre
          : editor.record ? 'Editar programa' : 'Nuevo programa'}</h2></header>
        <div className="modal-body">
          {actionError && <p role="alert">{actionError}</p>}
          {editor.confirming ? <p>{editor.record.activo
            ? 'El programa dejará de estar disponible para nuevos grupos.'
            : 'El programa volverá a estar disponible para nuevos grupos.'}</p>
            : <div className="form-grid">
              <label>Nombre<input name="nombre" value={editor.form.nombre} onChange={update} maxLength={120} required /></label>
              <label>Código<input name="codigo" value={editor.form.codigo} onChange={update} /></label>
              <label>Descripción<textarea name="descripcion" value={editor.form.descripcion} onChange={update} /></label>
            </div>}
        </div>
        <div className="modal-footer">
          <button type="button" className="btn secondary" disabled={busy} onClick={() => dialog.current.close()}>Cancelar</button>
          <button className="btn primary" disabled={busy}>{busy ? 'Guardando…' : editor.confirming ? 'Confirmar' : 'Guardar programa'}</button>
        </div>
      </form>}
    </dialog>
  </>;
}
