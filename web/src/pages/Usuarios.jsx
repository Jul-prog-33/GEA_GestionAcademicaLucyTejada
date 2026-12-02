import { useEffect, useRef, useState } from 'react';
import { apiFetch } from '../api/client.js';
import { useAuth } from '../auth/AuthContext.jsx';
import { useCarga } from '../hooks.js';
import { ETIQUETA_ROL } from '../menu.js';
import { Icon } from '../icons.js';

const staff = ['educador', 'administrativo', 'ti', 'direccion'];
const limit = 15;
const labels = { invite: 'Invitar usuario', role: 'Cambiar rol', active: 'Cambiar estado', mfa: 'Restablecer MFA' };

export default function Usuarios() {
  const { usuario } = useAuth();
  const dialog = useRef(null);
  const [search, setSearch] = useState('');
  const [role, setRole] = useState('');
  const [page, setPage] = useState(1);
  const [action, setAction] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const params = new URLSearchParams({ buscar: search.trim(), pagina: page, limite: limit });
  if (role) params.set('rol', role);
  const url = '/usuarios?' + params;
  const accounts = useCarga(signal => apiFetch(url, { signal }), [url]);

  useEffect(() => {
    if (action && !dialog.current.open) dialog.current.showModal();
  }, [action]);

  function open(mode, row) {
    setError('');
    setMessage('');
    setAction({ mode, row, values: { nombres: '', apellidos: '', correo: '', rol: row?.rol ?? 'educador' } });
  }

  function change(event) {
    setAction({ ...action, values: { ...action.values, [event.target.name]: event.target.value } });
  }

  async function save(event) {
    event.preventDefault();
    if (busy) return;
    const { mode, row, values } = action;
    const body = mode === 'invite' ? values : mode === 'role' ? { rol: values.rol } :
      mode === 'mfa' ? { resetMfa: true } : { activo: !row.activo };
    setBusy(true);
    setError('');
    try {
      await apiFetch(row ? '/usuarios/' + row.id : '/usuarios', { method: row ? 'PATCH' : 'POST', body });
      dialog.current.close();
      setMessage(mode === 'invite' ? 'Cuenta creada y correo de invitación encolado.' : 'Cuenta actualizada.');
      accounts.recargar();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return <>
    <header className="page-title"><div><h1>Usuarios</h1><p>Gestiona cuentas, permisos y autenticación multifactor.</p></div>
      <div className="actions"><button className="btn primary" onClick={() => open('invite')}><Icon name="plus" /> Invitar usuario</button></div>
    </header>
    {message && <p role="status">{message}</p>}
    <section className="panel table-panel">
      <div className="table-tools">
        <label className="search"><Icon name="search" /><input value={search} maxLength={120} aria-label="Buscar usuario"
          placeholder="Buscar por nombre o correo" onChange={e => { setSearch(e.target.value); setPage(1); }} /></label>
        <label>Rol <select value={role} onChange={e => { setRole(e.target.value); setPage(1); }}>
          <option value="">Todos</option>{Object.entries(ETIQUETA_ROL).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select></label>
      </div>
      {accounts.cargando ? <p role="status" className="empty">Cargando cuentas…</p> : accounts.error ?
        <p className="empty" role="alert">{accounts.error}</p> : !accounts.datos?.length ?
          <p className="empty">No hay cuentas para esta búsqueda.</p> : <div className="table-scroll"><table>
            <thead><tr><th scope="col">Nombre</th><th scope="col">Correo</th><th scope="col">Rol</th>
              <th scope="col">Estado</th><th scope="col">MFA</th><th scope="col">Acciones</th></tr></thead>
            <tbody>{accounts.datos.map(row => <tr key={row.id}>
              <th scope="row">{row.nombres} {row.apellidos}</th><td>{row.correo}</td><td>{ETIQUETA_ROL[row.rol]}</td>
              <td><span className={'pill ' + (row.activo ? 'success' : 'neutral')}>{row.activo ? 'Activa' : 'Inactiva'}</span></td>
              <td>{row.mfa_habilitado ? 'Configurado' : 'Sin configurar'}</td>
              <td>{row.id === usuario.id ? 'Tu cuenta' : <div className="actions">
                {staff.includes(row.rol) && <button className="btn ghost" onClick={() => open('role', row)}>Cambiar rol</button>}
                <button className="btn secondary" onClick={() => open('active', row)}>{row.activo ? 'Desactivar' : 'Activar'}</button>
                {row.mfa_habilitado ? <button className="btn danger" onClick={() => open('mfa', row)}>Restablecer MFA</button> : null}
              </div>}</td>
            </tr>)}</tbody>
          </table></div>}
      <div className="table-footer"><span>Página {page}</span><div className="pagination">
        <button className="btn secondary" disabled={accounts.cargando || page === 1} onClick={() => setPage(page - 1)}>Anterior</button>
        <button className="btn secondary" disabled={accounts.cargando || accounts.datos?.length !== limit}
          onClick={() => setPage(page + 1)}>Siguiente</button>
      </div></div>
    </section>
    <dialog ref={dialog} className="modal" aria-labelledby="account-dialog" onClose={() => setAction(null)}
      onCancel={e => { if (busy) e.preventDefault(); }}>
      {action && <form onSubmit={save}>
        <header className="modal-header"><h2 id="account-dialog">{labels[action.mode]}</h2></header>
        <div className="modal-body form-grid">
          {error && <p role="alert">{error}</p>}
          {action.row && <p>{action.row.nombres} {action.row.apellidos} · {action.row.correo}</p>}
          {action.mode === 'invite' && [['nombres', 'Nombres'], ['apellidos', 'Apellidos'], ['correo', 'Correo electrónico']]
            .map(([name, label]) => <label key={name}>{label}<input name={name} required
              type={name === 'correo' ? 'email' : 'text'} maxLength={name === 'correo' ? 254 : 120}
              value={action.values[name]} onChange={change} /></label>)}
          {['role', 'invite'].includes(action.mode) && <label>Rol
            <select name="rol" value={action.values.rol} onChange={change}>
              {staff.map(item => <option value={item} key={item}>{ETIQUETA_ROL[item]}</option>)}
            </select></label>}
          {action.mode === 'active' && <p>{action.row.activo ? 'La cuenta perderá el acceso y se revocarán sus sesiones.' :
            'La cuenta volverá a tener acceso si su correo ya está verificado.'}</p>}
          {action.mode === 'mfa' && <p>La configuración de autenticación se revocará. La cuenta deberá configurar un nuevo autenticador cuando corresponda.</p>}
        </div>
        <footer className="modal-footer">
          <button type="button" className="btn secondary" disabled={busy} onClick={() => dialog.current.close()}>Cancelar</button>
          <button className="btn primary" disabled={busy || (action.mode === 'role' && action.values.rol === action.row.rol)}>
            {busy ? 'Guardando…' : action.mode === 'invite' ? 'Enviar invitación' : 'Confirmar cambio'}</button>
        </footer>
      </form>}
    </dialog>
  </>;
}
