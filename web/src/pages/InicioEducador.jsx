import { useState } from 'react';
import { Link } from 'react-router-dom';
import { apiFetch } from '../api/client.js';
import { useAuth } from '../auth/AuthContext.jsx';
import { useCarga } from '../hooks.js';
import { Icon } from '../icons.js';

const month = new Intl.DateTimeFormat('es-CO', { month: 'short', timeZone: 'UTC' });

export default function InicioEducador() {
  const { usuario } = useAuth();
  const [selection, setSelection] = useState('');
  const groups = useCarga(signal => apiFetch('/grupos?activo=1&limite=100', { signal }), []);
  const group = groups.datos?.find(item => String(item.id) === selection) ?? groups.datos?.[0];
  const groupId = group?.id;
  const agenda = useCarga(signal => groupId ? apiFetch('/grupos/' + groupId + '/agenda', { signal }) : Promise.resolve([]), [groupId]);
  const next = agenda.cargando ? null : agenda.datos;
  return <>
    <header className="page-title">
      <div><h1>Hola, {usuario.nombre?.split(' ')[0]}</h1><p>Organiza tus clases y acompaña el progreso de tus estudiantes.</p></div>
      <div className="actions"><Link className="btn primary" to="/grupos"><Icon name="grid" /> Ver mis grupos</Link></div>
    </header>
    <section className="welcome-banner"><div>
      <h2>El arte se enseña, se comparte.</h2><p>Centro Cultural Lucy Tejada · Pereira</p>
      {group && <Link className="btn light" to={'/grupos/' + group.id}>Abrir seguimiento <Icon name="arrow" /></Link>}
    </div><div className="banner-art" aria-hidden="true"><i /><i /><i /><i /></div></section>
    {groups.cargando ? <p role="status">Cargando grupos…</p> : groups.error ? <p role="alert">{groups.error}</p> :
      group && <div className="filter-strip"><label>Grupo asignado <select value={group.id} onChange={e => setSelection(e.target.value)}>
        {groups.datos.map(item => <option key={item.id} value={item.id}>{item.programa_nombre} · {item.codigo}</option>)}
      </select></label></div>}
    <div className="metric-grid three">
      {[['Grupo', group?.codigo, group?.programa_nombre, 'grid'], ['Matrículas activas', group?.cupos_ocupados, 'Del grupo seleccionado', 'users'],
        ['Próximas sesiones', next?.length, 'En los siguientes siete días', 'calendar']].map(([label, value, detail, icon]) =>
        <article className="metric" key={label}><div className="metric-top">{label}<span className="metric-icon"><Icon name={icon} /></span></div>
          <strong>{value ?? '—'}</strong><small>{detail}</small></article>)}
    </div>
    <div className="dashboard-grid">
      <section className="panel"><header className="panel-head"><h2>Próximas clases</h2></header>
        {agenda.cargando ? <p role="status">Cargando agenda…</p> : agenda.error ? <p role="alert">{agenda.error}</p> :
          next?.length ? <div className="session-list">{next.map(row => <article className="session-item" key={row.id}>
            <time className="date-tile" dateTime={row.fecha}><strong>{row.fecha.slice(8, 10)}</strong>
              <small>{month.format(new Date(row.fecha + 'T00:00:00Z'))}</small></time>
            <div><strong>{row.programa_nombre} · {row.grupo_codigo}</strong><p>{row.fecha} · {row.hora_inicio.slice(0, 5)} – {row.hora_fin.slice(0, 5)} · {row.salon}</p></div>
            <span className={'pill ' + (row.horario_recurrente ? 'neutral' : 'success')}>{row.horario_recurrente ? 'Horario semanal' : 'Programada'}</span>
          </article>)}</div> : <p className="empty">{group ? 'No hay sesiones próximas para este grupo.' : 'No hay grupos activos asignados.'}</p>}
      </section>
      <section className="panel"><header className="panel-head"><h2>Acciones académicas</h2></header>
        <div className="quick-list">{group && <Link className="btn ghost" to={'/grupos/' + group.id}><Icon name="book" /> Asistencia, evaluaciones y observaciones</Link>}
          <Link className="btn ghost" to="/reportes"><Icon name="file" /> Reportes de mis grupos</Link></div>
      </section>
    </div>
  </>;
}
