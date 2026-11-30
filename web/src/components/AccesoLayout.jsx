import Brand from './Brand.jsx';

export default function AccesoLayout({ children }) {
  return <div className="auth-shell">
    <aside className="auth-art" aria-hidden="true"><Brand /><div className="auth-art-main">
      <h2>Centro Cultural Lucy Tejada</h2><p>Formación artística en Pereira</p>
    </div></aside>
    <div className="auth-main">{children}</div>
  </div>;
}
