import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.jsx';
import { menuPorRol, ETIQUETA_ROL } from '../menu.js';
import { Icon } from '../icons.js';
import Brand from './Brand.jsx';

const icons = {
  '/dashboard':'grid', '/mi-academico':'file', '/matriculas':'users', '/periodos':'calendar',
  '/grupos':'users', '/reportes':'file', '/programas':'grid', '/perfil':'user',
  '/migracion':'upload', '/privacidad':'lock', '/auditoria':'file', '/notificaciones':'bell'
};

export default function Layout({ children }) {
  const { usuario, cerrarSesion } = useAuth();
  const navegar = useNavigate();
  const { pathname } = useLocation();
  const [mobile,setMobile] = useState(false);
  const trigger = useRef(null);
  const close = useRef(null);
  const opciones = menuPorRol(usuario.rol);
  const actual = opciones.find(o => pathname===o.path || pathname.startsWith(o.path+'/'));
  useEffect(() => {
    if (!mobile) return;
    close.current?.focus();
    const handler = event => {
      if (event.key==='Escape') {
        setMobile(false);
        trigger.current?.focus();
      }
    };
    window.addEventListener('keydown',handler);
    return () => window.removeEventListener('keydown',handler);
  }, [mobile]);

  const salir = async () => {
    try { await cerrarSesion(); } finally { navegar('/login'); }
  };

  return <div className="app-shell">
    <aside id="navegacion" className={'sidebar'+(mobile?' mobile-open':'')}>
      <Brand />
      {mobile && <button ref={close} className="btn ghost" onClick={() => {setMobile(false);trigger.current?.focus();}}>Cerrar menú</button>}
      <div className="role-box"><Icon name="grid" /><div><strong>{ETIQUETA_ROL[usuario.rol]}</strong><small>Centro Cultural Lucy Tejada</small></div></div>
      <nav aria-label="Navegación principal" className="nav-group">
        {opciones.map(o => <NavLink key={o.path} className="nav-item" to={o.path} onClick={() => setMobile(false)}>
          <Icon name={icons[o.path] ?? 'file'} />{o.label}
        </NavLink>)}
      </nav>
    </aside>
    {mobile && <button tabIndex={-1} className="mobile-overlay" aria-label="Cerrar menú" onClick={() => {setMobile(false);trigger.current?.focus();}} />}
    <div className="main-shell">
      <header className="topbar">
        <div className="breadcrumbs"><button ref={trigger} type="button" className="btn icon menu-trigger" aria-expanded={mobile}
          aria-controls="navegacion" aria-label="Abrir navegación" onClick={() => setMobile(!mobile)}><Icon name="menu" /></button>
          <strong>{actual?.label ?? 'Gestión académica'}</strong></div>
        <div className="top-actions">
          <div className="top-user"><div><strong>{usuario.nombre}</strong><small>{ETIQUETA_ROL[usuario.rol]}</small></div></div>
          <button type="button" className="btn icon" aria-label="Cerrar sesión" onClick={() => salir().catch(() => {})}><Icon name="logout" /></button>
        </div>
      </header>
      <main id="contenido" className="content" tabIndex={-1}>{children ?? <Outlet />}</main>
      <footer className="app-footer">GEA · Gestión académica Lucy Tejada<span>Pereira · Colombia</span></footer>
    </div>
  </div>;
}
