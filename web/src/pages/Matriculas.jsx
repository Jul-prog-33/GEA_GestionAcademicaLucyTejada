import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { apiFetch } from '../api/client.js';
import { useAuth } from '../auth/AuthContext.jsx';
import { Icon } from '../icons.js';

const limit = 12;
const states = { activa: 'Activa', retirada: 'Retirada', perdida_cupo: 'Pérdida de cupo', finalizada: 'Finalizada' };
const name = person => [person.nombres, person.apellidos].join(' ');

function useResults(path, filters = {}, revision = 0) {
  const query = new URLSearchParams(Object.entries(filters).filter(([, value]) => value !== ''));
  const url = path && (path + (query.size ? '?' + query : ''));
  const [result, setResult] = useState({});
  useEffect(() => {
    if (!url) return;
    const controller = new AbortController();
    const { signal } = controller;
    apiFetch(url, { signal })
      .then(rows => { if (!signal.aborted) setResult({ url, revision, rows }); })
      .catch(err => { if (!signal.aborted) setResult({ url, revision, error: err.message }); });
    return () => controller.abort();
  }, [url, revision]);
  return result.url === url && result.revision === revision ? result : { loading: Boolean(url) };
}

function Results({ result, children, empty = 'No hay registros para esta búsqueda.' }) {
  if (result.loading) return <p className="empty" role="status">Cargando…</p>;
  if (result.error) return <p className="empty" role="alert">{result.error}</p>;
  if (!result.rows?.length) return <p className="empty">{empty}</p>;
  return children(result.rows);
}

function Pagination({ page, change, result }) {
  return <div className="table-footer"><span>Página {page}</span><div className="pagination">
    <button type="button" className="btn secondary" disabled={page === 1 || result.loading} onClick={() => change(page - 1)}>Anterior</button>
    <button type="button" className="btn secondary" disabled={result.rows?.length !== limit || result.loading} onClick={() => change(page + 1)}>Siguiente</button>
  </div></div>;
}

function Search({ label, value, change }) {
  return <label className="search">
    <Icon name="search" /><input aria-label={label} placeholder={label} value={value} maxLength={120} onChange={e => change(e.target.value)} />
  </label>;
}

function GroupFacts({ group }) {
  return <dl className="detail-list">
    <div><dt>Educador</dt><dd>{group.educador_nombre}</dd></div>
    <div><dt>Salón</dt><dd>{group.salon}</dd></div>
    <div><dt>Horario</dt><dd>{group.horario_texto || 'Sin horario publicado'}</dd></div>
    <div><dt>Edad al inicio del periodo</dt><dd>{group.edad_minima}–{group.edad_maxima} años</dd></div>
    <div><dt>Cupos ocupados</dt><dd>{group.cupos_ocupados}/{group.cupos}</dd></div>
    <div><dt>Periodo</dt><dd>{group.periodo}</dd></div>
    {group.matricula_abierta !== undefined && <div><dt>Inscripción</dt><dd>{!group.matricula_abierta ? "Cerrada" : group.cupos_ocupados >= group.cupos ? "Sin cupos" : "Abierta"}</dd></div>}
  </dl>;
}

export default function Matriculas() {
  const { usuario } = useAuth();
  const administrative = usuario?.rol === 'administrativo';
  const dialog = useRef(null);
  const [location, setLocation] = useSearchParams();
  const studentId = location.get('menor') ?? '';
  const [filters, setFilters] = useState({ buscar: '', estado: '', periodoId: '', programaId: '' });
  const [page, setPage] = useState(1);
  const [offerPage, setOfferPage] = useState(1);
  const [offerSearch, setOfferSearch] = useState('');
  const [offerProgram, setOfferProgram] = useState('');
  const [revision, refresh] = useState(0);
  const [action, setAction] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const profiles = useResults(administrative ? null : '/mi/estudiantes');
  const current = profiles.rows?.find(person => String(person.id) === studentId) ?? profiles.rows?.[0];
  const periods = useResults(administrative ? '/periodos' : null, { limite: 100 });
  const programs = useResults('/programas', { limite: 100 });
  const enrollments = useResults(administrative || current ? '/matriculas' : null,
    { ...filters, pagina: page, limite: limit, estudianteId: administrative ? '' : current?.id ?? '' }, revision);
  const offer = useResults(administrative || !current ? null : '/grupos',
    { activo: 1, estudianteId: current?.id ?? '', buscar: offerSearch.trim(), programaId: offerProgram, pagina: offerPage, limite: limit }, revision);

  useEffect(() => {
    if (action && !dialog.current.open) dialog.current.showModal();
  }, [action]);

  function filter(key, value) {
    setPage(1);
    setFilters(previous => ({ ...previous, [key]: value }));
  }

  function show(initial) {
    setError('');
    setNotice('');
    setAction(initial);
  }

  async function save(event, values) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const withdrawing = action.type === 'withdraw';
      await apiFetch(withdrawing ? '/matriculas/' + action.row.id + '/retirar' : '/matriculas', {
        method: 'POST', body: withdrawing ? { motivoRetiro: values.reason.trim() } :
          { estudianteId: values.student.id, grupoId: values.group.id, ...(values.exception.trim() && { excepcion: values.exception.trim() }) }
      });
      dialog.current.close();
      setNotice(withdrawing ? 'Retiro registrado.' : 'Matrícula confirmada.');
      refresh(previous => previous + 1);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return <>
    <header className="page-title"><div>
      <h1>{administrative ? 'Matrículas' : 'Oferta académica y matrículas'}</h1>
      <p>{administrative ? 'Consulta y gestiona las matrículas por periodo y programa.' : 'Explora los grupos disponibles y consulta tu trayectoria.'}</p>
    </div>{administrative && <div className="actions"><button className="btn primary" onClick={() => show({ type: 'create' })}>
      <Icon name="plus" /> Nueva matrícula</button></div>}</header>
    {notice && <p role="status">{notice}</p>}
    {!administrative && <>
      {profiles.loading && <p role="status">Cargando perfiles…</p>}
      {profiles.error && <p role="alert">{profiles.error}</p>}
      {profiles.rows?.length === 0 && <p>No hay estudiantes vinculados a esta cuenta.</p>}
      {usuario?.rol === 'acudiente' && current && <div className="filter-strip"><label>Menor representado
        <select value={current.id} onChange={e => { setLocation({ menor: e.target.value }, { replace: true }); setPage(1); }}>
          {profiles.rows.map(person => <option key={person.id} value={person.id}>{name(person)}</option>)}
        </select>
      </label><Link className="btn ghost" to={"/menores?autorizar=" + current.id}>Gestionar autorización del menor</Link></div>}
      <section aria-labelledby="oferta-title">
        <header className="panel-head"><h2 id="oferta-title">Grupos disponibles</h2></header>
        <div className="filter-strip">
          <Search label="Buscar por código o programa" value={offerSearch} change={value => { setOfferSearch(value); setOfferPage(1); }} />
          <label>Programa <select value={offerProgram} onChange={e => { setOfferProgram(e.target.value); setOfferPage(1); }}>
            <option value="">Todos</option>{programs.rows?.map(p => <option key={p.id} value={p.id}>{p.nombre}</option>)}
          </select></label>
        </div>
        <Results result={offer} empty={current ? 'No hay grupos disponibles para la edad de este menor y los filtros seleccionados.' : 'Registra o selecciona un menor para consultar grupos elegibles.'}>{rows => <div className="catalog-grid">{rows.map(group => {
          const full = group.cupos_ocupados >= group.cupos;
          const open = group.matricula_abierta;
          return <article key={group.id} className="catalog-card panel">
            <header className="panel-head"><div><h3>{group.programa_nombre}</h3><p>{group.codigo}</p></div>
              <span className="pill neutral">{!open ? 'Inscripción cerrada' : full ? 'Sin cupos' : 'Con cupos'}</span></header>
            <GroupFacts group={group} />
            <div className="panel-actions"><button className="btn primary" disabled={!current || full || !open}
              onClick={() => show({ type: 'create', student: current, group })}>Solicitar matrícula</button></div>
          </article>;
        })}</div>}</Results>
        <Pagination page={offerPage} change={setOfferPage} result={offer} />
      </section>
    </>}
    {(administrative || current) && <section className="panel table-panel" aria-label="Matrículas">
      <div className="table-tools">
        <h2>{administrative ? 'Directorio de matrículas' : 'Mis matrículas'}</h2>
        <Search label="Buscar por estudiante o grupo" value={filters.buscar} change={value => filter('buscar', value)} />
        <label>Estado <select value={filters.estado} onChange={e => filter('estado', e.target.value)}>
          <option value="">Todos</option>{Object.entries(states).map(([key, value]) => <option key={key} value={key}>{value}</option>)}
        </select></label>
        {administrative && <label>Periodo <select value={filters.periodoId} onChange={e => filter('periodoId', e.target.value)}>
          <option value="">Todos</option>{periods.rows?.map(p => <option key={p.id} value={p.id}>{p.nombre}</option>)}
        </select></label>}
        {administrative && <label>Programa <select value={filters.programaId} onChange={e => filter('programaId', e.target.value)}>
          <option value="">Todos</option>{programs.rows?.map(p => <option key={p.id} value={p.id}>{p.nombre}</option>)}
        </select></label>}
      </div>
      {periods.error && <p role="alert">{periods.error}</p>}{programs.error && <p role="alert">{programs.error}</p>}
      <Results result={enrollments}>{rows => <div className="table-scroll"><table>
        <thead><tr><th scope="col">Estudiante</th><th scope="col">Programa y grupo</th><th scope="col">Periodo</th>
          <th scope="col">Estado</th>{!administrative && <th scope="col">Sal\u00f3n y horario</th>}<th scope="col">Acciones</th></tr></thead>
        <tbody>{rows.map(row => <tr key={row.id}><th scope="row">{name(row)}</th>
          <td>{row.programa_nombre} · {row.grupo_codigo}</td><td>{row.periodo_nombre}</td>
          <td><span className={'pill ' + (row.estado === 'activa' ? 'success' : 'neutral')}>{states[row.estado]}</span></td>
          {!administrative && <td>{[row.salon, row.horario_texto].filter(Boolean).join(' ? ') || '?'}</td>}
          <td>{row.estado === 'activa' ?
            <button className="btn danger" onClick={() => show({ type: 'withdraw', row })}>{administrative ? 'Retirar' : 'Darse de baja'}</button> :
            administrative && row.estado === 'perdida_cupo' ? <button className="btn secondary"
              onClick={() => show({ type: 'create', student: { ...row, id: row.estudiante_id }, needsException: true })}>
              Registrar excepci\u00f3n</button> : '?'}</td>
        </tr>)}</tbody>
      </table></div>}</Results>
      <Pagination page={page} change={setPage} result={enrollments} />
    </section>}
    <dialog ref={dialog} className="modal" aria-labelledby="enrollment-dialog"
      onClose={() => setAction(null)} onCancel={e => { if (busy) e.preventDefault(); }}>
      {action && <EnrollmentForm action={action} administrative={administrative} busy={busy}
        error={error} guardian={usuario?.rol === "acudiente"} close={() => dialog.current.close()} save={save} />}
    </dialog>
  </>;
}

function EnrollmentForm({ action, administrative, guardian, busy, error, close, save }) {
  const [student, setStudent] = useState(action.student);
  const [group, setGroup] = useState(action.group);
  const [reason, setReason] = useState('');
  const [exception, setException] = useState('');
  const withdrawing = action.type === 'withdraw';
  const [needsException, setNeedsException] = useState(Boolean(action.needsException));
  return <form onSubmit={e => save(e, { student, group, reason, exception: needsException ? exception : '' })}>
    <header className="modal-header"><h2 id="enrollment-dialog">{withdrawing ? (administrative ? 'Confirmar retiro' : 'Confirmar baja del curso') : 'Confirmar matr\u00edcula'}</h2></header>
    <div className="modal-body">
      {error && <p role="alert">{error}</p>}
      {!administrative && error && /privacidad|tratamiento de datos/i.test(error) &&
        <div className="actions">
          <Link className="btn secondary" to="/privacidad">Revisar y aceptar política vigente</Link>
          {guardian && student && <Link className="btn secondary" to={'/menores?autorizar=' + student.id}>Autorizar tratamiento del menor</Link>}
        </div>}
      {withdrawing ? <>
        <p>{name(action.row)} · {action.row.programa_nombre} · {action.row.grupo_codigo}</p>
        <label>{administrative ? 'Motivo de retiro' : 'Motivo para darse de baja'}<textarea required maxLength={120} placeholder="Indique brevemente el motivo" value={reason} onChange={e => setReason(e.target.value)} /></label>
      </> : <>
        {administrative && !action.student ? <EntityPicker path="/estudiantes" label="Estudiante" selected={student}
          select={setStudent} format={person => name(person) + ' · ' + person.numero_doc} /> :
          <p><strong>Estudiante</strong> {name(student)}</p>}
        {!action.group && <EntityPicker path="/grupos" label="Grupo" selected={group} select={setGroup}
          format={row => row.programa_nombre + ' · ' + row.codigo + ' · ' + row.periodo} />}
        {group && <GroupFacts group={group} />}
        {administrative && <>
          <label><input type="checkbox" disabled={action.needsException} checked={needsException}
            onChange={e => setNeedsException(e.target.checked)} /> Excepción por pérdida de cupo</label>
          {needsException && <label>Justificación de la excepción
            <textarea required maxLength={120} value={exception} onChange={e => setException(e.target.value)} /></label>}
        </>}
      </>}
    </div>
    <footer className="modal-footer">
      <button type="button" className="btn secondary" disabled={busy} onClick={close}>Cancelar</button>
      <button className={'btn ' + (withdrawing ? 'danger' : 'primary')} disabled={busy || (withdrawing
        ? !reason.trim() : !student || !group || group.matricula_abierta === false || group.cupos_ocupados >= group.cupos || (needsException && !exception.trim()))}>
        {busy ? 'Guardando\u2026' : withdrawing ? (administrative ? 'Registrar retiro' : 'Confirmar baja') : 'Confirmar matr\u00edcula'}</button>
    </footer>
  </form>;
}

function EntityPicker({ path, label, selected, select, format }) {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const result = useResults(path, { activo: 1, pagina: page, limite: limit, buscar: search.trim() });
  const options = result.rows ?? [];
  const showSelected = selected && !options.some(row => row.id === selected.id);
  return <fieldset>
    <legend>{label}</legend>
    <Search label={'Buscar ' + label.toLowerCase()} value={search} change={value => { setSearch(value); setPage(1); }} />
    <label>{'Seleccionar ' + label.toLowerCase()}
      <select value={selected?.id ?? ''} onChange={e => select(options.find(row => row.id === Number(e.target.value)) ?? (String(selected?.id) === e.target.value ? selected : undefined))}>
        <option value="">Selecciona</option>
        {showSelected && <option value={selected.id}>{format(selected)}</option>}
        {options.map(row => <option key={row.id} value={row.id}>{format(row)}</option>)}
      </select>
    </label>
    {result.loading && <p role="status">Cargando opciones…</p>}
    {result.error && <p role="alert">{result.error}</p>}
    {result.rows?.length === 0 && <p>No hay coincidencias.</p>}
    <Pagination page={page} change={setPage} result={result} />
  </fieldset>;
}
