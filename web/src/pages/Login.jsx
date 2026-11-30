import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { apiFetch } from '../api/client.js';
import { useAuth } from '../auth/AuthContext.jsx';

export default function Login() {
  const [correo, setCorreo] = useState('');
  const [password, setPassword] = useState('');
  const [mfaToken, setMfaToken] = useState(null);
  const [configuracionMfa, setConfiguracionMfa] = useState(null);
  const [codigoMfa, setCodigoMfa] = useState('');
  const [error, setError] = useState('');
  const [cargando, setCargando] = useState(false);

  const { iniciarSesion } = useAuth();
  const navigate = useNavigate();

  function redirigirTrasLogin(data) {
    iniciarSesion(data);
    if (data.debeCambiarClave) return navigate('/cambiar-clave');
    const esGestion = ['administrativo', 'direccion', 'ti'].includes(data.usuario.rol);
    navigate(esGestion ? '/dashboard' : '/mi-academico');
  }

  async function manejarLogin(e) {
    e.preventDefault();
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
    setError('');
    setCargando(true);
    try {
      const data = await apiFetch('/auth/mfa/verificar', {
        method: 'POST',
        body: { mfaToken, codigo: codigoMfa }
      });
      redirigirTrasLogin(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setCargando(false);
    }
  }

  return (
    <main className="auth-container" aria-labelledby="login-title">
      <h1 id="login-title">GEA — Centro Cultural Lucy Tejada</h1>
      <p>Plataforma de Gestión Académica de los 7 Programas de Formación Artística</p>

      {error && <div role="alert" className="alert-error">{error}</div>}

      {!mfaToken ? (
        <form onSubmit={manejarLogin}>
          <label htmlFor="correo">Correo electrónico</label>
          <input id="correo" type="email" required value={correo} onChange={(e) => setCorreo(e.target.value)} autoComplete="username" />

          <label htmlFor="password">Contraseña</label>
          <input id="password" type="password" required value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />

          <button type="submit" disabled={cargando}>{cargando ? 'Ingresando...' : 'Iniciar sesión'}</button>
        </form>
      ) : (
        <form onSubmit={manejarMfa}>
          <p><strong>Verificación MFA obligatoria</strong> para roles administrativos y TI.</p>
          {configuracionMfa && <p>Importe este enlace en su aplicación autenticadora. <a href={configuracionMfa}>Configurar autenticador</a></p>}
          <label htmlFor="codigo-mfa">Código TOTP de 6 dígitos</label>
          <input
            id="codigo-mfa"
            type="text"
            inputMode="numeric"
            pattern="[0-9]{6}"
            maxLength={6}
            required
            value={codigoMfa}
            onChange={(e) => setCodigoMfa(e.target.value)}
            autoFocus
          />
          <button type="submit" disabled={cargando}>{cargando ? 'Verificando...' : 'Verificar código'}</button>
          <button type="button" className="btn-secondary" onClick={() => { setMfaToken(null); setConfiguracionMfa(null); setCodigoMfa(''); }}>
            Volver
          </button>
        </form>
      )}

      <footer>
        <Link to="/privacidad">Aviso de Privacidad y Tratamiento de Datos (Ley 1581 de 2012)</Link>
      </footer>
    </main>
  );
}