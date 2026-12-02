import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { apiFetch } from '../api/client.js';
import { useAuth } from '../auth/AuthContext.jsx';
import { useCarga } from '../hooks.js';
import { Icon } from '../icons.js';

const states = { activa: 'Activa', retirada: 'Retirada', perdida_cupo: 'Pérdida de cupo', finalizada: 'Finalizada' };
const displayName = row => row.nombres + ' ' + row.apellidos;

function Panel({ title, detail, children }) {
  return <section className="panel">
    <header className="panel-head"><div><h2>{title}</h2>{detail && <p>{detail}</p>}</div></header>{children}
  </section>;
}

function Enrollment({ rows }) {
  return rows.length ? <div className="timeline">{rows.map(row => <article key={row.id}>
    <small>{row.periodo_nombre}</small><h3>{row.programa_nombre} · {row.grupo_codigo}</h3>
    <span className={'pill ' + (row.estado === 'activa' ? 'success' : 'neutral')}>{states[row.estado]}</span>
    <p>{[row.salon, row.horario_texto].filter(Boolean).join(' · ')}</p>{row.motivo_retiro && <p>{row.motivo_retiro}</p>}
  </article>)}</div> : <p>No hay matrículas en esta categoría.</p>;
}

export default function HojaDeVida() {
  const { estudianteId } = useParams();
  const { usuario } = useAuth();
  const navigate = useNavigate();
  const guardian = usuario?.rol === 'acudiente';
  const personal = guardian || usuario?.rol === 'estudiante';
  const history = useCarga(signal => apiFetch('/mi/hoja-vida/' + estudianteId, { signal }), [estudianteId]);
  const represented = useCarga(signal => guardian ? apiFetch('/mi/estudiantes', { signal }) : Promise.resolve([]), [guardian]);
  const sessions = useCarga(signal => personal ? apiFetch('/mi/estudiantes/' + estudianteId + '/sesiones', { signal }) : Promise.resolve([]),
    [estudianteId, personal]);
  const record = history.cargando ? null : history.datos;

  return <>
    <header className="page-title"><div><h1>Hoja de vida académica</h1><p>Consulta matrículas, asistencia, desempeño y observaciones.</p></div>
      <div className="actions"><Link className="btn secondary" to={personal ? '/mi-academico' : '/estudiantes'}>
        <Icon name="back" /> Volver</Link></div>
    </header>
    {guardian && represented.error && <p role="alert">{represented.error}</p>}
    {guardian && represented.datos?.length > 0 && <div className="filter-strip"><label>Menor representado
      <select value={estudianteId} onChange={e => navigate('/hoja-vida/' + e.target.value)}>
        {!represented.datos.some(person => String(person.id) === estudianteId) && <option value={estudianteId}>Selecciona</option>}
        {represented.datos.map(person => <option key={person.id} value={person.id}>{displayName(person)}</option>)}
      </select></label></div>}
    {history.cargando && <p className="empty" role="status">Cargando hoja de vida…</p>}
    {history.error && <p className="empty" role="alert">{history.error}</p>}
    {record && <>
      <section className="profile-banner">
        <span className="avatar" aria-hidden="true">{record.estudiante.nombres?.[0]}{record.estudiante.apellidos?.[0]}</span>
        <div><h2>{displayName(record.estudiante)}</h2><p>Participante · Centro Cultural Lucy Tejada</p></div>
      </section>
      <div className="metric-grid three">
        {[['Matrículas', record.matriculas.length, 'Registro académico actual', 'book'],
          ['Asistencia', record.asistenciaResumen.porcentaje_asistencia == null ? 'Sin datos' : record.asistenciaResumen.porcentaje_asistencia + ' %',
            record.asistenciaResumen.registrados + ' registros', 'check'],
          ['Última evaluación', record.evaluaciones[0]?.nivel ?? 'Sin evaluar', 'Valoración cualitativa', 'chart']]
          .map(([name, value, detail, icon]) => <article className="metric" key={name}>
            <div className="metric-top">{name}<span className="metric-icon"><Icon name={icon} /></span></div>
            <strong>{value}</strong><small>{detail}</small></article>)}
      </div>
      <div className="detail-grid">
        <Panel title="Matrículas vigentes"><Enrollment rows={record.matriculas.filter(row => row.estado === 'activa')} /></Panel>
        <Panel title="Historial de matrículas"><Enrollment rows={record.matriculas.filter(row => row.estado !== 'activa')} /></Panel>
        <Panel title="Registro de asistencia" detail="Presencias y ausencias registradas">
          <div className="stats-list">{[['Elegibles', 'elegibles'], ['Registrados', 'registrados'], ['Presentes', 'presentes'],
            ['Ausentes', 'ausentes'], ['Sin registrar', 'sin_registrar']].map(([label, key]) =>
            <div key={key}><span>{label}</span><strong>{record.asistenciaResumen[key]}</strong></div>)}</div>
          <AttendanceDetails key={estudianteId} studentId={estudianteId} />
        </Panel>
        <Panel title="Evaluaciones" detail="Seguimiento cualitativo">
          {record.evaluaciones.length ? <div className="timeline">{record.evaluaciones.map(row => <article key={row.id}>
            <small>{row.periodo_nombre} · {row.programa_nombre}</small><h3>{row.nivel}</h3><p>{row.comentario}</p>
          </article>)}</div> : <p>No hay evaluaciones registradas.</p>}
        </Panel>
        <Panel title="Observaciones del educador">
          {record.observaciones.length ? <div className="timeline">{record.observaciones.map(row => <article key={row.id}>
            <small>{row.fecha} · {row.grupo_codigo}</small><h3>{row.educador_nombre}</h3><p>{row.texto}</p>
          </article>)}</div> : <p>No hay observaciones registradas.</p>}
        </Panel>
        {personal && <Panel title="Próximas clases">
          {sessions.cargando ? <p role="status">Cargando agenda…</p> : sessions.error ? <p role="alert">{sessions.error}</p> :
            sessions.datos?.length ? <div className="timeline">{sessions.datos.map(row => <article key={row.id}>
              <small>{row.fecha} · {row.hora_inicio} – {row.hora_fin}</small><h3>{row.programa_nombre} · {row.grupo_codigo}</h3><p>{row.salon}</p>
            </article>)}</div> : <p>No hay sesiones programadas en los próximos siete días.</p>}
        </Panel>}
        {record.historico?.length > 0 && <Panel title="Trayectoria histórica conciliada">
          <div className="timeline">{record.historico.map(row => <article key={row.id}>
            <small>{row.periodo} · {row.procedencia}</small><h3>{row.grupo}</h3>
            <p>{states[row.estado] ?? row.estado}{row.nivel && ' · ' + row.nivel}</p>
            <p>Presencias: {row.presentes ?? 'Sin registro'} · Ausencias: {row.ausentes ?? 'Sin registro'}</p>
          </article>)}</div>
        </Panel>}
      </div>
    </>}
  </>;
}

function AttendanceDetails({ studentId }) {
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState(1);
  const limit = 15;
  const result = useCarga(signal => open ? apiFetch('/mi/estudiantes/' + studentId + '/asistencias?pagina=' + page + '&limite=' + limit,
    { signal }) : Promise.resolve([]), [studentId, open, page]);
  return <details onToggle={e => setOpen(e.currentTarget.open)}>
    <summary>Consultar asistencia por sesión</summary>
    {result.cargando ? <p role="status">Cargando asistencia…</p> : result.error ? <p role="alert">{result.error}</p> :
      result.datos?.length ? <div className="table-scroll"><table>
        <thead><tr><th scope="col">Fecha</th><th scope="col">Grupo</th><th scope="col">Asistencia</th></tr></thead>
        <tbody>{result.datos.map(row => <tr key={row.id}><th scope="row">{row.fecha} · {row.hora_inicio}</th>
          <td>{row.programa_nombre} · {row.grupo_codigo}</td><td>{row.estado ?? 'Sin registrar'}</td></tr>)}</tbody>
      </table></div> : <p>No hay sesiones en esta página.</p>}
    <div className="pagination">
      <button className="btn secondary" disabled={result.cargando || page === 1} onClick={() => setPage(page - 1)}>Anterior</button>
      <button className="btn secondary" disabled={result.cargando || result.datos?.length !== limit}
        onClick={() => setPage(page + 1)}>Siguiente</button>
    </div>
  </details>;
}
