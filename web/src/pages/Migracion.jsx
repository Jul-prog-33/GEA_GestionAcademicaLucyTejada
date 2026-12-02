import { useEffect, useRef, useState } from 'react';
import { apiFetch } from '../api/client.js';
import { useAuth } from '../auth/AuthContext.jsx';
import { useCarga } from '../hooks.js';
import { Icon } from '../icons.js';

const limit = 15;
const labels = {
  tipo_doc: 'Tipo de documento', numero_doc: 'Número de documento', nombres: 'Nombres', apellidos: 'Apellidos',
  fecha_nacimiento: 'Fecha de nacimiento', genero: 'Género', barrio_zona: 'Barrio o zona', ciudad_origen: 'Ciudad de origen',
  grupo_codigo: 'Código de grupo', estado: 'Estado', nivel: 'Nivel', presentes: 'Presencias', ausentes: 'Ausencias'
};
const name = row => [row.nombres, row.apellidos].filter(Boolean).join(' ') || 'Sin nombre registrado';

function Pages({ page, update, query }) {
  return <div className="table-footer"><span>Página {page}</span><div className="pagination">
    <button className="btn secondary" disabled={page <= 1 || query.cargando} onClick={() => update(page - 1)}>Anterior</button>
    <button className="btn secondary" disabled={query.cargando || query.datos?.length !== limit}
      onClick={() => update(page + 1)}>Siguiente</button>
  </div></div>;
}

function Read({ result, empty, children }) {
  return result.cargando ? <p role="status" className="empty">Cargando…</p> :
    result.error ? <p role="alert">{result.error}</p> : result.datos?.length ? children(result.datos) : <p className="empty">{empty}</p>;
}

export default function Migracion() {
  const { usuario } = useAuth();
  const ti = usuario?.rol === 'ti';
  const canReconcile = ti || usuario?.rol === 'administrativo';
  const dialog = useRef(null);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [identitySearch, setIdentitySearch] = useState('');
  const [identityPage, setIdentityPage] = useState(1);
  const [selected, setSelected] = useState(null);
  const [errorPage, setErrorPage] = useState(1);
  const [action, setAction] = useState(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const batches = useCarga(signal => apiFetch('/migracion/lotes?' + new URLSearchParams({
    buscar: search.trim(), pagina: page, limite: limit
  }), { signal }), [search, page]);
  const periods = useCarga(signal => apiFetch('/periodos?estado=closed&limite=100', { signal }), []);
  const batch = selected && (batches.datos?.find(row => row.lote_id === selected.lote_id) ?? selected);
  const batchPath = batch && '/migracion/lotes/' + encodeURIComponent(batch.lote_id);
  const issues = useCarga(signal => batchPath ? apiFetch(batchPath + '/errores?pagina=' + errorPage + '&limite=' + limit, { signal }) :
    Promise.resolve([]), [batchPath, errorPage]);
  const identities = useCarga(signal => ti ? apiFetch('/migracion/identidades?' +
    new URLSearchParams({ buscar: identitySearch.trim(), pagina: identityPage, limite: limit }), { signal }) :
    Promise.resolve([]), [ti, identitySearch, identityPage]);

  useEffect(() => {
    if (action && !dialog.current.open) dialog.current.showModal();
  }, [action]);

  function open(next) {
    setError('');
    setMessage('');
    setAction(next);
  }

  async function mutate(event, candidate) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      let result;
      switch (action.mode) {
        case 'upload': {
          const form = new FormData(event.currentTarget);
          form.append('loteId', crypto.randomUUID());
          result = await apiFetch('/migracion/staging', { method: 'POST', body: form, isFormData: true });
          setSelected(result);
          setPage(1);
          setSearch('');
          setErrorPage(1);
          setMessage('Archivo validado. ' + result.validos + ' filas válidas y ' + result.errores + ' con errores.');
          break;
        }
        case 'correct':
          result = await apiFetch(batchPath, { method: 'PATCH', body: { filas: [{ numero: action.row.numero, datos: action.values }] } });
          setSelected(result);
          setErrorPage(1);
          setMessage('Fila revalidada. Quedan ' + result.errores + ' filas con errores.');
          break;
        case 'reconcile':
          result = await apiFetch('/migracion/conciliar/' + encodeURIComponent(batch.lote_id), { method: 'POST' });
          setSelected(result);
          setMessage('Conciliación registrada. Filas incorporadas: ' + result.incorporados + '.');
          break;
        case 'link':
          result = await apiFetch('/migracion/identidades/' + action.identity.id + '/vincular', { method: 'POST',
            body: { estudianteId: Number(candidate) } });
          setMessage('Registros vinculados: ' + result.vinculados + '.');
          setIdentityPage(1);
          identities.recargar();
          break;
      }
      dialog.current.close();
      batches.recargar();
      issues.recargar();
      if (action.mode === 'reconcile') identities.recargar();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return <>
    <header className="page-title"><div><h1>Migración histórica</h1><p>Carga, corrige y concilia registros académicos históricos.</p></div>
      <div className="actions"><button className="btn primary" onClick={() => open({ mode: 'upload' })}><Icon name="upload" /> Cargar archivo</button></div>
    </header>
    {message && <p role="status">{message}</p>}
    <section className="panel table-panel" aria-label="Lotes">
      <div className="table-tools"><h2>Lotes cargados</h2>
        <label className="search">Buscar lote <input maxLength={120} value={search}
          onChange={e => { setSearch(e.target.value); setPage(1); }} /></label></div>
      <Read result={batches} empty="No hay lotes en esta página.">{rows => <div className="table-scroll"><table>
        <thead><tr><th scope="col">Periodo y procedencia</th><th scope="col">Válidas</th><th scope="col">Errores</th>
          <th scope="col">Conciliadas</th><th scope="col">Acciones</th></tr></thead>
        <tbody>{rows.map(row => <tr key={row.lote_id}><th scope="row">{row.periodo_origen} · {row.procedencia}<br /><small>{row.lote_id}</small></th>
          <td>{row.validos}</td><td>{row.errores}</td><td>{row.conciliados}</td><td><button aria-pressed={batch?.lote_id === row.lote_id}
            className="btn secondary" onClick={() => { setSelected(row); setErrorPage(1); }}>Revisar lote</button></td></tr>)}</tbody>
      </table></div>}</Read>
      <Pages page={page} update={setPage} query={batches} />
    </section>
    {batch && <section className="panel table-panel">
      <div className="table-tools"><div><h2>Validación del lote</h2><p>{batch.periodo_origen} · {batch.procedencia} · {batch.errores} errores</p></div>
        {canReconcile && <button className="btn primary" disabled={!batch.validos || Boolean(batch.errores)}
          onClick={() => open({ mode: 'reconcile' })}>Conciliar lote</button>}</div>
      <Read result={issues} empty="No hay errores en esta página.">{rows => <div className="table-scroll"><table>
        <thead><tr><th scope="col">Fila</th><th scope="col">Documento</th><th scope="col">Errores</th><th scope="col">Acciones</th></tr></thead>
        <tbody>{rows.map(row => <tr key={row.numero}><th scope="row">{row.numero}</th><td>{row.datos.numero_doc}</td>
          <td><ul>{row.errores.map((issue, i) => <li key={i}>{typeof issue === 'string' ? issue : [issue.campo, issue.mensaje || issue.message].filter(Boolean).join(' · ')}</li>)}</ul></td>
          <td><button className="btn secondary" onClick={() => open({ mode: 'correct', row, values: row.datos })}>Corregir</button></td></tr>)}</tbody>
      </table></div>}</Read>
      <Pages page={errorPage} update={setErrorPage} query={issues} />
    </section>}
    {ti && <section className="panel table-panel">
      <div className="table-tools"><h2>Identidades sin vincular</h2><label className="search">Buscar por documento
        <input maxLength={120} value={identitySearch} onChange={e => { setIdentitySearch(e.target.value); setIdentityPage(1); }} /></label></div>
      <Read result={identities} empty="No hay identidades pendientes en esta página.">{rows => <div className="table-scroll"><table>
        <thead><tr><th scope="col">Documento</th><th scope="col">Registros pendientes</th><th scope="col">Acciones</th></tr></thead>
        <tbody>{rows.map(row => <tr key={row.id}><th scope="row">{row.tipo_doc} {row.numero_doc}</th><td>{row.pendientes}</td>
          <td><button className="btn secondary" onClick={() => open({ mode: 'link', identity: row })}>Revisar coincidencias</button></td></tr>)}</tbody>
      </table></div>}</Read>
      <Pages page={identityPage} update={setIdentityPage} query={identities} />
    </section>}
    <dialog ref={dialog} className="modal" aria-labelledby="migration-dialog" onClose={() => setAction(null)}
      onCancel={e => { if (busy) e.preventDefault(); }}>
      {action?.mode === 'link' ? <IdentityEditor id={action.identity.id} busy={busy} error={error}
        close={() => dialog.current.close()} submit={mutate} /> : action && <form onSubmit={mutate}>
        <header className="modal-header"><h2 id="migration-dialog">{{ upload: 'Cargar archivo histórico', correct: 'Corregir fila ' + action.row?.numero,
          reconcile: 'Confirmar conciliación' }[action.mode]}</h2></header>
        <div className="modal-body">
          {error && <p role="alert">{error}</p>}
          {action.mode === 'upload' ? <div className="form-grid">
            {periods.error && <p role="alert">{periods.error}</p>}
            <label>Periodo de origen <select required name="periodoOrigen"><option value="">Selecciona un periodo cerrado</option>
              {periods.datos?.map(row => <option key={row.id} value={row.nombre}>{row.nombre}</option>)}</select></label>
            <label>Procedencia <input name="procedencia" required maxLength={120} /></label>
            <label className="upload-zone">Archivo CSV o XLSX<input name="archivo" type="file" accept=".csv,.xlsx" required /></label>
          </div> : action.mode === 'correct' ? <div className="form-grid">{Object.entries(labels).map(([key, label]) =>
            <label key={key}>{label}<input value={action.values[key] ?? ''} maxLength={1000}
              onChange={e => setAction({ ...action, values: { ...action.values, [key]: e.target.value } })} /></label>)}</div> :
            <p>Se incorporarán {batch.validos} registros validados del periodo {batch.periodo_origen}.</p>}
        </div>
        <Footer busy={busy} close={() => dialog.current.close()} label={{ upload: 'Validar archivo', correct: 'Revalidar fila', reconcile: 'Confirmar conciliación' }[action.mode]} />
      </form>}
    </dialog>
  </>;
}

function Footer({ busy, close, label, disabled }) {
  return <footer className="modal-footer"><button type="button" className="btn secondary" disabled={busy} onClick={close}>Cancelar</button>
    <button className="btn primary" disabled={busy || disabled}>{busy ? 'Procesando…' : label}</button></footer>;
}

function IdentityEditor({ id, busy, error, submit, close }) {
  const detail = useCarga(signal => apiFetch('/migracion/identidades/' + id, { signal }), [id]);
  const [candidate, setCandidate] = useState('');
  return <form onSubmit={e => submit(e, candidate)}>
    <header className="modal-header"><h2 id="migration-dialog">Vincular identidad histórica</h2></header>
    <div className="modal-body">
      {detail.cargando && <p role="status">Cargando coincidencias…</p>}
      {(error || detail.error) && <p role="alert">{error || detail.error}</p>}
      {detail.datos && <>
        <p>{detail.datos.identidad.tipo_doc} {detail.datos.identidad.numero_doc}</p>
        <div className="timeline">{detail.datos.registros.map(row => <article key={row.id}>
          <h3>{name(row)}</h3><p>{row.fecha_nacimiento || 'Fecha sin registrar'} · {row.periodo_origen} · {row.procedencia}</p>
        </article>)}</div>
        {detail.datos.candidatos.length ? <label>Participante coincidente
          <select required value={candidate} onChange={e => setCandidate(e.target.value)}><option value="">Selecciona</option>
            {detail.datos.candidatos.map(row => <option key={row.id} value={row.id}>{name(row)} · {row.fecha_nacimiento}</option>)}</select>
        </label> : <p>No hay coincidencias autorizadas para este documento.</p>}
        <p>Confirma la identidad antes de incorporar estos antecedentes a la hoja de vida.</p>
      </>}
    </div>
    <Footer busy={busy} close={close} label="Confirmar vínculo" disabled={!candidate} />
  </form>;
}
