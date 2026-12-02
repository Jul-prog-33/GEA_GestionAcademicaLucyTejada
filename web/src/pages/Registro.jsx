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
const tiposDocumentoMayor = [
  ['CC', 'CC - Cedula de ciudadania'],
  ['CE', 'CE - Cedula de extranjeria'],
  ['PPT', 'PPT - Permiso por Proteccion Temporal'],
  ['PEP', 'PEP - Permiso Especial de Permanencia'],
  ['PAS', 'PAS - Pasaporte']
];

export default function Registro({ modoInicial = "registro" }) {
  const [form, setForm] = useState({ rol: 'estudiante', genero: '', aceptaPrivacidad: false });
  const [politica, setPolitica] = useState(null);
  const [modo, setModo] = useState(modoInicial);
  const [pasoInvitacion, setPasoInvitacion] = useState(1);
  const [error, setError] = useState('');
  const [erroresCampo, setErroresCampo] = useState({});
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

  const cambiar = (campo, valor) => {
    setForm(anterior => {
      let limpio = valor;
      if (campo === 'numero_doc') {
        limpio = anterior.tipo_doc === 'PAS'
          ? valor.replace(/[^A-Za-z0-9]/g, '').slice(0, 20)
          : valor.replace(/\D/g, '').slice(0, 15);
      } else if (campo === 'telefono') {
        limpio = valor.replace(/\D/g, '').slice(0, 15);
      }
      const siguiente = { ...anterior, [campo]: limpio };
      if (campo === 'tipo_doc' && limpio !== 'PAS' && anterior.numero_doc) {
        siguiente.numero_doc = anterior.numero_doc.replace(/\D/g, '').slice(0, 15);
      }
      return siguiente;
    });
    setErroresCampo(anterior => {
      if (!anterior[campo]) return anterior;
      const copia = { ...anterior };
      delete copia[campo];
      return copia;
    });
  };
  const ver = (modo) => {
    setModo(modo);
    setError('');
    setErroresCampo({});
    setMensaje('');
    setPasoInvitacion(1);
    setForm(anterior => ({ ...anterior, clave: '', confirmar: '', token: '' }));
  };

  const enfocarCampo = (campo) => {
    const el = document.getElementById('r-' + campo);
    el?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
    el?.focus?.();
  };

  async function enviar(event) {
    event.preventDefault();
    if (enviando) return;
    setError('');
    setErroresCampo({});
    setMensaje('');
    const { confirmar, token, clave, correo, ...perfil } = form;

    if (modo === 'invitacion' && pasoInvitacion === 1) {
      setEnviando(true);
      try {
        const resVer = await apiFetch('/auth/invitacion/verificar', {
          method: 'POST',
          body: { correo: (correo || '').trim() }
        });
        if (resVer?.correo) cambiar('correo', resVer.correo);
        setPasoInvitacion(2);
        setMensaje('Correo verificado. Ingresa el c?digo enviado a tu bandeja de entrada.');
      } catch (err) {
        setError(err.message);
      } finally {
        setEnviando(false);
      }
      return;
    }

    if (modo === 'invitacion' && pasoInvitacion === 2) {
      setEnviando(true);
      try {
        await apiFetch('/auth/invitacion/verificar', {
          method: 'POST',
          body: { correo: (correo || '').trim(), token: (token || '').trim() }
        });
        setPasoInvitacion(3);
        setMensaje('C?digo v?lido. Ahora define tu nueva contrase?a.');
      } catch (err) {
        setError(err.message);
      } finally {
        setEnviando(false);
      }
      return;
    }

    const necesitaClave = ['registro', 'restablecer'].includes(modo) || (modo === 'invitacion' && pasoInvitacion === 3);

    if (modo === 'registro') {
      const nuevosErrores = {};
      const doc = (perfil.numero_doc || '').trim();
      const tel = (perfil.telefono || '').trim();
      if (perfil.tipo_doc === 'PAS') {
        if (!/^[A-Za-z0-9]{5,20}$/.test(doc)) {
          nuevosErrores.numero_doc = 'El pasaporte debe tener entre 5 y 20 caracteres alfanum?ricos sin espacios.';
        }
      } else if (!/^\d{6,15}$/.test(doc)) {
        nuevosErrores.numero_doc = 'El n?mero de documento debe contener solo d?gitos (entre 6 y 15 n?meros).';
      }
      if (!/^\d{7,15}$/.test(tel)) {
        nuevosErrores.telefono = 'El tel?fono debe contener solo d?gitos (entre 7 y 15 n?meros).';
      }
      if (Object.keys(nuevosErrores).length > 0) {
        setErroresCampo(nuevosErrores);
        enfocarCampo(Object.keys(nuevosErrores)[0]);
        return;
      }
    }

    if (necesitaClave && !validPassword(clave)) {
      setErroresCampo({ clave: passwordHint });
      enfocarCampo('clave');
      return;
    }
    if (necesitaClave && clave !== confirmar) {
      setErroresCampo({ confirmar: 'La confirmaci?n no coincide con la contrase?a' });
      enfocarCampo('confirmar');
      return;
    }

    setEnviando(true);
    try {
      if (modo === 'registro') {
        if (!politica || !perfil.aceptaPrivacidad) throw new Error('Acepte la pol?tica de privacidad vigente');
        if (perfil.rol === 'acudiente') delete perfil.genero;
        const resReg = await apiFetch('/auth/registro', { method: 'POST', body: { ...perfil, correo, clave, version: politica.version } });
        ver('activar');
        if (resReg?.codigoSimulado) cambiar('token', resReg.codigoSimulado);
        setMensaje(resReg?.codigoSimulado ? 'Cuenta creada (modo simulado sin SMTP). El codigo ya fue cargado abajo: ' + resReg.codigoSimulado : 'Cuenta creada. Revise su correo para obtener el codigo de activacion.');
      } else if (modo === 'activar' || modo === 'invitacion') {
        await apiFetch('/auth/activar', {
          method: 'POST',
          body: {
            token,
            ...(modo === 'invitacion' ? { correo: (correo || '').trim(), clave } : {})
          }
        });
        cambiar('token', ''); cambiar('clave', ''); cambiar('confirmar', '');
        setPasoInvitacion(1);
        setMensaje('Cuenta activada. Ya puede iniciar sesi?n.');
      } else if (modo === 'recuperar') {
        const resRec = await apiFetch('/auth/recuperar', { method: 'POST', body: { correo } });
        if (resRec?.codigoSimulado) cambiar('token', resRec.codigoSimulado);
        setMensaje(resRec?.codigoSimulado ? 'Modo simulado sin SMTP. Codigo generado: ' + resRec.codigoSimulado : 'Si el correo corresponde a una cuenta, recibira un codigo para continuar.');
      } else {
        await apiFetch('/auth/restablecer', { method: 'POST', body: { token, clave } });
        cambiar('token', ''); cambiar('clave', ''); cambiar('confirmar', '');
        setMensaje('Contrase?a actualizada. Ya puede iniciar sesi?n.');
      }
    } catch (err) {
      setError(err.message);
      document.querySelector('.registro-form')?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
    } finally {
      setEnviando(false);
    }
  }

  const titulos = { registro: 'Crear cuenta', activar: 'Activar cuenta', invitacion: 'Aceptar invitaci?n', recuperar: 'Solicitar c?digo', restablecer: 'Restablecer contrase?a' };
  const mostrarCampo = ([campo]) => modo === 'registro'
    || (modo === 'recuperar' && campo === 'correo')
    || (modo === 'invitacion' && pasoInvitacion === 1 && campo === 'correo')
    || (modo === 'invitacion' && pasoInvitacion === 3 && ['clave', 'confirmar'].includes(campo))
    || (modo === 'restablecer' && ['clave', 'confirmar'].includes(campo));

  const textoBotonSubmit = enviando
    ? (modo === 'invitacion' ? 'Verificando...' : 'Procesando...')
    : modo === 'invitacion'
      ? (pasoInvitacion === 1 ? 'Continuar' : pasoInvitacion === 2 ? 'Verificar c?digo' : 'Aceptar invitaci?n')
      : titulos[modo];

  return (
    <main className={"auth-form acceso-form" + (modo === "registro" ? " registro-form" : "")} id="contenido">
      <form className="form-grid" onSubmit={enviar}>
        <h1>{titulos[modo]}</h1>
        {error && <p role="alert" className="aviso aviso-error">{error}</p>}
        {mensaje && <p role="status" className="aviso aviso-exito">{mensaje}</p>}
        {modo === 'registro' && <>
          <label htmlFor="r-rol">Tipo de cuenta</label>
          <select id="r-rol" value={form.rol} onChange={e => cambiar('rol', e.target.value)}>
            <option value="estudiante">Estudiante mayor de edad</option>
            <option value="acudiente">Acudiente</option>
          </select>
        </>}
        {modo === "invitacion" && (
          <div>
            <p style={{ fontWeight: 600, marginBottom: '0.25rem' }}>Paso {pasoInvitacion} de 3</p>
            <p style={{ marginTop: 0 }}>
              {pasoInvitacion === 1 && 'Ingresa el correo electr?nico al que recibiste la invitaci?n.'}
              {pasoInvitacion === 2 && <>Ingresa el c?digo de verificaci?n enviado a <strong>{form.correo}</strong>.</>}
              {pasoInvitacion === 3 && <>Crea una contrase?a segura para activar la cuenta de <strong>{form.correo}</strong>.</>}
            </p>
            {pasoInvitacion > 1 && (
              <button
                type="button"
                className="btn ghost"
                disabled={enviando}
                onClick={() => {
                  setError('');
                  setMensaje('');
                  setPasoInvitacion(pasoInvitacion === 3 ? 2 : 1);
                }}
              >
                {pasoInvitacion === 3 ? 'Volver al c?digo' : 'Cambiar correo'}
              </button>
            )}
          </div>
        )}
        {campos.filter(mostrarCampo).map(([campo, titulo, tipo = 'text']) => (
          <div key={campo}>
            <label htmlFor={'r-' + campo}>{titulo}</label>
            {campo === 'tipo_doc' ? (
              <select id="r-tipo_doc" required value={form.tipo_doc ?? ''} onChange={e => cambiar('tipo_doc', e.target.value)}>
                <option value="">Seleccione</option>
                {tiposDocumentoMayor.map(([valor, etiqueta]) => (
                  <option key={valor} value={valor}>{etiqueta}</option>
                ))}
              </select>
            ) : (
              <input
                id={'r-' + campo}
                type={tipo}
                required
                inputMode={campo === 'numero_doc' && form.tipo_doc !== 'PAS' ? 'numeric' : campo === 'telefono' ? 'tel' : undefined}
                placeholder={campo === 'numero_doc' ? (form.tipo_doc === 'PAS' ? 'Ej. AB123456' : 'Ej. 1088300400 (solo n?meros)') : undefined}
                autoComplete={tipo === "password" ? "new-password" : undefined}
                value={form[campo] ?? ''}
                onChange={e => cambiar(campo, e.target.value)}
              />
            )}
            {campo === 'clave' && !erroresCampo.clave && (
              <small style={{ color: '#475467', display: 'block', marginTop: '0.35rem', fontSize: '0.85rem' }}>
                {passwordHint}
              </small>
            )}
            {erroresCampo[campo] && (
              <small role="alert" style={{ color: '#b42318', display: 'block', marginTop: '0.35rem', fontWeight: 600, fontSize: '0.88rem' }}>
                {erroresCampo[campo]}
              </small>
            )}
          </div>
        ))}
        {modo === 'registro' && <>
          {form.rol === 'estudiante' && <>
            <label htmlFor="r-genero">G?nero</label>
            <select id="r-genero" required value={form.genero} onChange={e => cambiar('genero', e.target.value)}>
              <option value="">Seleccione</option>
              {generos.map(g => <option key={g}>{g}</option>)}
            </select>
          </>}
          <label><input type="checkbox" required checked={form.aceptaPrivacidad}
            onChange={e => cambiar('aceptaPrivacidad', e.target.checked)} />
            Acepto la pol?tica de privacidad vigente {politica?.version}
          </label>
          <Link to="/privacidad" target="_blank" rel="noreferrer">Consultar pol?tica</Link>
        </>}
        {(['activar','restablecer'].includes(modo) || (modo === 'invitacion' && pasoInvitacion === 2)) && <>
          <label htmlFor="r-token">C?digo enviado por correo</label>
          <input id="r-token" required autoComplete="one-time-code" value={form.token ?? ''} onChange={e => cambiar('token', e.target.value.trim())} />
        </>}
        <button className="btn primary full" type="submit" disabled={enviando || (modo === 'registro' && !politica)}>{textoBotonSubmit}</button>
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
