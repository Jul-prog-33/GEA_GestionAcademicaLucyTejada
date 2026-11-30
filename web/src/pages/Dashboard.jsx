import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiFetch } from '../api/client.js';
import { useAuth } from '../auth/AuthContext.jsx';
import { Icon } from '../icons.js';

const number = new Intl.NumberFormat('es-CO');
const format = value => number.format(value);
const percentage = value => value == null ? 'Sin datos' : format(value) + ' %';

function Metric({ label, value, detail, theme, symbol }) {
  return <article className="metric">
    <div className="metric-top">{label}<span className={'metric-icon ' + theme} aria-hidden="true"><Icon name={symbol} /></span></div>
    <strong>{value}</strong><small>{detail}</small>
  </article>;
}

function Panel({ title, detail, badge, children }) {
  return <section className="panel">
    <header className="panel-head"><div><h2>{title}</h2><p>{detail}</p></div>{badge && <span className="tag">{badge}</span>}</header>
    {children}
  </section>;
}

function Stats({ rows }) {
  return <div className="stats-list">{rows.map(([label, value]) =>
    <div key={label}><span>{label}</span><strong>{typeof value === 'number' ? format(value) : value}</strong></div>
  )}</div>;
}

function Ranking({ rows }) {
  const max = Math.max(1, ...rows.map(row => row.value));
  if (!rows.length) return <p className="empty">Sin datos para los filtros seleccionados.</p>;
  return <div className="rank-list">{rows.map(({ id, label, value, total, color }) =>
    <div key={id}><span>{label}</span><div className="mini-track" aria-hidden="true">
      <i style={{ width: Math.min(100, value / (total || max) * 100) + '%', backgroundColor: color }} />
    </div><strong>{format(value)}{total != null && '/' + format(total)}</strong></div>
  )}</div>;
}

function Participation({ programs }) {
  const max = Math.max(1, ...programs.map(p => p.matriculas_activas_filtradas));
  if (!programs.length) return <p className="empty">Sin programas para los filtros seleccionados.</p>;
  return <>
    <div className="bar-chart" aria-hidden="true">
      <div className="axis"><span>{format(max)}</span><span>0</span></div>
      <div className="chart-area"><div className="grid-lines"><i /><i /><i /></div>
        {programs.map(p => <div className="bar-group" key={p.id}>
          <div className="bar" style={{height: (p.matriculas_activas_filtradas / max * 85) + '%', minHeight: p.matriculas_activas_filtradas ? undefined : 0}}>
            <span>{format(p.matriculas_activas_filtradas)}</span>
          </div><small>{p.codigo}</small>
        </div>)}
      </div>
    </div>
    <details><summary>Ver cifras por programa</summary>
      <Stats rows={programs.map(p => [p.nombre, p.matriculas_activas_filtradas])} />
    </details>
  </>;
}

export default function Dashboard() {
  const { usuario } = useAuth();
  const [filters, setFilters] = useState({ periodoId: '', programaId: '' });
  const [catalogs, setCatalogs] = useState({ periods: [], programs: [] });
  const [catalogError, setCatalogError] = useState('');
  const [result, setResult] = useState({});
  const query = new URLSearchParams(Object.entries(filters).filter(([, value]) => value)).toString();

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    Promise.all([apiFetch('/periodos?limite=100', { signal }), apiFetch('/programas', { signal })])
      .then(([periods, programs]) => { if (!signal.aborted) setCatalogs({ periods, programs }); })
      .catch(err => { if (!signal.aborted) setCatalogError(err.message); });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    apiFetch('/dashboard' + (query ? '?' + query : ''), { signal })
      .then(data => { if (!signal.aborted) setResult({ query, data }); })
      .catch(err => { if (!signal.aborted) setResult({ query, error: err.message }); });
    return () => controller.abort();
  }, [query]);

  const strategic = usuario?.rol === 'direccion';
  return <div>
    <header className="page-title">
      <div><h1>{strategic ? 'Visión estratégica' : 'Panel general'}</h1>
        <p>{strategic ? 'Indicadores consolidados para la planificación cultural.' : 'Panorama de la actividad académica y el desempeño del centro.'}</p></div>
      <div className="actions"><Link className="btn primary" to="/reportes"><Icon name="download" /> Generar reporte</Link></div>
    </header>
    <div className="filter-strip">
      <label className="period-label"><Icon name="calendar" /> Periodo académico
        <select value={filters.periodoId} onChange={event => setFilters({ ...filters, periodoId: event.target.value })}>
          <option value="">Todos los periodos</option>
          {catalogs.periods.map(p => <option key={p.id} value={p.id}>{p.nombre}{p.vigente ? ' · Vigente' : ''}</option>)}
        </select>
      </label>
      <label>Programa
        <select value={filters.programaId} onChange={event => setFilters({ ...filters, programaId: event.target.value })}>
          <option value="">Todos los programas</option>
          {catalogs.programs.map(p => <option key={p.id} value={p.id}>{p.nombre}</option>)}
        </select>
      </label>
    </div>
    {catalogError && <p role="alert">No se pudieron cargar los filtros. {catalogError}</p>}
    {result.query !== query ? <p role="status" className="panel">Cargando indicadores…</p>
      : result.error ? <p role="alert" className="panel">{result.error}</p>
      : <Indicators data={result.data} />}
  </div>;
}

function Indicators({ data }) {
  const { matricula, asistencia, permanencia, programas, desempeno, distribucionGeografica } = data;
  const attendance = asistencia.total_registros ? asistencia.porcentaje_asistencia : null;
  const retention = permanencia.total ? permanencia.tasa_permanencia : null;
  return <>
    <div className="metric-grid">
      <Metric label="Participantes únicos" value={format(matricula.participantes_unicos)} detail="Según los filtros seleccionados" theme="sage" symbol="users" />
      <Metric label="Matrículas activas" value={format(matricula.activas)} detail={'De ' + format(matricula.total_matriculas) + ' matrículas'} theme="peach" symbol="book" />
      <Metric label="Asistencia registrada" value={percentage(attendance)} detail="Sobre registros realizados" theme="blue" symbol="check" />
      <Metric label="Tasa de permanencia" value={percentage(retention)} detail="Activas y finalizadas" theme="sand" symbol="activity" />
    </div>
    <div className="dashboard-grid">
      <Panel title="Participación por programa" detail="Matrículas activas según oferta formativa" badge={programas.length + ' programas'}>
        <Participation programs={programas} />
      </Panel>
      <Panel title="Permanencia" detail="Estado de las matrículas">
        <div className="donut-content">
          {retention != null && <div className="donut-wrap">
            <div className="donut" style={{ background: 'conic-gradient(var(--teal) ' + retention + '%, #dce1da 0)' }}>
              <div><strong>{percentage(retention)}</strong><small>Permanencia</small></div>
            </div>
          </div>}
          <Stats rows={[['Activas', matricula.activas], ['Finalizadas', permanencia.permanecen - matricula.activas],
            ['Retiradas', permanencia.retirados], ['Pérdida de cupo', permanencia.perdida_cupo]]} />
        </div>
      </Panel>
    </div>
    <div className="dashboard-grid secondary-grid">
      <Panel title="Distribución geográfica" detail="Participación por zona, sin domicilios">
        <Ranking rows={distribucionGeografica.map(z => ({ id: JSON.stringify([z.barrio_zona, z.ciudad_origen]),
          label: [z.barrio_zona, z.ciudad_origen].filter(Boolean).join(', ') || 'Zona sin registrar', value: z.participantes_unicos }))} />
      </Panel>
      <Panel title="Desempeño académico" detail="Solo evaluaciones registradas">
        <Ranking rows={desempeno.evaluaciones_registradas ? [
          { id: 'alto', label: 'Alto', value: desempeno.nivel_alto, color: '#36796c' },
          { id: 'intermedio', label: 'Intermedio', value: desempeno.nivel_intermedio, color: '#ce9a48' },
          { id: 'bajo', label: 'Bajo', value: desempeno.nivel_bajo, color: '#b65e4a' }
        ] : []} />
      </Panel>
    </div>
    <div className="dashboard-grid secondary-grid">
      <Panel title="Ocupación de la oferta" detail="Cupos físicos ocupados y totales">
        <Ranking rows={programas.map(p => ({ id: p.id, label: p.nombre, value: p.cupos_ocupados, total: p.cupos_totales }))} />
      </Panel>
      <Panel title="Registro de asistencia" detail="Presencias y ausencias explícitas">
        <Stats rows={[['Presencias', asistencia.presentes], ['Ausencias', asistencia.ausentes],
          ['Registros', asistencia.total_registros], ['Sin registrar', 'No incluido']]} />
      </Panel>
    </div>
  </>;
}
