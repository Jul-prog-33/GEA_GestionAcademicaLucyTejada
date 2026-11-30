import { rutaInicio } from '../menu.js';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiFetch } from '../api/client.js';
import { useAuth } from '../auth/AuthContext.jsx';
import { passwordHint, validPassword } from '../auth/password.js';

export default function CambiarClave() {
  const [claveActual, setClaveActual] = useState('');
  const [claveNueva, setClaveNueva] = useState('');
  const [confirmacion, setConfirmacion] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const { usuario, iniciarSesion, limpiarSesion, debeCambiarClave } = useAuth();
  const navigate = useNavigate();

  async function manejarCambio(e) {
    e.preventDefault();
    if (busy) return;
    setError('');
    if (!validPassword(claveNueva)) return setError(passwordHint);
    if (claveNueva !== confirmacion) return setError('La confirmación no coincide.');

    setBusy(true);
    try {
      const sesion = await apiFetch('/auth/cambiar-clave', {
        method: 'POST',
        body: { claveActual, claveNueva }
      });
      iniciarSesion(sesion);
      navigate(rutaInicio(usuario?.rol));
    } catch (err) {
      if (err.status === 401) { limpiarSesion(); navigate('/login', { replace: true }); }
      else setError(err.message);
    } finally { setBusy(false); }
  }

  return (
    <main className="auth-form acceso-form" aria-labelledby="cambiar-clave-title">
      <h1 id="cambiar-clave-title">{debeCambiarClave ? "Cambia tu contraseña para continuar" : "Cambiar contraseña"}</h1>
      <p>{passwordHint}</p>
      {error && <div role="alert" className="alert-error">{error}</div>}
      <form onSubmit={manejarCambio}>
        <label htmlFor="actual">Contraseña actual</label>
        <input id="actual" autoComplete="current-password" type="password" required value={claveActual} onChange={(e) => setClaveActual(e.target.value)} />

        <label htmlFor="nueva">Nueva contraseña</label>
        <input id="nueva" autoComplete="new-password" type="password" required minLength={8} value={claveNueva} onChange={(e) => setClaveNueva(e.target.value)} />

        <label htmlFor="confirmar">Confirmar nueva contraseña</label>
        <input id="confirmar" autoComplete="new-password" type="password" required value={confirmacion} onChange={(e) => setConfirmacion(e.target.value)} />

        <button type="submit" className="btn primary full" disabled={busy}>{busy ? "Guardando…" : "Actualizar contraseña"}</button>
      </form>
    </main>
  );
}