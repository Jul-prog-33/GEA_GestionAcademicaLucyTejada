import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiFetch } from '../api/client.js';
import { Icon } from '../icons.js';
import { ETIQUETA_ROL } from '../menu.js';
import { useAuth } from '../auth/AuthContext.jsx';

const identity = [['nombres', 'Nombres'], ['apellidos', 'Apellidos']];
const contact = [
  ['telefono', 'Teléfono'], ['direccion', 'Dirección'],
  ['barrio_zona', 'Barrio o zona'], ['ciudad_origen', 'Ciudad de origen']
];

export default function Perfil() {
  const auth = useAuth();
  const [profile, setProfile] = useState(null);
  const [form, setForm] = useState({});
  const [hasContact, setHasContact] = useState(false);
  const [contactError, setContactError] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    async function load() {
      try {
        const account = await apiFetch('/usuarios/perfil', { signal });
        let address;
        let failed = false;
        if (['estudiante', 'acudiente'].includes(account.rol)) {
          try { address = await apiFetch('/mi/perfil', { signal }); }
          catch { failed = true; }
        }
        if (signal.aborted) return;
        setForm({ nombres: account.nombres, apellidos: account.apellidos, ...address });
        setHasContact(Boolean(address));
        setContactError(failed);
        setProfile(account);
      } catch (err) {
        if (!signal.aborted) setError(err.message);
      }
    }
    load();
    return () => controller.abort();
  }, []);

  async function save(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setSaved(false);
    setError('');
    let identitySaved = false;
    try {
      const { nombres, apellidos, ...address } = form;
      const updated = await apiFetch('/usuarios/perfil', { method: 'PATCH', body: { nombres, apellidos } });
      identitySaved = true;
      setProfile(previous => ({ ...previous, ...updated }));
      auth?.actualizarIdentidad(updated);
      if (hasContact) await apiFetch('/mi/perfil', { method: 'PATCH', body: address });
      setSaved(true);
    } catch (err) {
      setError(identitySaved ? 'Los nombres se guardaron. Los datos de contacto no se guardaron. ' + err.message : err.message);
    } finally {
      setBusy(false);
    }
  }

  function fields(definitions) {
    return definitions.map(([name, label]) => <label key={name}>{label}
      <input name={name} value={form[name] ?? ''} required onChange={event => setForm({ ...form, [name]: event.target.value })} />
    </label>);
  }

  return <>
    <header className="page-title">
      <div><h1>Mi perfil</h1><p>Actualiza tus datos personales y de contacto.</p></div>
      <div className="actions"><Link className="btn secondary" to="/cambiar-clave"><Icon name="lock" /> Cambiar contraseña</Link></div>
    </header>
    {error && <p role="alert">{error}</p>}
    {saved && <p role="status">Perfil actualizado.</p>}
    {!profile ? (!error && <p role="status" className="panel">Cargando perfil…</p>) : <>
      <section className="profile-banner">
        <span className="avatar" aria-hidden="true">{profile.nombres?.[0]}{profile.apellidos?.[0]}</span>
        <div><h2>{profile.nombres} {profile.apellidos}</h2><p>{profile.correo}</p></div>
        <span className="pill neutral">{ETIQUETA_ROL[profile.rol]}</span>
      </section>
      <form onSubmit={save}>
        <div className="detail-grid">
          <section className="panel">
            <header className="panel-head"><h2>Datos personales</h2></header>
            <div className="form-grid">{fields(identity)}</div>
          </section>
          {(hasContact || contactError) && <section className="panel">
            <header className="panel-head"><h2>Información de contacto</h2></header>
            {contactError ? <p role="status">No se pudieron cargar los datos de contacto.</p>
              : <div className="form-grid">{fields(contact)}</div>}
          </section>}
        </div>
        <div className="panel-actions"><button className="btn primary" disabled={busy}>{busy ? 'Guardando…' : 'Guardar cambios'}</button></div>
      </form>
    </>}
  </>;
}
