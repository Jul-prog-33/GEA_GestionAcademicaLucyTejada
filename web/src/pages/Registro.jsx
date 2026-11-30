import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiFetch } from '../api/client.js';
import { passwordHint, validPassword } from '../auth/password.js';

const campos = [
  ['nombres', 'Nombres'], ['apellidos', 'Apellidos'], ['tipo_doc', 'Tipo de documento'],
  ['numero_doc', 'Número de documento'], ['fecha_nacimiento', 'Fecha de nacimiento', 'date'],
  ['telefono', 'Teléfono', 'tel'], ['direccion', 'Dirección'], ['barrio_zona', 'Barrio o zona'],
  ['ciudad_origen', 'Ciudad de origen'], ['correo', 'Correo electrónico', 'email'],
  ['clave', 'Contraseña', 'password'], ['confirmar', 'Confirmar contraseña', 'password']
];
const generos = ['Femenino', 'Masculino', 'No binario', 'Prefiere no decir'];

export default function Registro({ modoInicial = "registro" }) {
  const [form, setForm] = useState({ rol: 'estudiante', genero: '', aceptaPrivacidad: false });
  const [politica, setPolitica] = useState(null);
  const [modo, setModo] = useState(modoInicial);
  const [error, setError] = useState('');
  const [mensaje, setMensaje] = useState('');
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    if (modo !== 'registro') return;
    const controller = new AbortController();
    const { signal } = controller;
    apiFetch('/privacidad/vigente', { signal }).then(value => { if (!signal.aborted) setPolitica(value); })
      .catch(err => { if (!signal.aborted) setError(err.message); });
    return () => controller.abort();
  }, [modo]);

  const cambiar = (campo, valor) => setForm(anterior => ({ ...anterior, [campo]: valor }));
  const ver = (modo) => {
    setModo(modo);
    setError('');
    setMensaje('');
    setForm(anterior => ({ ...anterior, clave: '', confirmar: '', token: '' }));
  };

  async function enviar(event) {
    event.preventDefault();
    if (enviando) return;
    setError('');
    setMensaje('');
    const { confirmar, token, clave, correo, ...perfil } = form;
    const necesitaClave = ['registro','restablecer','invitacion'].includes(modo);
    if (necesitaClave && clave !== confirmar) {
      setError('La confirmación no coincide con la contraseña');
      return;
    }
    if (necesitaClave && !validPassword(clave)) { setError(passwordHint); return; }
    setEnviando(true);
    try {
      if (modo === 'registro') {
        if (!politica || !perfil.aceptaPrivacidad) throw new Error('Acepte la política de privacidad vigente');
        if (perfil.rol === 'acudiente') delete perfil.genero;
        await apiFetch('/auth/registro', { method: 'POST', body: { ...perfil, correo, clave, version: politica.version } });
        ver('activar');
        setMensaje('Cuenta creada. Revise su correo para obtener el código de activación.');
      } else if (modo === 'activar' || modo === 'invitacion') {
        await apiFetch('/auth/activar', { method: 'POST', body: { token, ...(modo === 'invitacion' ? { clave } : {}) } });
        cambiar('token', ''); cambiar('clave', ''); cambiar('confirmar', '');
        setMensaje('Cuenta activada. Ya puede iniciar sesión.');
      } else if (modo === 'recuperar') {
        await apiFetch('/auth/recuperar', { method: 'POST', body: { correo } });
        setMensaje('Si el correo corresponde a una cuenta, recibirá un código para continuar.');
      } else {
        await apiFetch('/auth/restablecer', { method: 'POST', body: { token, clave } });
        cambiar('token', ''); cambiar('clave', ''); cambiar('confirmar', '');
        setMensaje('Contraseña actualizada. Ya puede iniciar sesión.');
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setEnviando(false);
    }
  }

  const titulos = { registro: 'Crear cuenta', activar: 'Activar cuenta', invitacion: 'Aceptar invitación', recuperar: 'Solicitar código', restablecer: 'Restablecer contraseña' };
  const mostrarCampo = ([campo]) => modo === 'registro' || (modo === 'recuperar' && campo === 'correo')
    || (['restablecer','invitacion'].includes(modo) && ['clave','confirmar'].includes(campo));

  return (
    <main className={"auth-form acceso-form" + (modo === "registro" ? " registro-form" : "")} id="contenido">
      <form className="form-grid" onSubmit={enviar}>
        <h1>{titulos[modo]}</h1>
        {["registro", "restablecer", "invitacion"].includes(modo) && <p>{passwordHint}</p>}
        {error && <p role="alert" className="aviso aviso-error">{error}</p>}
        {mensaje && <p role="status" className="aviso aviso-exito">{mensaje}</p>}
        {modo === 'registro' && <>
          <label htmlFor="r-rol">Tipo de cuenta</label>
          <select id="r-rol" value={form.rol} onChange={e => cambiar('rol', e.target.value)}>
            <option value="estudiante">Estudiante mayor de edad</option>
            <option value="acudiente">Acudiente</option>
          </select>
        </>}
        {modo === "invitacion" && <p>Usa el código enviado a tu correo y establece tu contraseña.</p>}
        {campos.filter(mostrarCampo).map(([campo, titulo, tipo = 'text']) => (
          <div key={campo}>
            <label htmlFor={'r-' + campo}>{titulo}</label>
            <input id={'r-' + campo} type={tipo} required autoComplete={tipo === "password" ? "new-password" : undefined} value={form[campo] ?? ''} onChange={e => cambiar(campo, e.target.value)} />
          </div>
        ))}
        {modo === 'registro' && <>
          {form.rol === 'estudiante' && <>
            <label htmlFor="r-genero">Género</label>
            <select id="r-genero" required value={form.genero} onChange={e => cambiar('genero', e.target.value)}>
              <option value="">Seleccione</option>
              {generos.map(g => <option key={g}>{g}</option>)}
            </select>
          </>}
          <label><input type="checkbox" required checked={form.aceptaPrivacidad}
            onChange={e => cambiar('aceptaPrivacidad', e.target.checked)} />
            Acepto la política de privacidad vigente {politica?.version}
          </label>
          <Link to="/privacidad" target="_blank" rel="noreferrer">Consultar política</Link>
        </>}
        {['activar','invitacion','restablecer'].includes(modo) && <>
          <label htmlFor="r-token">Código enviado por correo</label>
          <input id="r-token" required autoComplete="one-time-code" value={form.token ?? ''} onChange={e => cambiar('token', e.target.value.trim())} />
        </>}
        <button className="btn primary full" type="submit" disabled={enviando || (modo === 'registro' && !politica)}>{titulos[modo]}</button>
        <p className="ayuda"><Link to="/login">Iniciar sesión</Link></p>
        <div>
          {Object.entries(titulos).filter(([opcion]) => opcion !== modo).map(([opcion, titulo]) => (
            <button className="btn ghost" key={opcion} type="button" disabled={enviando} onClick={() => ver(opcion)}>{titulo}</button>
          ))}
        </div>
      </form>
    </main>
  );
}
