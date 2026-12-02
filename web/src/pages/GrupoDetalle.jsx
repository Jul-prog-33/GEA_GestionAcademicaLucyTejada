import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { apiFetch } from '../api/client.js';
import { useAuth } from '../auth/AuthContext.jsx';
import { useCarga } from '../hooks.js';
import { Icon } from '../icons.js';
import { AttendanceForm, EvaluationForm, ObservationForm, SessionForm } from './SeguimientoForms.jsx';

const pageSize = 20;
const sessionState = { programada: 'Programada', realizada: 'Realizada', cancelada: 'Cancelada' };
const enrollmentState = { activa: 'Activa', perdida_cupo: 'Pérdida de cupo', retirada: 'Retirada', finalizada: 'Finalizada' };

function Data({ result, empty, children }) {
  if (result.cargando) return <p role="status" className="empty">Cargando…</p>;
  if (result.error) return <p role="alert">{result.error}</p>;
  return result.datos?.length ? children(result.datos) : <p className="empty">{empty}</p>;
}

function Pages({ page, setPage, result }) {
  if (result.error || (!result.cargando && !result.datos?.length && page === 1)) return null;
  return <div className="table-footer"><span>Página {page}</span><div className="pagination">
    <button className="btn secondary" disabled={page === 1 || result.cargando} onClick={() => setPage(page - 1)}>Anterior</button>
    <button className="btn secondary" disabled={result.cargando || result.datos?.length !== pageSize}
      onClick={() => setPage(page + 1)}>Siguiente</button>
  </div></div>;
}

export default function GrupoDetalle() {
  const { grupoId } = useParams();
  return <Tracking key={grupoId} groupId={Number(grupoId)} />;
}

function Tracking({ groupId }) {
  const { usuario } = useAuth();
  const educator = usuario?.rol === 'educador';
  const dialog = useRef(null);
  const [rosterPage, setRosterPage] = useState(1);
  const [sessionPage, setSessionPage] = useState(1);
  const [observationPage, setObservationPage] = useState(1);
  const [action, setAction] = useState(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const base = '/grupos/' + groupId;
  const group = useCarga(signal => apiFetch(base, { signal }), [base]);
  const sessions = useCarga(signal => apiFetch(base + '/sesiones?pagina=' + sessionPage + '&limite=' + pageSize, { signal }), [base, sessionPage]);
  const agenda = useCarga(signal => apiFetch(base + '/agenda', { signal }), [base]);
  const roster = useCarga(signal => apiFetch(base + '/estudiantes?pagina=' + rosterPage + '&limite=' + pageSize, { signal }), [base, rosterPage]);
  const observations = useCarga(signal => apiFetch('/observaciones/grupo/' + groupId + '?pagina=' + observationPage + '&limite=' + pageSize, { signal }), [groupId, observationPage]);

  useEffect(() => {
    if (action && !dialog.current.open) dialog.current.showModal();
  }, [action]);

  function open(next) {
    setNotice('');
    setError('');
    setAction(next);
  }

  async function save(path, method, body, confirmation, keepOpen = false) {
    if (busy) return;
    setError('');
    setBusy(true);
    try {
      const result = await apiFetch(path, { method, body });
      setNotice(result?.yaProgramada
        ? 'Esta clase ya estaba creada desde el horario semanal; no se generó un duplicado.'
        : confirmation);
      if (!keepOpen) dialog.current.close();
      if (action.kind === 'observation') {
        setObservationPage(1);
        observations.recargar();
      } else if (action.kind !== 'evaluation') {
        sessions.recargar();
        agenda.recargar();
        roster.recargar();
        group.recargar();
        if (action.kind === 'schedule') setSessionPage(1);
      }
      return result;
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const record = group.datos;
  const sessionAction = action && ['schedule', 'move', 'cancel'].includes(action.kind);
  return <>
    <header className="page-title">
      <div><h1>{record ? record.programa_nombre + ' · ' + record.codigo : 'Detalle del grupo'}</h1>
        <p>{record ? [record.periodo, record.educador_nombre, record.salon].filter(Boolean).join(' · ') : 'Seguimiento académico'}</p></div>
      <div className="actions"><Link className="btn secondary" to="/grupos"><Icon name="back" /> Grupos</Link></div>
    </header>
    {group.error && <p role="alert">{group.error}</p>}
    {group.cargando && !record && <p role="status">Cargando grupo…</p>}
    {notice && <p role="status">{notice}</p>}
    {record && <>
      <section className="panel">
        <header className="panel-head"><div><h2>Horario semanal</h2><p>{record.horario_texto || 'Sin horario publicado'}</p></div>
          <span className="tag">{record.cupos_ocupados}/{record.cupos} cupos ocupados</span></header>
      </section>
      <section className="panel table-panel" aria-label="Agenda de sesiones">
        <div className="table-tools"><h2>Próximas clases · siguientes siete días</h2></div>
        <Data result={agenda} empty="No hay clases dentro de los próximos siete días.">{rows => <div className="session-list">
          {rows.map(row => <article className="session-item" key={row.id}>
            <time className="date-tile" dateTime={row.fecha}><strong>{row.fecha.slice(8, 10)}</strong></time>
            <div><strong>{row.programa_nombre} · {row.grupo_codigo}</strong>
              <p>{row.fecha} · {row.hora_inicio.slice(0, 5)} – {row.hora_fin.slice(0, 5)} · {row.salon}</p></div>
            <span className={'pill ' + (row.horario_recurrente ? 'neutral' : 'success')}>{row.horario_recurrente ? 'Horario semanal' : 'Programada'}</span>
          </article>)}
        </div>}</Data>
      </section>
      <section className="panel table-panel" aria-label="Sesiones registradas">
        <div className="table-tools"><div><h2>Sesiones</h2><p>Las clases del horario semanal se crean automáticamente. Programa aquí una clase adicional.</p></div>
          {record.activo ? <button type="button" className="btn primary" onClick={() => open({ kind: 'schedule' })}>
            <Icon name="plus" /> Programar sesión</button> : <p>El grupo está inactivo.</p>}
        </div>
        <Data result={sessions} empty="No hay sesiones programadas.">{rows => <div className="table-scroll"><table>
          <thead><tr><th scope="col">Fecha</th><th scope="col">Horario</th><th scope="col">Estado</th><th scope="col">Acciones</th></tr></thead>
          <tbody>{rows.map(row => <tr key={row.id}><th scope="row">{row.fecha}</th>
            <td>{row.hora_inicio.slice(0, 5)} – {row.hora_fin.slice(0, 5)}</td>
            <td><span className="pill neutral">{sessionState[row.estado]}</span>{row.motivo_cancelacion && <p>{row.motivo_cancelacion}</p>}</td>
            <td><div className="actions">
              {row.estado !== 'cancelada' && <button className="btn ghost" disabled={educator && !row.iniciada}
                title={educator && !row.iniciada ? 'La asistencia se habilita cuando comienza la sesión.' : undefined}
                onClick={() => open({ kind: 'attendance', row })}>
                {educator ? row.iniciada ? 'Asistencia' : 'Disponible al iniciar' : 'Consultar asistencia'}</button>}
              {record.activo && row.estado === 'programada' && <>
                <button className="btn secondary" onClick={() => open({ kind: 'move', row })}>Reprogramar</button>
                <button className="btn danger" onClick={() => open({ kind: 'cancel', row })}>Cancelar sesión</button>
              </>}
            </div></td></tr>)}</tbody>
        </table></div>}</Data>
        <Pages page={sessionPage} setPage={setSessionPage} result={sessions} />
      </section>
      <section className="panel table-panel" aria-label="Participantes">
        <div className="table-tools"><h2>Participantes</h2></div>
        <Data result={roster} empty="No hay matrículas en esta página.">{rows => <div className="table-scroll"><table>
          <thead><tr><th scope="col">Participante</th><th scope="col">Matrícula</th><th scope="col">Seguimiento</th></tr></thead>
          <tbody>{rows.map(row => <tr key={row.matricula_id}><th scope="row">{row.nombres} {row.apellidos}</th>
            <td>{enrollmentState[row.estado]}</td><td><div className="actions">
              <button className="btn ghost" onClick={() => open({ kind: 'evaluation', row })}>Evaluación e historial</button>
              {educator && row.estado !== 'retirada' && <button className="btn secondary"
                onClick={() => open({ kind: 'observation', row })}>Agregar observación</button>}
            </div></td></tr>)}</tbody>
        </table></div>}</Data>
        <Pages page={rosterPage} setPage={setRosterPage} result={roster} />
      </section>
      <section className="panel" aria-label="Observaciones">
        <header className="panel-head"><h2>Observaciones fechadas</h2></header>
        <Data result={observations} empty="No hay observaciones en esta página.">{rows => <div className="timeline">
          {rows.map(row => <article key={row.id}><small>{row.fecha}</small>
            <h3>{row.nombres} {row.apellidos}</h3><p>{row.texto}</p></article>)}
        </div>}</Data>
        <Pages page={observationPage} setPage={setObservationPage} result={observations} />
      </section>
    </>}
    <dialog ref={dialog} className="modal" aria-labelledby="tracking-dialog"
      onClose={() => setAction(null)} onCancel={e => { if (busy) e.preventDefault(); }}>
      {action && (() => {
        const props = { action, groupId, educator, busy, error, save, close: () => dialog.current.close() };
        if (sessionAction) return <SessionForm {...props} />;
        if (action.kind === 'attendance') return <AttendanceForm {...props} />;
        if (action.kind === 'evaluation') return <EvaluationForm {...props} />;
        return <ObservationForm {...props} />;
      })()}
    </dialog>
  </>;
}
