import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiFetch } from '../api/client.js';
import { useAuth } from '../auth/AuthContext.jsx';
import { useCarga } from '../hooks.js';

const blank = { version: '', titulo: '', contenidoHtml: '' };

export default function Privacidad({ management = false }) {
  const { usuario } = useAuth();
  const policy = useCarga(signal => apiFetch('/privacidad/vigente', { signal }), []);
  const [draft, setDraft] = useState(blank);
  const [published, setPublished] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [checked, setChecked] = useState(false);
  const [accepted, setAccepted] = useState('');
  const dialog = useRef(null);
  const current = policy.datos;
  const acceptance = useCarga(signal => current
    ? apiFetch('/privacidad/aceptacion', { signal }) : Promise.resolve(null), [current?.version]);

  useEffect(() => setChecked(false), [current?.version]);

  async function accept(event) {
    event.preventDefault();
    if (busy || !checked || !current) return;
    setBusy(true);
    setError('');
    try {
      await apiFetch('/privacidad/aceptar', { method: 'POST', body: { version: current.version, aceptaPrivacidad: true } });
      setAccepted(current.version);
      setChecked(false);
    } catch (err) {
      setError(err.message);
      if (err.status === 409) policy.recargar();
    } finally {
      setBusy(false);
    }
  }

  async function publish(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const result = await apiFetch('/privacidad', { method: 'POST', body: draft });
      setPublished(result.version);
      setDraft(blank);
      dialog.current.close();
      policy.recargar();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return <div className={management ? undefined : 'content'}>
    <header className="page-title"><div><h1>{management ? 'Gestión de privacidad' : current?.titulo ?? 'Política de tratamiento de datos'}</h1>
      <p>{management ? 'Revisa y publica la política institucional de tratamiento de datos.' : 'Consulta la política institucional vigente.'}</p></div>
      <div className="actions">{management ? <Link className="btn secondary" to="/privacidad">Vista pública</Link> :
        <Link className="btn secondary" to={usuario ? '/' : '/login'}>Volver al inicio</Link>}</div></header>
    {policy.cargando && <p className="empty" role="status">Cargando política…</p>}
    {policy.error && <p role="alert">{policy.error}</p>}
    {current && !policy.cargando && <article className="panel prose">
      {management && <h2>{current.titulo}</h2>}
      <p>Versión vigente <strong>{current.version}</strong></p>
      <div dangerouslySetInnerHTML={{ __html: current.contenido_html }} />
    </article>}
    {!management && usuario && current && <section className="panel">
      <header className="panel-head"><h2>Aceptación de la política</h2></header>
      {error && <p role="alert">{error}</p>}
      {acceptance.cargando ? <p role="status">Consultando aceptación…</p>
        : accepted === current.version || acceptance.datos?.version === current.version
        ? <p role="status">Aceptación registrada para la versión {current.version}.</p> : <form onSubmit={accept}>
        <label className="checkline"><input type="checkbox" required checked={checked} onChange={e => setChecked(e.target.checked)} />
          Acepto el tratamiento de mis datos según la versión {current.version}.</label>
        <button className="btn primary" disabled={busy || !checked || policy.cargando}>Registrar aceptación</button>
      </form>}
      {usuario.rol === 'acudiente' && <Link className="btn ghost" to="/menores">Autorizar tratamiento por menor</Link>}
    </section>}
    {management && <section className="panel">
      <header className="panel-head"><h2>Publicar una versión</h2></header>
      {published && <p role="status">Versión {published} publicada.</p>}
      <form className="form-grid" onSubmit={e => { e.preventDefault(); setError(''); dialog.current.showModal(); }}>
        {[['version', 'Versión'], ['titulo', 'Título']].map(([key, label]) => <label key={key}>{label}
          <input required maxLength={120} value={draft[key]} onChange={e => setDraft({ ...draft, [key]: e.target.value })} /></label>)}
        <label>Contenido de la política <textarea required maxLength={50000} rows={9} value={draft.contenidoHtml}
          onChange={e => setDraft({ ...draft, contenidoHtml: e.target.value })} /></label>
        <div className="panel-actions"><button className="btn primary"
          disabled={!Object.values(draft).every(value => value.trim())}>Revisar publicación</button></div>
      </form>
      <dialog ref={dialog} className="modal" aria-labelledby="policy-dialog" onCancel={e => { if (busy) e.preventDefault(); }}>
        <form onSubmit={publish}>
          <header className="modal-header"><h2 id="policy-dialog">Confirmar publicación</h2></header>
          <div className="modal-body"><p>La versión {draft.version} reemplazará la política vigente.</p>
            {error && <p role="alert">{error}</p>}</div>
          <footer className="modal-footer"><button type="button" className="btn secondary" disabled={busy}
            onClick={() => dialog.current.close()}>Cancelar</button><button className="btn primary" disabled={busy}>Publicar política</button></footer>
        </form>
      </dialog>
    </section>}
  </div>;
}
