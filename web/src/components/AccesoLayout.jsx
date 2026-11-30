import { Link, useLocation } from 'react-router-dom';
import Brand from './Brand.jsx';

export default function AccesoLayout({ children }) {
  const { pathname } = useLocation();
  return <div className="auth-shell">
    <aside className="auth-art" aria-hidden="true">
      <Brand />
      <div className="auth-art-main">
        <span className="auth-location">Educación artística · Pereira</span>
        <h2>El arte nos<br />encuentra<span>.</span></h2>
        <p>Una plataforma para aprender, crear y acompañar el talento de nuestra comunidad.</p>
        <div className="auth-pattern"><i /><i /><i /><i /><i /></div>
      </div>
      <small>Centro Cultural Lucy Tejada · Gestión académica</small>
    </aside>
    <div className="auth-main">
      <header className="auth-top">
        <span>GEA / Plataforma académica</span>
        {pathname !== '/login' && <Link className="btn ghost" to="/login">← Volver al acceso</Link>}
      </header>
      {children}
      <footer>GEA · Centro Cultural Lucy Tejada · Pereira, Colombia</footer>
    </div>
  </div>;
}