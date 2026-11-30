import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.jsx';
import { menuPorRol, ETIQUETA_ROL } from '../menu.js';

export default function Layout({ children }) {
  const { usuario, cerrarSesion } = useAuth();
  const navegar = useNavigate();
  const opciones = menuPorRol(usuario.rol);

  const salir = async () => {
    try {
      await cerrarSesion();
    } catch {
      // The local session has already been cleared.
    }
    navegar('/login');
  };

  return (
    <>
      <a className="saltar" href="#contenido">Saltar al contenido</a>
      <header className="cabecera">
        <div className="cabecera-interior">
          <span className="marca">Centro Cultural <strong>Lucy Tejada</strong></span>
          <nav id="navegacion" aria-label="Principal" className="nav">
            <ul>
              {opciones.map((o) => (
                <li key={o.path}>
                  <NavLink to={o.path} end={o.path === '/'}>
                    {o.label}
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>
          <div className="usuario">
            <span>
              {usuario.nombre}
              <small>{ETIQUETA_ROL[usuario.rol]}</small>
            </span>
            <button type="button" className="boton boton-secundario" onClick={salir}>Cerrar sesión</button>
          </div>
        </div>
      </header>
      <main id="contenido" tabIndex={-1} className="contenido">
        {children ?? <Outlet />}
      </main>
      <footer className="pie">
        <NavLink to="/privacidad">Aviso de privacidad y términos de uso</NavLink>
      </footer>
    </>
  );
}
