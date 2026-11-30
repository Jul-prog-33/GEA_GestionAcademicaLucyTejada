import { useEffect, useState } from 'react';
import { apiFetch } from '../api/client.js';
import { useCarga } from '../hooks.js';

const secciones = {
  auditoria: { titulo:'Auditoría', campos:{ accion:'Acción',recurso:'Recurso',resultado:'Resultado',desde:'Desde',hasta:'Hasta' },
    columnas:{ creado_en:'Fecha',rol:'Rol',accion:'Acción',recurso:'Recurso',resultado:'Resultado' } },
  notificaciones: { titulo:'Notificaciones', campos:{ tipo:'Evento',estado:'Estado' },
    columnas:{ creado_en:'Fecha',evento_tipo:'Evento',estado:'Estado',reintentos:'Reintentos',proximo_intento:'Próximo intento' } }
};

export default function Monitoreo({ recurso }) {
  const { titulo,campos,columnas }=secciones[recurso];
  const [actorQuery, setActorQuery] = useState('');
  const actors = useCarga(signal => recurso === 'auditoria' ? apiFetch('/usuarios?' + new URLSearchParams({ buscar: actorQuery, limite: 20 }), { signal }) : Promise.resolve([]), [recurso, actorQuery]);
  const [selectedActor, setSelectedActor] = useState(null);
  const [filtros,setFiltros]=useState({});
  const [consulta,setConsulta]=useState({});
  const [pagina,setPagina]=useState(1);
  const [revision,setRevision]=useState(0);
  const [estado,setEstado]=useState({ filas:[],cargando:true,error:'' });
  useEffect(() => {
    const abort=new AbortController();
    const params=new URLSearchParams({ ...consulta,pagina:String(pagina),limite:'25' });
    setEstado({ filas:[],cargando:true,error:'' });
    apiFetch('/'+recurso+'?'+params,{signal:abort.signal})
      .then(filas => { if (!abort.signal.aborted) setEstado({filas,cargando:false,error:''}); })
      .catch(error => { if (!abort.signal.aborted) setEstado({filas:[],cargando:false,error:error.message}); });
    return () => abort.abort();
  },[recurso,consulta,pagina,revision]);

  return <section className="stack">
    <div className="page-title"><h1>{titulo}</h1></div>
    <div className="panel table-panel">
      <form className="table-tools" onSubmit={e => {
        e.preventDefault();
        setPagina(1);
        setConsulta(Object.fromEntries(Object.entries(filtros).filter(([,v])=>v.trim())));
      }}>
        {recurso === 'auditoria' && <>
          <label>Buscar actor <input maxLength={120} value={actorQuery} onChange={event => setActorQuery(event.target.value)} /></label>
          <label>Actor <select value={filtros.actor ?? ''} onChange={event => {
            const id = event.target.value;
            setSelectedActor(actors.datos?.find(row => String(row.id) === id) ?? selectedActor);
            setFiltros({ ...filtros, actor: id });
          }}>
            <option value="">Todos</option>
            {selectedActor && !actors.datos?.some(row => row.id === selectedActor.id) &&
              <option value={selectedActor.id}>{selectedActor.nombres} {selectedActor.apellidos}</option>}
            {actors.datos?.map(row => <option key={row.id} value={row.id}>{row.nombres} {row.apellidos} · {row.correo}</option>)}
          </select></label>
          {actors.error && <p role="alert">{actors.error}</p>}
        </>}
        {Object.entries(campos).map(([k,label]) =>
          <label key={k} className="field">{label}
            {['resultado', 'estado'].includes(k) ? <select value={filtros[k] ?? ''}
              onChange={e => setFiltros({ ...filtros, [k]: e.target.value })}>
              <option value="">Todos</option>
              {(k === 'resultado' ? ['EXITO', 'DENEGADO', 'ERROR'] : ['pendiente', 'enviado', 'fallido'])
                .map(value => <option key={value}>{value}</option>)}
            </select> : <input type={['desde', 'hasta'].includes(k) ? 'date' : 'text'} maxLength={120}
              value={filtros[k] ?? ''} onChange={e => setFiltros({ ...filtros, [k]: e.target.value })} />}
          </label>)}
        <button className="btn primary">Aplicar filtros</button>
      </form>
      {estado.cargando && <p role="status">Cargando registros…</p>}
      {estado.error && <div role="alert">{estado.error} <button className="btn secondary" onClick={()=>setRevision(revision+1)}>Reintentar</button></div>}
      {!estado.cargando && !estado.error && (estado.filas.length ? <div className="table-scroll">
        <table><thead><tr>{Object.values(columnas).map(label=><th key={label} scope="col">{label}</th>)}</tr></thead>
        <tbody>{estado.filas.map(f=><tr key={f.id}>{Object.keys(columnas).map(k=><td key={k}>{['estado', 'resultado'].includes(k) ? <span className='pill neutral'>{f[k]}</span> : f[k] ?? '—'}</td>)}</tr>)}</tbody></table>
      </div> : <p role="status">{Object.keys(consulta).length ? 'No hay coincidencias.' : 'No hay registros en esta página.'}</p>)}
      <div className="table-footer"><button className="btn secondary" disabled={pagina===1 || estado.cargando} onClick={()=>setPagina(pagina-1)}>Anterior</button>
        <span>Página {pagina}</span><button className="btn secondary" disabled={estado.cargando || estado.filas.length<25} onClick={()=>setPagina(pagina+1)}>Siguiente</button></div>
    </div>
  </section>;
}
