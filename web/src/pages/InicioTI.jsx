import { Link } from 'react-router-dom';
import { apiFetch } from '../api/client.js';
import { useCarga } from '../hooks.js';
import { Icon } from '../icons.js';

const actions = [
  ['/usuarios', 'Gestión de cuentas', 'users'], ['/auditoria', 'Eventos de seguridad', 'shield'],
  ['/notificaciones', 'Cola de correo', 'mail'], ['/migracion', 'Datos históricos', 'upload'],
  ['/gestion-privacidad', 'Gestión de privacidad', 'lock']
];

export default function InicioTI() {
  const health = useCarga(signal => apiFetch('/ready', { signal }), []);
  const notices = useCarga(signal => apiFetch('/notificaciones?estado=pendiente&limite=20', { signal }), []);
  const events = useCarga(signal => apiFetch('/auditoria?limite=20', { signal }), []);
  return <>
    <header className="page-title"><div><h1>Centro de operación</h1><p>Supervisa las cuentas y el estado operativo de GEA.</p></div>
      <div className="actions"><Link className="btn primary" to="/usuarios"><Icon name="users" /> Administrar usuarios</Link></div></header>
    <div className="metric-grid three">
      {[['Estado de la API', health, health.datos?.ok ? 'Disponible' : 'No disponible', 'activity'],
        ['Correos pendientes', notices, notices.datos?.length === 20 ? '20+' : notices.datos?.length, 'mail'],
        ['Eventos recientes', events, events.datos?.length === 20 ? '20+' : events.datos?.length, 'shield']].map(([title, query, value, icon]) =>
        <article className="metric" key={title}><div className="metric-top">{title}<span className="metric-icon"><Icon name={icon} /></span></div>
          <strong>{query.cargando ? 'Cargando…' : query.error ? 'No disponible' : value ?? '—'}</strong>
          {query.error && <small>{query.error}</small>}</article>)}
    </div>
    <section className="panel"><header className="panel-head"><h2>Operación de GEA</h2></header>
      <div className="quick-grid">{actions.map(([path, label, icon]) => <Link key={path} to={path} className="quick-card btn ghost">
        <Icon name={icon} size={25} /><strong>{label}</strong><Icon name="arrow" />
      </Link>)}</div>
    </section>
  </>;
}
