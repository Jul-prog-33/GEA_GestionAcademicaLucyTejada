import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from './AuthContext.jsx';

/**
 * Guarda de ruta. Sin `roles` basta con tener sesión.
 * La seguridad real está en el servidor; esto solo mejora la experiencia.
 */
export default function RequireRole({ roles, children }) {
  const { usuario, cargando, debeCambiarClave } = useAuth();
  const ubicacion = useLocation();

  if (cargando) return <p role="status" className="empty">Cargando…</p>;
  if (!usuario) return <Navigate to="/login" replace state={{ desde: ubicacion.pathname }} />;
  if (debeCambiarClave) return <Navigate to="/cambiar-clave" replace />;
  if (roles && !roles.includes(usuario.rol)) {
    return (
      <section role="alert" className="content">
        <h1>Acceso denegado</h1>
        <p className="notice error">Tu rol no tiene permiso para ver esta página.</p>
      </section>
    );
  }
  return children;
}
