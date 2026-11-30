import { useEffect,useState } from 'react';
import { Link } from 'react-router-dom';
import { apiFetch } from '../api/client.js';

const contacto={nombres:'Nombres',apellidos:'Apellidos',telefono:'Teléfono',direccion:'Dirección',barrio_zona:'Barrio o zona',ciudad_origen:'Ciudad de origen'};
const identidad={tipo_doc:'Tipo de documento',numero_doc:'Número de documento',fecha_nacimiento:'Fecha de nacimiento'};

export default function Menores() {
  const [lista,setLista]=useState(null);
  const [politica,setPolitica]=useState(null);
  const [form,setForm]=useState(null);
  const [seleccion,setSeleccion]=useState(null);
  const [acepta,setAcepta]=useState(false);
  const [error,setError]=useState('');
  const [mensaje,setMensaje]=useState('');
  const [ocupado,setOcupado]=useState(false);
  const [revision,setRevision]=useState(0);
  useEffect(()=>{
    const abort=new AbortController();
    Promise.all(['/mi/estudiantes','/privacidad/vigente'].map(path=>apiFetch(path,{signal:abort.signal})))
      .then(([personas,policy])=>{if(!abort.signal.aborted){setLista(personas);setPolitica(policy);}})
      .catch(e=>{if(!abort.signal.aborted)setError(e.message);});
    return ()=>abort.abort();
  },[revision]);

  function editar(persona=null) {
    setSeleccion(persona?.id??null);
    setForm(persona ? Object.fromEntries([...Object.keys(contacto),'genero'].map(k=>[k,persona[k]??''])) : {});
    setAcepta(false);
    setMensaje('');
    setError('');
  }
  async function operar(autorizar=false) {
    if (ocupado) return;
    setOcupado(true);setError('');setMensaje('');
    const path='/mi/estudiantes'+(seleccion?'/'+seleccion:'');
    const permiso={version:politica.version,aceptaPrivacidad:acepta};
    try {
      await apiFetch(path+(autorizar?'/autorizar':''),{
        method:seleccion && !autorizar?'PATCH':'POST',
        body:autorizar?permiso:seleccion?form:{...form,...permiso}
      });
      setMensaje(autorizar?'Autorización registrada.':seleccion?'Datos actualizados.':'Menor registrado.');
      if(!autorizar)setForm(null);
      setRevision(v=>v+1);
    } catch(e){setError(e.message);}
    finally{setOcupado(false);}
  }
  return <section className="stack">
    <div className="page-title"><h1>Menores a cargo</h1><button className="btn primary" disabled={!politica||ocupado} onClick={()=>editar()}>Registrar menor</button></div>
    {error && <p role="alert">{error}</p>}
    {error && !lista && <button className="btn secondary" onClick={()=>{setError('');setRevision(v=>v+1);}}>Reintentar</button>}
    {mensaje && <p role="status">{mensaje}</p>}
    {!lista && !error && <p role="status">Cargando menores…</p>}
    {lista?.length===0 && <p>No tienes menores vinculados.</p>}
    {lista?.map(p=><article key={p.id} className="panel panel-head">
      <h2>{p.nombres} {p.apellidos}</h2>
      <div className="actions"><Link className="btn secondary" to={'/hoja-vida/'+p.id}>Hoja de vida</Link>
        <button className="btn secondary" disabled={ocupado} onClick={()=>editar(p)}>Gestionar datos</button></div>
    </article>)}
    {form && <form className="panel form-grid" onSubmit={e=>{e.preventDefault();operar();}}>
      {Object.entries(seleccion?contacto:{...identidad,...contacto}).map(([k,label])=><label key={k} className="field">{label}
        <input type={k==='fecha_nacimiento'?'date':k==='telefono'?'tel':'text'} required value={form[k]??''}
          onChange={e=>setForm({...form,[k]:e.target.value})} /></label>)}
      <label className="field">Género<select required value={form.genero??''} onChange={e=>setForm({...form,genero:e.target.value})}>
        <option value="">Seleccione</option>{['Femenino','Masculino','No binario','Prefiere no decir'].map(g=><option key={g}>{g}</option>)}
      </select></label>
      <label className="checkline"><input type="checkbox" required={!seleccion} checked={acepta} onChange={e=>setAcepta(e.target.checked)} />
        Autorizo el tratamiento de datos del menor según la política {politica.version}.</label>
      <Link to="/privacidad" target="_blank" rel="noreferrer">Consultar política</Link>
      <div className="actions"><button className="btn primary" disabled={ocupado}>Guardar</button>
        {seleccion && <button type="button" className="btn secondary" disabled={!acepta||ocupado} onClick={()=>operar(true)}>Registrar autorización</button>}
        <button type="button" className="btn ghost" disabled={ocupado} onClick={()=>setForm(null)}>Cerrar</button></div>
    </form>}
  </section>;
}
