import { useEffect,useRef,useState } from 'react';
import { apiFetch } from '../api/client.js';

const recursos={
  salones:{titulo:'Salones',campos:{nombre:'Nombre del salón'}},
  educadores:{titulo:'Educadores',campos:{nombres:'Nombres',apellidos:'Apellidos',correo:'Correo electrónico',especialidad:'Especialidad',telefono:'Teléfono'}},
};
const edicionEducador={especialidad:'Especialidad',telefono:'Teléfono'};

export default function OfertaAdmin({ recurso }) {
  const config=recursos[recurso];
  const [lista,setLista]=useState(null);
  const [buscar,setBuscar]=useState('');
  const [consulta,setConsulta]=useState('');
  const [pagina,setPagina]=useState(1);
  const [revision,setRevision]=useState(0);
  const [error,setError]=useState('');
  const [edicion,setEdicion]=useState(null);
  const [busy,setBusy]=useState(false);
  const [mensaje,setMensaje]=useState('');
  const [confirmacion,setConfirmacion]=useState('');
  const dialog=useRef(null);
  useEffect(()=>{
    const abort=new AbortController();
    const params=new URLSearchParams({buscar:consulta,pagina:String(pagina),limite:'25'});
    setLista(null);setError('');
    apiFetch('/'+recurso+'?'+params,{signal:abort.signal})
      .then(data=>{if(!abort.signal.aborted)setLista(data);})
      .catch(e=>{if(!abort.signal.aborted)setError(e.message);});
    return ()=>abort.abort();
  },[recurso,consulta,pagina,revision]);
  function abrir(row=null,alternar=false) {
    const campos=row && recurso==='educadores'?edicionEducador:config.campos;
    setEdicion({id:row?.id,alternar,activo:Boolean(row?.activo),campos,
      datos:Object.fromEntries(Object.keys(campos).map(k=>[k,row?.[k]??'']))});
    setMensaje('');
    setConfirmacion('');
    dialog.current.showModal();
  }
  async function guardar(e) {
    e.preventDefault();
    if(busy)return;
    setBusy(true);setMensaje('');
    try {
      await apiFetch('/'+recurso+(edicion.id?'/'+edicion.id:''),{
        method:edicion.id?'PATCH':'POST',
        body:edicion.alternar?{activo:!edicion.activo}:edicion.datos
      });
      setConfirmacion(recurso==='educadores' && !edicion.id ? 'Cuenta creada y correo de invitación encolado.' : 'Cambios guardados.');
      dialog.current.close();
      setRevision(v=>v+1);
    }catch(err){setMensaje(err.message);}
    finally{setBusy(false);}
  }

  return <section className="stack">
    <header className="page-title"><div><h1>{config.titulo}</h1><p>{recurso==="salones"?"Gestiona los espacios de formación.":"Consulta educadores y envía invitaciones institucionales."}</p></div><div className="actions"><button className="btn primary" onClick={()=>abrir()}>{recurso==="salones"?"Nuevo salón":"Invitar educador"}</button></div></header>
    {confirmacion && <p role="status">{confirmacion}</p>}
    <section className="panel table-panel">
      <form className="table-tools" onSubmit={e=>{e.preventDefault();setPagina(1);setConsulta(buscar.trim());}}>
        <label className="field">Buscar por nombre<input maxLength={120} value={buscar} onChange={e=>setBuscar(e.target.value)} /></label>
        <button className="btn secondary">Buscar</button>
      </form>
      {error && <div role="alert">{error} <button className="btn secondary" onClick={()=>setRevision(v=>v+1)}>Reintentar</button></div>}
      {!lista && !error && <p role="status">Cargando…</p>}
      {lista?.length===0 && <p>{consulta?'No hay coincidencias.':'No hay registros en esta página.'}</p>}
      {!!lista?.length && <div className="table-scroll"><table>
        <thead><tr><th scope="col">Nombre</th>{recurso==="educadores" && <><th scope="col">Especialidad</th><th scope="col">Correo</th></>}<th scope="col">Estado</th><th scope="col">Acciones</th></tr></thead>
        <tbody>{lista.map(row=><tr key={row.id}><th scope="row">{row.nombre}</th>{recurso==="educadores" && <><td>{row.especialidad || "—"}</td><td>{row.correo}</td></>}<td><span className={"pill "+(row.activo?"success":"neutral")}>{row.activo?"Activo":"Inactivo"}</span></td>
          <td className="actions"><button className="btn secondary" onClick={()=>abrir(row)}>Editar</button>
          {recurso==='salones' && <button className="btn secondary" onClick={()=>abrir(row,true)}>{row.activo?'Desactivar':'Activar'}</button>}</td></tr>)}</tbody>
      </table></div>}
      <div className="actions"><button className="btn secondary" disabled={pagina===1||!lista} onClick={()=>setPagina(pagina-1)}>Anterior</button>
        <span>Página {pagina}</span><button className="btn secondary" disabled={lista?.length!==25} onClick={()=>setPagina(pagina+1)}>Siguiente</button></div>
    </section>
    <dialog ref={dialog} className="modal" aria-labelledby="titulo-oferta" onCancel={e=>{if(busy)e.preventDefault();}}>
      {edicion && <form onSubmit={guardar}>
        <header className="modal-header"><h2 id="titulo-oferta">{edicion.alternar?(edicion.activo?'Desactivar salón':'Activar salón'):edicion.id?'Editar registro':'Agregar registro'}</h2></header>
        <div className="modal-body form-grid">
          {edicion.alternar ? <p>Confirma el cambio de estado de {edicion.datos.nombre}.</p> :
            Object.entries(edicion.campos).map(([k,label])=><label key={k} className="field">{label}
              <input type={k==='correo'?'email':k==='telefono'?'tel':'text'} required={k!=='telefono'} value={edicion.datos[k]}
               onChange={e=>setEdicion({...edicion,datos:{...edicion.datos,[k]:e.target.value}})} /></label>)}
          {mensaje && <p role="alert">{mensaje}</p>}
        </div>
        <footer className="modal-footer"><button type="button" className="btn secondary" disabled={busy} onClick={()=>dialog.current.close()}>Cancelar</button>
          <button className="btn primary" disabled={busy}>{busy?'Guardando…':'Confirmar'}</button></footer>
      </form>}
    </dialog>
  </section>;
}
