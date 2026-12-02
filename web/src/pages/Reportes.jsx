import { useEffect, useState } from 'react';
import { apiFetch, descargarArchivo } from '../api/client.js';
import { useAuth } from '../auth/AuthContext.jsx';
import { useCarga } from '../hooks.js';
import { Icon } from '../icons.js';
import FiltrosAcademicos, { academicFilters } from '../components/FiltrosAcademicos.jsx';

const limit = 12;
const statuses = { pendiente: 'En cola', procesando: 'Generando', listo: 'Disponible', fallido: 'Fallido' };
const detail = [['periodo', 'Periodo'], ['programa', 'Programa'], ['grupo', 'Grupo'], ['estudiante', 'Estudiante'],
  ['barrio_zona', 'Barrio o zona'], ['estado_matricula', 'Estado'], ['nivel_desempeno', 'Desempeño']];
const aggregate = [['panel', 'Panel'], ['indicadores', 'Indicadores']];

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
  const periods = useCarga(signal => apiFetch('/periodos?limite=100', { signal }), []);
  const programs = useCarga(signal => apiFetch('/programas?limite=100', { signal }), []);
  const previewQuery = applied && new URLSearchParams(applied).toString();
  const preview = useCarga(signal => previewQuery ? apiFetch('/reportes?' + previewQuery, { signal }) : Promise.resolve(null), [previewQuery]);
  const history = useCarga(signal => apiFetch('/reportes/trabajos?limite=' + limit + '&pagina=' + page, { signal }), [page]);
  const active = history.datos?.some(job => ['pendiente', 'procesando'].includes(job.estado));

  useEffect(() => {
    if (!active) return;
    const timer = setTimeout(history.recargar, 1800);
    return () => clearTimeout(timer);
  }, [active, history.datos, history.recargar]);

  function values() {
    return Object.fromEntries(Object.entries(filters).map(([key, value]) => [key, value.trim()]).filter(([, value]) => value));
  }

  async function generate(formato) {
    if (busy || (assigned && !filters.grupoId)) return;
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
    <header className="page-title"><div><div className="eyebrow">Centro Cultural Lucy Tejada</div><h1>Reportes y exportaciones</h1>
      <p>Consulta indicadores y descarga documentos generados por GEA.</p></div></header>
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    <div className="detail-grid">
      <section className="panel">
        <header className="panel-head"><div><h2>Configurar reporte</h2>
          <p>{strategic ? 'Indicadores agregados de la actividad académica.' : 'Selecciona el alcance académico del reporte.'}</p></div></header>
        <FiltrosAcademicos value={filters} onChange={setFilters} assigned={assigned} formLayout periods={periods.datos} programs={programs.datos} />
        {(periods.error || programs.error) && <p role="alert">{periods.error || programs.error}</p>}
        <div className="actions">
          {!strategic && <label>Tipo de reporte <select value={kind} onChange={e => setKind(e.target.value)}>
            <option value="detallado">Detallado</option><option value="agregado">Agregado</option>
          </select></label>}
          <button className="btn secondary" disabled={assigned && !filters.grupoId}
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
        <button className="btn primary" disabled={busy || (assigned && !filters.grupoId)} onClick={() => generate(format)}>
          <Icon name="download" /> {busy ? 'Solicitando…' : 'Solicitar reporte'}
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
        {report && <p>{report.resumen.totalRegistros} matrículas · {report.resumen.participantesUnicos} participantes únicos</p>}</div>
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
