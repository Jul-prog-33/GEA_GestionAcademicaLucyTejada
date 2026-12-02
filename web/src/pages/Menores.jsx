import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { apiFetch } from '../api/client.js';
import { useCarga } from '../hooks.js';
import { Icon } from '../icons.js';

const contact = { nombres: 'Nombres', apellidos: 'Apellidos', telefono: 'Teléfono', direccion: 'Dirección', barrio_zona: 'Barrio o zona', ciudad_origen: 'Ciudad de origen' };
const identity = { tipo_doc: 'Tipo de documento', numero_doc: 'Número de documento', fecha_nacimiento: 'Fecha de nacimiento' };
function edadActual(fechaNacimiento) {
  const hoy = new Date();
  const nacimiento = new Date(fechaNacimiento + 'T00:00:00');
  return hoy.getFullYear() - nacimiento.getFullYear()
    - (hoy.getMonth() < nacimiento.getMonth() || (hoy.getMonth() === nacimiento.getMonth() && hoy.getDate() < nacimiento.getDate()) ? 1 : 0);
}
const tiposDocumentoMenor = [
  ['TI', 'TI - Tarjeta de identidad'],
  ['RC', 'RC - Registro civil'],
  ['NUIP', 'NUIP - Número Único de Identificación Personal'],
  ['PPT', 'PPT - Permiso por Protección Temporal'],
  ['PEP', 'PEP - Permiso Especial de Permanencia'],
  ['PAS', 'PAS - Pasaporte']
];

export default function Menores() {
  const dialog = useRef(null);
  const [query, setQuery] = useSearchParams();
  const minors = useCarga(signal => apiFetch('/mi/estudiantes', { signal }), []);
  const policy = useCarga(signal => apiFetch('/privacidad/vigente', { signal }), []);
  const [action, setAction] = useState(null);
  const [accepted, setAccepted] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  function open(person = null, mode = 'edit') {
    setError('');
    setNotice('');
    setAccepted(false);
    setAction({ person, mode, values: person ? Object.fromEntries([...Object.keys(contact), 'genero'].map(key => [key, person[key] ?? ''])) : {} });
  }

  useEffect(() => {
    const requested = minors.datos?.find(person => String(person.id) === query.get('autorizar'));
    if (requested && policy.datos) {
      open(requested, 'authorize');
      setQuery({}, { replace: true });
    }
  }, [query, minors.datos, policy.datos, setQuery]);

  useEffect(() => setAccepted(false), [policy.datos?.version]);

  useEffect(() => {
    if (action && !dialog.current.open) dialog.current.showModal();
  }, [action]);

  async function save(event) {
    event.preventDefault();
    if (busy) return;
    const { person, mode, values } = action;
    const consent = { version: policy.datos?.version, aceptaPrivacidad: accepted };
    if ((!person || mode === 'authorize') && (!consent.version || !accepted)) return;
    const path = '/mi/estudiantes' + (person ? '/' + person.id : '');
    setBusy(true);
    setError('');
    try {
      await apiFetch(path + (mode === 'authorize' ? '/autorizar' : ''), {
        method: person && mode !== 'authorize' ? 'PATCH' : 'POST',
        body: mode === 'authorize' ? consent : person ? values : { ...values, ...consent }
      });
      dialog.current.close();
      setNotice(mode === 'authorize' ? 'Autorización registrada.' : person ? 'Datos actualizados.' : 'Menor registrado.');
      minors.recargar();
    } catch (err) {
      setError(err.message);
      if (err.status === 409) policy.recargar();
    } finally {
      setBusy(false);
    }
  }

  const authorize = action?.mode === 'authorize';
  const needsConsent = action && (authorize || !action.person);
  return <>
    <header className="page-title"><div><h1>Menores a cargo</h1><p>Gestiona los perfiles y las autorizaciones individuales.</p></div>
      <div className="actions"><button className="btn primary" disabled={!policy.datos || policy.cargando} onClick={() => open()}>
        <Icon name="plus" /> Registrar menor</button></div></header>
    {notice && <p role="status">{notice}</p>}
    {minors.error && <p className="form-error" role="alert">{minors.error}</p>}
    {policy.error && <p className="form-error" role="alert">No se pudo cargar la política vigente. {policy.error}</p>}
    {minors.cargando ? <p className="empty" role="status">Cargando menores…</p> :
      minors.datos?.length ? <div className="catalog-grid">{minors.datos.map(person => {
        const current = policy.datos && person.acepto_privacidad_version === policy.datos.version;
        return <article className="catalog-card panel" key={person.id}>
          <header className="panel-head">
            <div><h2>{person.nombres} {person.apellidos}</h2><p>{person.tipo_doc} {person.numero_doc}</p></div>
            <span className={'pill ' + (current ? 'success' : 'neutral')}>
              {current ? 'Autorización vigente' : policy.datos ? 'Autorización pendiente' : 'Política no disponible'}</span>
          </header>
          <p>Edad actual: {edadActual(person.fecha_nacimiento)} años</p>
          <div className="actions">
            <Link className="btn ghost" to={'/hoja-vida/' + person.id}>Hoja de vida</Link>
            <Link className="btn ghost" to={'/matriculas?menor=' + person.id}>Oferta y matrícula</Link>
            <button className="btn secondary" onClick={() => open(person)}>Editar datos</button>
            {!current && <button className="btn primary" disabled={!policy.datos} onClick={() => open(person, 'authorize')}>Autorizar</button>}
          </div>
        </article>;
      })}</div> : !minors.error && <p className="empty">No tienes menores vinculados.</p>}
    <dialog ref={dialog} className="modal" aria-labelledby="minor-dialog" onClose={() => setAction(null)}
      onCancel={event => { if (busy) event.preventDefault(); }}>
      {action && <form onSubmit={save}>
        <header className="modal-header"><h2 id="minor-dialog">{authorize ? 'Autorizar tratamiento de datos' : action.person ? 'Editar menor' : 'Registrar menor'}</h2></header>
        <div className="modal-body">
          {error && <p className="form-error" role="alert">{error}</p>}
          {authorize ? <p>{action.person.nombres} {action.person.apellidos}</p> : <div className="form-grid">
            {Object.entries(action.person ? contact : { ...identity, ...contact }).map(([key, label]) => <label key={key}>{label}
              {key === 'tipo_doc' ? (
                <select required value={action.values.tipo_doc ?? ''} onChange={e => {
                  const tipo = e.target.value;
                  const docActual = action.values.numero_doc ?? '';
                  const docLimpio = tipo === 'PAS' ? docActual : docActual.replace(/\D/g, '').slice(0, 15);
                  setAction({ ...action, values: { ...action.values, tipo_doc: tipo, numero_doc: docLimpio } });
                }}>
                  <option value="">Selecciona</option>
                  {tiposDocumentoMenor.map(([valor, etiqueta]) => <option key={valor} value={valor}>{etiqueta}</option>)}
                </select>
              ) : (
                <input
                  type={key === 'fecha_nacimiento' ? 'date' : key === 'telefono' ? 'tel' : 'text'}
                  inputMode={key === 'numero_doc' && action.values.tipo_doc !== 'PAS' ? 'numeric' : key === 'telefono' ? 'tel' : undefined}
                  required
                  value={action.values[key] ?? ''}
                  onChange={e => {
                    let val = e.target.value;
                    if (key === 'numero_doc') {
                      val = action.values.tipo_doc === 'PAS' ? val.replace(/[^A-Za-z0-9]/g, '').slice(0, 20) : val.replace(/\D/g, '').slice(0, 15);
                    } else if (key === 'telefono') {
                      val = val.replace(/\D/g, '').slice(0, 15);
                    }
                    setAction({ ...action, values: { ...action.values, [key]: val } });
                  }}
                />
              )}
            </label>)}
            <label>Género <select required value={action.values.genero ?? ''}
              onChange={e => setAction({ ...action, values: { ...action.values, genero: e.target.value } })}>
              <option value="">Selecciona</option>
              {['Femenino', 'Masculino', 'No binario', 'Prefiere no decir'].map(value => <option key={value}>{value}</option>)}
            </select></label>
          </div>}
          {needsConsent && <>
            <Link to="/privacidad" target="_blank" rel="noreferrer">Consultar política vigente</Link>
            <label className="checkline"><input type="checkbox" required checked={accepted} onChange={e => setAccepted(e.target.checked)} />
              Autorizo el tratamiento de los datos del menor según la política {policy.datos?.version}.</label>
          </>}
        </div>
        <footer className="modal-footer">
          <button type="button" className="btn secondary" disabled={busy} onClick={() => dialog.current.close()}>Cancelar</button>
          <button className="btn primary" disabled={busy || (needsConsent && (!accepted || policy.cargando || !policy.datos))}>
            {busy ? 'Guardando…' : authorize ? 'Registrar autorización' : 'Guardar datos'}
          </button>
        </footer>
      </form>}
    </dialog>
  </>;
}
