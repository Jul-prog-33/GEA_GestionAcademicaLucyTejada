import { rutaInicio } from '../menu.js';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { apiFetch } from '../api/client.js';
import { useAuth } from '../auth/AuthContext.jsx';
import ConfiguracionMfa from '../components/ConfiguracionMfa.jsx';

export default function Login() {
  const [correo, setCorreo] = useState('');
  const [password, setPassword] = useState('');
  const [mostrarClave, setMostrarClave] = useState(false);
  const [mfaToken, setMfaToken] = useState(null);
  const [configuracionMfa, setConfiguracionMfa] = useState(null);
  const [recuperandoMfa, setRecuperandoMfa] = useState(false);
  const [sesionPendiente, setSesionPendiente] = useState(null);
  const [codigoMfa, setCodigoMfa] = useState('');
  const [copyStatus, setCopyStatus] = useState('');
  const [error, setError] = useState('');
  const [cargando, setCargando] = useState(false);

  const { iniciarSesion } = useAuth();
  const navigate = useNavigate();

  function redirigirTrasLogin(data) {
    iniciarSesion(data);
    if (data.debeCambiarClave) return navigate('/cambiar-clave');
    navigate(rutaInicio(data.usuario.rol));
  }

  async function manejarLogin(e) {
    e.preventDefault();
    if (cargando) return;
    setError('');
    setCargando(true);
    try {
      const data = await apiFetch('/auth/login', {
        method: 'POST',
        body: { correo, password }
      });
      if (data.mfaRequerido) {
        setMfaToken(data.mfaToken);
        setConfiguracionMfa(data.configuracionMfa ?? null);
        setPassword('');
      } else {
        redirigirTrasLogin(data);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setCargando(false);
    }
  }

  async function manejarMfa(e) {
    e.preventDefault();
    if (cargando) return;
    setError('');
    setCargando(true);
    try {
      const ruta = recuperandoMfa ? '/auth/mfa/recuperar' : '/auth/mfa/verificar';
      const data = await apiFetch(ruta, {
        method: 'POST',
        body: { mfaToken, codigo: codigoMfa }
      });
      if (data.mfaRequerido) {
        setMfaToken(data.mfaToken);
        setConfiguracionMfa(data.configuracionMfa);
        setRecuperandoMfa(false);
        setCodigoMfa('');
      } else if (data.codigosRecuperacion) {
        setSesionPendiente(data);
        setMfaToken(null);
        setConfiguracionMfa(null);
        setCodigoMfa('');
      } else {
        redirigirTrasLogin(data);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setCargando(false);
    }
  }

  function resetChallenge() {
    setRecuperandoMfa(false);
    setMfaToken(null);
    setConfiguracionMfa(null);
    setCodigoMfa('');
    setError('');
  }

  async function copyCodes() {
    try {
      await navigator.clipboard.writeText(sesionPendiente.codigosRecuperacion.join('\n'));
      setCopyStatus('Códigos copiados. Guárdalos en un lugar seguro.');
    } catch {
      setCopyStatus('Copia los códigos manualmente antes de continuar.');
    }
  }

  return (
    <main className="auth-form acceso-form" aria-labelledby="login-title">
      <div className="eyebrow">Centro Cultural Lucy Tejada</div>
      <h1 id="login-title">{sesionPendiente ? 'Códigos de recuperación' : configuracionMfa ? 'Configurar MFA' :
        recuperandoMfa ? 'Recuperar acceso a MFA' : mfaToken ? 'Verificación de seguridad' : 'Bienvenido a GEA'}</h1>
      {!mfaToken && !sesionPendiente && <p>Ingresa para consultar y gestionar tu actividad académica.</p>}

      {error && <div role="alert" className="alert-error">{error}</div>}

      {sesionPendiente ? (
        <section>

          <p>Guarde estos códigos en un lugar seguro. Cada código se puede usar una sola vez.</p>
          <ul>{sesionPendiente.codigosRecuperacion.map(codigo => <li key={codigo}><code>{codigo}</code></li>)}</ul>
                    <button className="btn secondary" type="button" onClick={copyCodes}>Copiar códigos</button>
          <button className="btn primary" type="button" onClick={() => redirigirTrasLogin(sesionPendiente)}>Continuar</button>
          {copyStatus && <p role="status">{copyStatus}</p>}
        </section>
      ) : !mfaToken ? (
        <form onSubmit={manejarLogin}>
          <label htmlFor="correo">Correo electrónico</label>
          <input id="correo" type="email" required value={correo} onChange={(e) => setCorreo(e.target.value)} autoComplete="username" />

          <label htmlFor="password">Contraseña</label>
          <input id="password" type={mostrarClave ? "text" : "password"} required value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />

          <div className="auth-credential-actions">
            <button className="btn ghost" type="button" onClick={() => setMostrarClave(visible => !visible)}>
              {mostrarClave ? 'Ocultar contraseña' : 'Mostrar contraseña'}
            </button>
            <Link className="btn ghost" to="/recuperar">¿Olvidaste tu contraseña?</Link>
          </div>

          <button className="btn primary full" type="submit" disabled={cargando}>{cargando ? 'Ingresando...' : 'Iniciar sesión'}</button>
        </form>
      ) : (
        <form onSubmit={manejarMfa}>
          <p><strong>Verificación MFA obligatoria</strong> para roles administrativos y TI.</p>
          {configuracionMfa && <ConfiguracionMfa uri={configuracionMfa} />}
          <label htmlFor="codigo-mfa">{recuperandoMfa ? 'Código de recuperación' : 'Código TOTP de 6 dígitos'}</label>
          <input
            id="codigo-mfa"
            type="text"
            inputMode={recuperandoMfa ? 'text' : 'numeric'}
            pattern={recuperandoMfa ? undefined : '[0-9]{6}'}
            maxLength={recuperandoMfa ? 16 : 6}
            autoComplete="one-time-code"
            required
            value={codigoMfa}
            onChange={(e) => setCodigoMfa(e.target.value)}
            autoFocus
          />
          <button className="btn primary full" type="submit" disabled={cargando}>{cargando ? 'Verificando...' : 'Verificar código'}</button>
          {!configuracionMfa && <button type="button" className="btn ghost" disabled={cargando} onClick={() => {
            setRecuperandoMfa(!recuperandoMfa);
            setCodigoMfa('');
          }}>{recuperandoMfa ? 'Usar autenticador' : 'Usar un código de recuperación'}</button>}
          <button type="button" className="btn ghost" disabled={cargando} onClick={resetChallenge}>
            Volver
          </button>
        </form>
      )}

      <div className="auth-link auth-links">
        <p><Link to="/registro">Crear una cuenta académica</Link></p><p><Link to="/activar">Activar cuenta</Link> · <Link to="/invitacion">Aceptar invitación</Link></p>
        <Link to="/privacidad">Aviso de Privacidad y Tratamiento de Datos (Ley 1581 de 2012)</Link>
      </div>
    </main>
  );
}