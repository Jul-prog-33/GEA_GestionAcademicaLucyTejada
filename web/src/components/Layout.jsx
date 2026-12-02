import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.jsx';
import { menuPorRol, ETIQUETA_ROL } from '../menu.js';
import { Icon } from '../icons.js';
import Brand from './Brand.jsx';

const icons = {
  '/dashboard':'grid', '/mi-academico':'file', '/matriculas':'users', '/periodos':'calendar',
  '/grupos':'users', '/reportes':'file', '/programas':'grid', '/perfil':'user',
  '/migracion':'upload', '/privacidad':'lock', '/auditoria':'shield', '/notificaciones':'mail',
  '/estudiantes':'users', '/acudientes':'users', '/educadores':'user', '/salones':'door', '/menores':'users'
};

const offer = ['/programas', '/grupos', '/periodos', '/salones'];
const information = ['/reportes', '/migracion'];
const account = ['/perfil', '/privacidad'];

const menuLabel = option => ({ '/dashboard': 'Panel general', '/grupos': 'Grupos', '/privacidad': 'Privacidad' })[option.path] || option.label;

export default function Layout({ children }) {
  const { usuario, cerrarSesion } = useAuth();
  const navegar = useNavigate();
  const { pathname } = useLocation();
  const [mobile,setMobile] = useState(false);
  const [compact, setCompact] = useState(() => matchMedia('(max-width: 900px)').matches);
  const trigger = useRef(null);
  const close = useRef(null);
  const opciones = menuPorRol(usuario.rol);
  const actual = opciones.find(o => pathname===o.path || pathname.startsWith(o.path+'/'));
  const sections = usuario.rol === 'administrativo' ? [
    ['Gestión', ['/dashboard', '/estudiantes', '/acudientes', '/educadores', '/matriculas']],
    ['Oferta académica', offer], ['Información', information], ['Cuenta', account]
  ] : [
    [usuario.rol === 'direccion' ? 'Visión estratégica' : 'Gestión académica',
      opciones.map(option => option.path).filter(path => !account.includes(path))],
    ['Cuenta', account]
  ];
  useEffect(() => {
    const query = matchMedia('(max-width: 900px)');
    const update = () => {
      setCompact(query.matches);
      if (!query.matches) setMobile(false);
    };
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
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
    <a className="skip-link" href="#contenido">Saltar al contenido</a>
    <aside id="navegacion" className={'sidebar'+(mobile?' mobile-open':'')}
      inert={compact && !mobile ? '' : undefined}>
      <Brand />
      {mobile && <button ref={close} className="btn ghost" onClick={() => {setMobile(false);trigger.current?.focus();}}>Cerrar menú</button>}
      <div className="workspace-label">Espacio de trabajo</div>
      <div className="role-box"><Icon name="grid" /><div><strong>{ETIQUETA_ROL[usuario.rol]}</strong><small>Centro Cultural Lucy Tejada</small></div></div>
      <nav aria-label="Navegación principal">
        {sections.map(([title, paths]) => <div key={title} className="nav-group">
          <div className="nav-label">{title}</div>
          {paths.map(path => opciones.find(option => option.path === path)).filter(Boolean).map(option =>
            <NavLink key={option.path} className="nav-item" to={option.path} onClick={() => {
              setMobile(false);
              if (compact) document.getElementById('contenido')?.focus();
            }}>
              {({ isActive }) => <><Icon name={icons[option.path] ?? 'file'} />{menuLabel(option)}
                {isActive && <span className="nav-dot" aria-hidden="true" />}</>}
            </NavLink>)}
        </div>)}
      </nav>
    </aside>
    {mobile && <button tabIndex={-1} className="mobile-overlay" aria-label="Cerrar menú" onClick={() => {setMobile(false);trigger.current?.focus();}} />}
    <div className="main-shell">
      <header className="topbar">
        <div className="breadcrumbs"><button ref={trigger} type="button" className="btn icon menu-trigger" aria-expanded={mobile}
          aria-controls="navegacion" aria-label="Abrir navegación" onClick={() => setMobile(!mobile)}><Icon name="menu" /></button>
                    <span>{ETIQUETA_ROL[usuario.rol]}</span><Icon name="chevron" size={13} />
          <strong>{actual ? menuLabel(actual) : 'Gestión académica'}</strong></div>
        <div className="top-actions">
          <div className="top-user"><span className="avatar" aria-hidden="true">
            {usuario.nombre?.split(/\s+/).slice(0, 2).map(part => part[0]).join('')}
          </span><div><strong>{usuario.nombre}</strong><small>{ETIQUETA_ROL[usuario.rol]}</small></div></div>
          <button type="button" className="btn icon" aria-label="Cerrar sesión" onClick={() => salir().catch(() => {})}><Icon name="logout" /></button>
        </div>
      </header>
      <main id="contenido" className="content" tabIndex={-1}>{children ?? <Outlet />}</main>
      <footer className="app-footer">GEA · Gestión académica Lucy Tejada<span>Pereira · Colombia</span></footer>
    </div>
  </div>;
}
