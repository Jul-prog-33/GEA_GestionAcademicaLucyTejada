import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiFetch } from '../api/client.js';
import { useAuth } from '../auth/AuthContext.jsx';

export default function CambiarClave() {
  const [claveActual, setClaveActual] = useState('');
  const [claveNueva, setClaveNueva] = useState('');
  const [confirmacion, setConfirmacion] = useState('');
  const [error, setError] = useState('');
  const { usuario, iniciarSesion } = useAuth();
  const navigate = useNavigate();

  async function manejarCambio(e) {
    e.preventDefault();
    setError('');
    if (claveNueva.length < 8) return setError('La nueva contraseña debe tener al menos 8 caracteres.');
    if (claveNueva !== confirmacion) return setError('La confirmación no coincide.');

    try {
      const sesion = await apiFetch('/auth/cambiar-clave', {
        method: 'POST',
        body: { claveActual, claveNueva }
      });
      iniciarSesion(sesion);
      const esGestion = usuario && ['administrativo', 'direccion', 'ti'].includes(usuario.rol);
      navigate(esGestion ? '/dashboard' : '/mi-academico');
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <main className="auth-container" aria-labelledby="cambiar-clave-title">
      <h1 id="cambiar-clave-title">Cambio obligatorio de contraseña</h1>
      <p>Por seguridad, debe reemplazar su contraseña temporal antes de usar la plataforma.</p>
      {error && <div role="alert" className="alert-error">{error}</div>}
      <form onSubmit={manejarCambio}>
        <label htmlFor="actual">Contraseña actual (temporal)</label>
        <input id="actual" type="password" required value={claveActual} onChange={(e) => setClaveActual(e.target.value)} />

        <label htmlFor="nueva">Nueva contraseña (mínimo 8 caracteres)</label>
        <input id="nueva" type="password" required minLength={8} value={claveNueva} onChange={(e) => setClaveNueva(e.target.value)} />

        <label htmlFor="confirmar">Confirmar nueva contraseña</label>
        <input id="confirmar" type="password" required value={confirmacion} onChange={(e) => setConfirmacion(e.target.value)} />

        <button type="submit">Actualizar contraseña</button>
      </form>
    </main>
  );
}