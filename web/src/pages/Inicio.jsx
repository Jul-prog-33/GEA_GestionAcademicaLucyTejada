import { Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.jsx';
import { menuPorRol, ETIQUETA_ROL } from '../menu.js';

export default function Inicio() {
  const { usuario } = useAuth();
  const accesos = (menuPorRol[usuario.rol] ?? []).filter((o) => o.ruta !== '/');
  return (
    <>
      <h1>Hola, {usuario.nombre}</h1>
      <p className="ayuda">Ingresaste como <strong>{ETIQUETA_ROL[usuario.rol]}</strong>.</p>
      {accesos.length > 0 && (
        <ul className="accesos">
          {accesos.map((o) => (
            <li key={o.ruta}><Link className="tarjeta acceso" to={o.ruta}>{o.etiqueta}</Link></li>
          ))}
        </ul>
      )}
    </>
  );
}
