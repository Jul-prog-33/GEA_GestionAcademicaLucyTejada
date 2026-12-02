import { useEffect, useState } from 'react';
import { apiFetch, descargarArchivo } from '../api/client.js';
import { useAuth } from '../auth/AuthContext.jsx';
import { useCarga } from '../hooks.js';
import { Icon } from '../icons.js';
import FiltrosAcademicos, { academicFilters } from '../components/FiltrosAcademicos.jsx';

const limit = 12;
const statuses = { pendiente: 'En cola', procesando: 'Generando', listo: 'Disponible', fallido: 'Fallido' };
const detail = [['periodo', 'Periodo'], ['programa', 'Programa'], ['grupo', 'Grupo'], ['estudiante', 'Estudiante'],
  ['barrio_zona', 'Barrio o zona'], ['estado_matricula', 'Estado'], ['nivel_desempeno', 'Desempeño'],
  ['asistencias', 'Asistencias'], ['ausencias', 'Ausencias'], ['porcentaje_asistencia', '% asistencia']];
const aggregate = [['panel', 'Sección'], ['indicadores', 'Resumen']];

export default function Reportes() {
  const { usuario } = useAuth();
  const assigned = usuario?.rol === 'educador';
  const strategic = usuario?.rol === 'direccion';
  const [filters, setFilters] = useState(academicFilters);
  const [kind, setKind] = useState(strategic ? 'agregado' : 'detallado');
  const [page, setPage] = useState(1);
  const [format, setFormat] = useState('xlsx');
  const [busy, setBusy] = useState(false);
  const [download, setDownload] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [applied, setApplied] = useState(null);
  const assignedGroups = useCarga(signal => assigned
    ? apiFetch('/reportes/catalogo-grupos?limite=100', { signal }) : Promise.resolve([]), [assigned]);
  const periods = useCarga(signal => assigned ? Promise.resolve([]) : apiFetch('/periodos?limite=100', { signal }), [assigned]);
  const programs = useCarga(signal => assigned ? Promise.resolve([]) : apiFetch('/programas?limite=100', { signal }), [assigned]);
  const previewQuery = applied && new URLSearchParams(applied).toString();
  const preview = useCarga(signal => previewQuery ? apiFetch('/reportes?' + previewQuery, { signal }) : Promise.resolve(null), [previewQuery]);
  const history = useCarga(signal => apiFetch('/reportes/trabajos?limite=' + limit + '&pagina=' + page, { signal }), [page]);
  const active = history.datos?.some(job => ['pendiente', 'procesando'].includes(job.estado));

  useEffect(() => {
    const first = assignedGroups.datos?.[0];
    if (assigned && first && !filters.grupoId) setFilters(previous => ({ ...previous, grupoId: String(first.id) }));
  }, [assigned, assignedGroups.datos, filters.grupoId]);

  useEffect(() => {
    if (!active) return;
    const timer = setTimeout(history.recargar, 1800);
    return () => clearTimeout(timer);
  }, [active, history.datos, history.recargar]);

  function values() {
    if (assigned) return filters.grupoId ? Object.fromEntries(Object.entries(filters)
      .filter(([key, value]) => ['grupoId', 'genero', 'barrioZona', 'ciudadOrigen', 'estado'].includes(key) && value.trim())) : {};
    return Object.fromEntries(Object.entries(filters).map(([key, value]) => [key, value.trim()]).filter(([, value]) => value));
  }

  async function generate(formato) {
    if (busy || (assigned && (!filters.grupoId || assignedGroups.cargando || assignedGroups.error))) return;
    setError('');
    setNotice('');
    setBusy(true);
    try {
      await apiFetch('/reportes/trabajos', { method: 'POST', body: { formato, tipo: kind, filtros: values() } });
      setPage(1);
      history.recargar();
      setNotice('Solicitud encolada. Consulta su progreso en el historial.');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function saveFile(job) {
    setDownload(job.id);
    setError('');
    try { await descargarArchivo('/reportes/trabajos/' + job.id + '/archivo', 'reporte-gea.' + job.formato); }
    catch (err) { setError(err.message); }
    finally { setDownload(null); }
  }

  const report = preview.cargando ? null : preview.datos;
  const columns = report?.tipo === 'agregado' ? aggregate : detail;
  return <>
    <header className="page-title"><div><div className="eyebrow">Centro Cultural Lucy Tejada</div><h1>{assigned ? 'Reportes de mis grupos' : 'Reportes y exportaciones'}</h1>
      <p>{assigned ? 'Consulta el seguimiento académico de los grupos que tienes asignados.' : 'Consulta indicadores y descarga documentos generados por GEA.'}</p></div></header>
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    <div className="detail-grid">
      <section className="panel">
        <header className="panel-head"><div><h2>Configurar reporte</h2>
          <p>{strategic ? 'Indicadores agregados de la actividad académica.' : assigned ? 'El reporte se limita a un grupo que tienes asignado.' : 'Selecciona el alcance académico del reporte.'}</p></div></header>
        {assigned ? <div className="form-grid report-assigned-group">
          <label>Grupo asignado <select value={filters.grupoId} disabled={assignedGroups.cargando || Boolean(assignedGroups.error)}
            onChange={event => setFilters({ ...academicFilters, grupoId: event.target.value })}>
            <option value="">Selecciona un grupo</option>
            {assignedGroups.datos?.map(group => <option key={group.id} value={group.id}>{group.codigo} · {group.programa_nombre} · {group.periodo}</option>)}
          </select></label>
          {assignedGroups.error && <p role="alert">No se pudieron cargar tus grupos. {assignedGroups.error}</p>}
          {assignedGroups.datos?.length === 0 && !assignedGroups.cargando && <p>No tienes grupos asignados para consultar.</p>}
        </div> : <FiltrosAcademicos value={filters} onChange={setFilters} formLayout periods={periods.datos} programs={programs.datos} />}
        {assigned && filters.grupoId && <div className="form-grid report-scope-filters" aria-label="Filtros del grupo">
          <label>Género <select value={filters.genero} onChange={event => setFilters(previous => ({ ...previous, genero: event.target.value }))}>
            <option value="">Todos</option><option>Femenino</option><option>Masculino</option><option>No binario</option><option>Prefiere no decir</option>
          </select></label>
          <label>Barrio o zona <input maxLength={120} value={filters.barrioZona} onChange={event => setFilters(previous => ({ ...previous, barrioZona: event.target.value }))} /></label>
          <label>Ciudad de origen <input maxLength={120} value={filters.ciudadOrigen} onChange={event => setFilters(previous => ({ ...previous, ciudadOrigen: event.target.value }))} /></label>
          <label>Estado de matrícula <select value={filters.estado} onChange={event => setFilters(previous => ({ ...previous, estado: event.target.value }))}>
            <option value="">Todos</option><option value="activa">Activa</option><option value="retirada">Retirada</option>
            <option value="perdida_cupo">Pérdida de cupo</option><option value="finalizada">Finalizada</option>
          </select></label>
        </div>}
        {(periods.error || programs.error) && <p role="alert">{periods.error || programs.error}</p>}
        <div className={'actions' + (assigned ? ' report-actions' : '')}>
          {!strategic && <label>{assigned ? 'Contenido' : 'Tipo de reporte'} <select value={kind} onChange={e => setKind(e.target.value)}>
            <option value="detallado">{assigned ? 'Seguimiento individual' : 'Detallado'}</option><option value="agregado">{assigned ? 'Resumen del grupo' : 'Agregado'}</option>
          </select></label>}
          <button className="btn secondary" disabled={assigned && (!filters.grupoId || assignedGroups.cargando || Boolean(assignedGroups.error))}
            onClick={() => setApplied({ ...values(), tipo: kind })}>Consultar vista previa</button>
        </div>
        <fieldset className="export-formats">
          <legend>Formato de exportación</legend>
          <div className="level-choices">
            {['csv', 'xlsx', 'pdf'].map(item => <button type="button" className={'level' + (item === format ? ' active' : '')}
              key={item} aria-pressed={item === format} onClick={() => setFormat(item)}>
              <Icon name="file" /> {item.toUpperCase()}</button>)}
          </div>
        </fieldset>
        <button className="btn primary" disabled={busy || (assigned && (!filters.grupoId || assignedGroups.cargando || Boolean(assignedGroups.error)))} onClick={() => generate(format)}>
          <Icon name="download" /> {busy ? 'Generando…' : assigned ? 'Generar reporte' : 'Solicitar reporte'}
        </button>
      </section>
      <section className="panel">
        <header className="panel-head"><div><h2>Mis reportes</h2><p>Consulta el estado antes de descargar.</p></div><button className="btn ghost" onClick={history.recargar}>Actualizar</button></header>
        {history.cargando && !history.datos && <p role="status">Cargando historial…</p>}
        {history.error && <p role="alert">{history.error}</p>}
        {history.datos?.length === 0 && <p className="empty">No hay reportes en esta página.</p>}
        <div className="job-list">{history.datos?.map(job => <article className="job" key={job.id}>
          <span className="file-icon"><Icon name="file" /></span>
          <div><strong>{job.formato.toUpperCase()} · {job.tipo}</strong><p>{new Date(job.creado_en).toLocaleString('es-CO', { timeZone: 'America/Bogota' })}</p>
            {job.error && <p>{job.error}</p>}</div>
          <span className={'pill ' + (job.estado === 'listo' ? 'success' : 'neutral')}>{statuses[job.estado]}</span>
          {job.estado === 'listo' && <button className="btn secondary" disabled={Boolean(download)}
            onClick={() => saveFile(job)}>{download === job.id ? 'Descargando…' : 'Descargar'}</button>}
        </article>)}</div>
        <div className="table-footer"><span>Página {page}</span><div className="pagination">
          <button className="btn secondary" disabled={page === 1 || history.cargando} onClick={() => setPage(page - 1)}>Anterior</button>
          <button className="btn secondary" disabled={history.cargando || history.datos?.length !== limit} onClick={() => setPage(page + 1)}>Siguiente</button>
        </div></div>
      </section>
    </div>
    {applied && <section className="panel table-panel" aria-label="Vista previa">
      <div className="table-tools"><h2>Vista previa</h2>
        {report && <p>{report.resumen.totalRegistros} matrículas · {report.resumen.participantesUnicos} {report.resumen.participantesUnicos === 1 ? 'participante único' : 'participantes únicos'}</p>}</div>
      {preview.cargando ? <p className="empty" role="status">Consultando reporte…</p> : preview.error ?
        <p className="empty" role="alert">{preview.error}</p> : !report ?
          <p className="empty">Selecciona los filtros y consulta la vista previa.</p> :
          report.filas.length ? <div className="table-scroll"><table>
            <thead><tr>{columns.map(([key, label]) => <th scope="col" key={key}>{label}</th>)}</tr></thead>
            <tbody>{report.filas.map((row, index) => <tr key={row.matricula_id ?? index}>
              {columns.map(([key]) => <td key={key}>{row[key] ?? '—'}</td>)}</tr>)}</tbody>
          </table></div> : <p className="empty">Sin datos para los filtros seleccionados.</p>}
    </section>}
  </>;
}
