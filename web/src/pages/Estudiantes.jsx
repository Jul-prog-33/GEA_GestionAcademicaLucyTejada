import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiFetch } from '../api/client.js';
import { Icon } from '../icons.js';

const limit = 12;

export default function Estudiantes({ recurso = 'estudiantes' }) {
  const guardians = recurso === 'acudientes';
  const [search, setSearch] = useState('');
  const [active, setActive] = useState('');
  const [page, setPage] = useState(1);
  const [result, setResult] = useState({});
  const params = new URLSearchParams({ pagina: page, limite: limit });
  if (search.trim()) params.set('buscar', search.trim());
  if (active) params.set('activo', active);
  const url = '/' + recurso + '?' + params;

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    apiFetch(url, { signal })
      .then(rows => { if (!signal.aborted) setResult({ url, rows }); })
      .catch(error => { if (!signal.aborted) setResult({ url, error: error.message }); });
    return () => controller.abort();
  }, [url]);

  const loading = result.url !== url;
  const rows = loading ? [] : result.rows ?? [];
  return <>
    <header className="page-title">
      <div><h1>{guardians ? 'Acudientes' : 'Estudiantes'}</h1>
        <p>{guardians ? 'Consulta y administra las cuentas de representación.' : 'Consulta y administra los perfiles de participantes.'}</p></div>
      <div className="actions"><Link className="btn primary" to={'/' + recurso + '/nuevo'}>
        <Icon name="plus" /> {guardians ? 'Registrar acudiente' : 'Registrar estudiante'}
      </Link></div>
    </header>
    <section className="panel table-panel" aria-label={guardians ? 'Acudientes' : 'Estudiantes'}>
      <div className="table-tools">
        <label className="search"><Icon name="search" /><input aria-label="Buscar por nombre o documento"
          placeholder="Buscar por nombre o documento" value={search} maxLength={120}
          onChange={event => { setSearch(event.target.value); setPage(1); }} /></label>
        <label>Estado <select value={active} onChange={event => { setActive(event.target.value); setPage(1); }}>
          <option value="">Todos</option><option value="1">Activos</option><option value="0">Inactivos</option>
        </select></label>
      </div>
      {loading ? <p role="status" className="empty">Cargando perfiles…</p>
        : result.error ? <p role="alert" className="empty">{result.error}</p>
        : !rows.length ? <p className="empty">No hay perfiles para esta búsqueda.</p>
        : <div className="table-scroll"><table>
          <thead><tr><th scope="col">Nombre</th><th scope="col">Documento</th><th scope="col">Teléfono</th>
            {guardians ? <th scope="col">Barrio o zona</th> : <><th scope="col">Programa actual</th><th scope="col">Grupo actual</th></>}<th scope="col">Estado</th><th scope="col">Acciones</th></tr></thead>
          <tbody>{rows.map(person => <tr key={person.id}>
            <th scope="row">{person.nombres} {person.apellidos}</th>
            <td>{person.tipo_doc} {person.numero_doc}</td><td>{person.telefono}</td>
            {guardians ? <td>{person.barrio_zona}</td> : <><td>{person.programa_actual || "—"}</td><td>{person.grupo_actual || "—"}</td></>}
            <td><span className={person.activo ? 'pill success' : 'pill neutral'}>{person.activo ? 'Activo' : 'Inactivo'}</span></td>
            <td><div className="actions">
              <Link className="btn ghost" to={'/' + recurso + '/' + person.id}>Editar</Link>
              {!guardians && <Link className="btn ghost" to={'/hoja-vida/' + person.id}>Hoja de vida</Link>}
            </div></td>
          </tr>)}</tbody>
        </table></div>}
      <div className="table-footer"><span>Página {page}</span><div className="pagination">
        <button className="btn secondary" disabled={page === 1 || loading} onClick={() => setPage(page - 1)}>Anterior</button>
        <button className="btn secondary" disabled={rows.length < limit || loading} onClick={() => setPage(page + 1)}>Siguiente</button>
      </div></div>
    </section>
  </>;
}
