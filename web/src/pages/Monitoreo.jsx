import { useEffect, useState } from 'react';
import { apiFetch } from '../api/client.js';

const secciones = {
  auditoria: { titulo:'Auditoría', campos:{ accion:'Acción',recurso:'Recurso',resultado:'Resultado',desde:'Desde',hasta:'Hasta' },
    columnas:{ creado_en:'Fecha',rol:'Rol',accion:'Acción',recurso:'Recurso',resultado:'Resultado' } },
  notificaciones: { titulo:'Notificaciones', campos:{ tipo:'Evento',estado:'Estado' },
    columnas:{ creado_en:'Fecha',evento_tipo:'Evento',estado:'Estado',reintentos:'Reintentos',proximo_intento:'Próximo intento' } }
};

export default function Monitoreo({ recurso }) {
  const { titulo,campos,columnas }=secciones[recurso];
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
    <div className="panel">
      <form className="form-grid" onSubmit={e => {
        e.preventDefault();
        setPagina(1);
        setConsulta(Object.fromEntries(Object.entries(filtros).filter(([,v])=>v.trim())));
      }}>
        {Object.entries(campos).map(([k,label]) =>
          <label key={k} className="field">{label}
            <input type={['desde','hasta'].includes(k)?'date':'text'} value={filtros[k]??''}
              onChange={e=>setFiltros({...filtros,[k]:e.target.value})} />
          </label>)}
        <button className="btn primary">Aplicar filtros</button>
      </form>
      {estado.cargando && <p role="status">Cargando registros…</p>}
      {estado.error && <div role="alert">{estado.error} <button className="btn secondary" onClick={()=>setRevision(revision+1)}>Reintentar</button></div>}
      {!estado.cargando && !estado.error && (estado.filas.length ? <div className="table-scroll">
        <table><thead><tr>{Object.values(columnas).map(label=><th key={label} scope="col">{label}</th>)}</tr></thead>
        <tbody>{estado.filas.map(f=><tr key={f.id}>{Object.keys(columnas).map(k=><td key={k}>{f[k]??'—'}</td>)}</tr>)}</tbody></table>
      </div> : <p role="status">{Object.keys(consulta).length ? 'No hay coincidencias.' : 'No hay registros en esta página.'}</p>)}
      <div className="actions"><button className="btn secondary" disabled={pagina===1 || estado.cargando} onClick={()=>setPagina(pagina-1)}>Anterior</button>
        <span>Página {pagina}</span><button className="btn secondary" disabled={estado.cargando || estado.filas.length<25} onClick={()=>setPagina(pagina+1)}>Siguiente</button></div>
    </div>
  </section>;
}
