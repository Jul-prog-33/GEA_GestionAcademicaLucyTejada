import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { apiFetch } from '../api/client.js';
import { Icon } from '../icons.js';

const contact = [
  ['nombres', 'Nombres', 120], ['apellidos', 'Apellidos', 120],
  ['tipo_doc', 'Tipo de documento', 12], ['numero_doc', 'Número de documento', 32],
  ['telefono', 'Teléfono', 30], ['direccion', 'Dirección', 160],
  ['barrio_zona', 'Barrio o zona', 120], ['ciudad_origen', 'Ciudad de origen', 120]
];
const genders = ['Femenino', 'Masculino', 'No binario', 'Prefiere no decir'];

function age(date) {
  if (!date) return null;
  const now = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota', year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(new Date());
  const [year, month, day] = date.slice(0, 10).split('-').map(Number);
  const part = name => Number(now.find(entry => entry.type === name).value);
  return part('year') - year - Number(part('month') * 100 + part('day') < month * 100 + day);
}

export default function EstudianteForm({ recurso = 'estudiantes' }) {
  const { id } = useParams();
  const guardians = recurso === 'acudientes';
  const label = guardians ? 'acudiente' : 'estudiante';
  const endpoint = '/' + recurso + (id ? '/' + id : '');
  const dialog = useRef(null);
  const [record, setRecord] = useState(null);
  const [form, setForm] = useState({});
  const [guardianQuery, setGuardianQuery] = useState('');
  const [guardianOptions, setGuardianOptions] = useState([]);
  const [guardianError, setGuardianError] = useState('');
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [transitionError, setTransitionError] = useState('');
  const [notice, setNotice] = useState('');
  const minor = !guardians && form.fecha_nacimiento && age(form.fecha_nacimiento) < 18;
  const canTransition = !guardians && record && !record.usuario_id && age(record.fecha_nacimiento) >= 18;

  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    const { signal } = controller;
    apiFetch(endpoint, { signal }).then(person => {
      if (!signal.aborted) { setRecord(person); setForm(person); }
    }).catch(err => { if (!signal.aborted) setError(err.message); });
    return () => controller.abort();
  }, [endpoint, id]);

  useEffect(() => {
    if (!minor) return;
    const controller = new AbortController();
    const { signal } = controller;
    const current = record?.acudiente_id;
    Promise.all([
      apiFetch('/acudientes?' + new URLSearchParams({ activo: 1, limite: 20, buscar: guardianQuery.trim() }), { signal }),
      current ? apiFetch('/acudientes/' + current, { signal }) : null
    ]).then(([options, original]) => {
      if (!signal.aborted) {
        setGuardianOptions(original && !options.some(person => person.id === original.id) ? [original, ...options] : options);
        setGuardianError('');
      }
    }).catch(err => { if (!signal.aborted) setGuardianError(err.message); });
    return () => controller.abort();
  }, [minor, guardianQuery, record?.acudiente_id]);

  function update(event) {
    setForm({ ...form, [event.target.name]: event.target.value });
  }

  async function save(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    const editable = guardians && id ? contact.slice(2) : contact;
    const body = Object.fromEntries(editable.map(([name]) => [name, (form[name] ?? '').trim()]));
    if (!guardians) body.genero = form.genero;
    if (!id) body.fecha_nacimiento = form.fecha_nacimiento;
    if (!id && (guardians || !minor)) body.correo = form.correo;
    if (minor && form.acudiente_id && (!id || Number(form.acudiente_id) !== record.acudiente_id)) {
      body.acudiente_id = Number(form.acudiente_id);
    }
    try {
      const response = await apiFetch(endpoint, { method: id ? 'PATCH' : 'POST', body });
      if (id) { setRecord(response); setForm(previous => ({ ...previous, ...response })); }
      else { setForm({}); setGuardianQuery(''); }
      setNotice(id ? 'Cambios guardados.' : minor
        ? 'Registro creado. El acudiente puede autorizar la política de privacidad para el menor.'
        : 'Registro creado y correo de activación encolado.');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function transition(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setTransitionError('');
    try {
      const updated = await apiFetch(endpoint + '/mayoria-edad', { method: 'POST', body: { correo: email.trim() } });
      dialog.current.close();
      setRecord(updated);
      setForm(updated);
      setNotice('Cuenta individual creada y correo de activación encolado.');
    } catch (err) {
      setTransitionError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return <>
    <header className="page-title">
      <div><h1>{id ? 'Editar ' : 'Registrar '}{label}</h1><p>Datos de identificación y contacto.</p></div>
      <div className="actions"><Link className="btn secondary" to={'/' + recurso}><Icon name="back" /> Volver</Link></div>
    </header>
    {notice && <p role="status">{notice}</p>}
    {error && <p role="alert">{error}</p>}
    {id && !record ? (!error && <p className="panel" role="status">Cargando perfil…</p>) :
      <form className="panel" onSubmit={save} aria-label={'Datos del ' + label}>
        <div className="form-grid">
          {contact.map(([name, title, length]) => <label key={name}>{title}
            <input name={name} required disabled={Boolean(guardians && id && (name === "nombres" || name === "apellidos"))}
              maxLength={length} value={form[name] ?? ''} onChange={update} />
          </label>)}
          {(!id || !guardians) && <label>Fecha de nacimiento
            <input type="date" name="fecha_nacimiento" required disabled={Boolean(id)}
              value={form.fecha_nacimiento?.slice(0, 10) ?? ''} onChange={update} />
          </label>}
          {!guardians && <label>Género<select required name="genero" value={form.genero ?? ''} onChange={update}>
            <option value="">Selecciona</option>{genders.map(gender => <option key={gender}>{gender}</option>)}
          </select></label>}
          {!id && (guardians || (form.fecha_nacimiento && !minor)) && <label>Correo electrónico
            <input type="email" name="correo" required value={form.correo ?? ''} onChange={update} /></label>}
          {minor && <>
            <label>Buscar acudiente por nombre o documento
              <input value={guardianQuery} maxLength={120} onChange={event => setGuardianQuery(event.target.value)} />
            </label>
            <label>Acudiente responsable
              <select required name="acudiente_id" value={form.acudiente_id ?? ''} onChange={update}>
                <option value="">Selecciona un acudiente</option>
                {guardianOptions.map(person => <option key={person.id} value={person.id}>{person.nombres} {person.apellidos} · {person.numero_doc}</option>)}
              </select>
            </label>
            {guardianError && <p role="alert">{guardianError}</p>}
          </>}
        </div>
        <div className="panel-actions"><button className="btn primary" disabled={busy}>{busy ? 'Guardando…' : 'Guardar'}</button></div>
      </form>}
    {canTransition && <section className="panel">
      <header className="panel-head"><div><h2>Mayoría de edad</h2><p>Envía una invitación para activar su cuenta individual.</p></div>
        <button className="btn secondary" onClick={() => { setEmail(''); setTransitionError(''); dialog.current.showModal(); }}>Iniciar transición</button>
      </header>
    </section>}
    <dialog ref={dialog} className="modal" aria-labelledby="transition-title" onCancel={event => { if (busy) event.preventDefault(); }}>
      <form onSubmit={transition}>
        <header className="modal-header"><h2 id="transition-title">Confirmar transición de mayoría de edad</h2></header>
        <div className="modal-body">
          <p>Finaliza la representación del acudiente y envía la invitación a la cuenta individual del estudiante.</p>
          {transitionError && <p role="alert">{transitionError}</p>}
          <label>Correo del estudiante<input type="email" required value={email} onChange={event => setEmail(event.target.value)} /></label>
        </div>
        <div className="modal-footer">
          <button type="button" className="btn secondary" disabled={busy} onClick={() => dialog.current.close()}>Cancelar</button>
          <button className="btn primary" disabled={busy}>Enviar invitación</button>
        </div>
      </form>
    </dialog>
  </>;
}
