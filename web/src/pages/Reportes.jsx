import { useAuth } from '../auth/AuthContext.jsx';
import { useEffect, useRef, useState } from 'react';
import { apiFetch, descargarArchivo } from '../api/client.js';

export default function Reportes() {
  const { usuario } = useAuth();
  const educador=usuario?.rol==='educador';
  const [grupos,setGrupos]=useState([]);
  const [grupoId,setGrupoId]=useState('');
  const [tipo,setTipo]=useState('');
  const [trabajos,setTrabajos] = useState([]);
  const controlador=useRef(null);
  const [periodos,setPeriodos] = useState([]);
  const [filtros, setFiltros] = useState({ periodoId: '', genero: '', barrioZona: '' });
  const [resultado, setResultado] = useState({ resumen: { totalRegistros: 0, participantesUnicos: 0 }, filas: [] });
  const [error, setError] = useState('');

  const queryString = new URLSearchParams(
    Object.entries({...filtros,grupoId}).filter(([, v]) => v)
  ).toString();

  async function consultar() {
    if (educador && !grupoId) return;
    setError('');
    try {
      const params=new URLSearchParams(queryString);
      if(tipo)params.set('tipo',tipo);
      const data = await apiFetch(`/reportes${queryString ? `?${queryString}` : ''}`);
      setResultado(data);
    } catch (err) {
      setError(err.message);
    }
  }

  const [generando, setGenerando] = useState(false);

  async function exportar(formato) {
    if (educador && !grupoId) return;
    setError('');
    if (controlador.current) return;
    const abort=new AbortController();
    controlador.current=abort;
    setGenerando(true);
    try {
      const trabajo = await apiFetch('/reportes/trabajos', {
        method: 'POST', signal:abort.signal, body: { formato, ...(tipo?{tipo}:{}), filtros: Object.fromEntries(new URLSearchParams(queryString)) }
      });
      for (let intento = 0; intento < 40; intento++) {
        await new Promise(resolve => setTimeout(resolve, 1500));
        if (abort.signal.aborted) return;
        const actual = await apiFetch('/reportes/trabajos/' + trabajo.id,{signal:abort.signal});
        setTrabajos(items=>[actual,...items.filter(item=>item.id!==actual.id)]);
        if (actual.estado === 'fallido') throw new Error(actual.error);
        if (actual.estado === 'listo') {
          return;
        }
      }
      throw new Error('El reporte continúa en la cola. Identificador: ' + trabajo.id);
    } catch (err) {
      setError(err.message);
    } finally {
      if (!abort.signal.aborted) setGenerando(false);
      if (controlador.current===abort) controlador.current=null;
    }
  }

  useEffect(() => {
    consultar();
    const abort=new AbortController();
    if (educador) apiFetch('/grupos?limite=100',{signal:abort.signal}).then(setGrupos).catch(err=>{if(!abort.signal.aborted)setError(err.message);});
    apiFetch('/periodos',{signal:abort.signal}).then(setPeriodos).catch(err=>{if(!abort.signal.aborted)setError(err.message);});
    apiFetch('/reportes/trabajos',{signal:abort.signal}).then(setTrabajos).catch(err=>{if(!abort.signal.aborted)setError(err.message);});
    return ()=>{abort.abort();controlador.current?.abort();};
  }, []);

  return (
    <main className="container">
      <h1>Reportes y Exportación</h1>
      {error && <div role="alert" className="alert-error">{error}</div>}

      <div className="panel-card inline-form">
        {educador && <label>Grupo asignado <select value={grupoId} onChange={e=>setGrupoId(e.target.value)}>
          <option value="">Seleccione un grupo</option>{grupos.map(g=><option key={g.id} value={g.id}>{g.codigo}</option>)}
        </select></label>}
        {usuario?.rol==='administrativo' && <label>Tipo de reporte <select value={tipo} onChange={e=>setTipo(e.target.value)}>
          <option value="">Detallado</option><option value="agregado">Agregado</option>
        </select></label>}
        <select aria-label="Periodo" value={filtros.periodoId} onChange={e => setFiltros({ ...filtros, periodoId:e.target.value })}>
          <option value="">Todos los periodos</option>
          {periodos.map(p => <option key={p.id} value={p.id}>{p.nombre}</option>)}
        </select>
        <select value={filtros.genero} onChange={(e) => setFiltros({ ...filtros, genero: e.target.value })}>
          <option value="">Todos los géneros</option>
          <option value="Femenino">Femenino</option>
          <option value="Masculino">Masculino</option>
          <option value="No binario">No binario</option>
          <option value="Prefiere no decir">Prefiere no decir</option>
        </select>
        <input placeholder="Barrio / Zona" value={filtros.barrioZona} onChange={(e) => setFiltros({ ...filtros, barrioZona: e.target.value })} />
        <button type="button" onClick={consultar}>Filtrar</button>
        <button type="button" disabled={generando||(educador&&!grupoId)} onClick={() => exportar('csv')}>CSV</button>
        <button type="button" disabled={generando||(educador&&!grupoId)} onClick={() => exportar('xlsx')}>XLSX</button>
        <button type="button" disabled={generando||(educador&&!grupoId)} onClick={() => exportar('pdf')}>PDF</button>
      </div>

      {generando && <p role="status">Generando reporte…</p>}
      <p>
        Total matrículas: <strong>{resultado.resumen.totalRegistros}</strong> |
        Participantes únicos: <strong>{resultado.resumen.participantesUnicos}</strong>
      </p>

      {resultado.tipo==='agregado' ? (
        <table>
          <thead><tr><th>Panel</th><th>Indicadores</th></tr></thead>
          <tbody>{resultado.filas.map((f,index) => <tr key={index}><td>{f.panel}</td><td>{f.indicadores}</td></tr>)}</tbody>
        </table>
      ) : (
      <table>
        <thead>
          <tr>
            <th>Periodo</th>
            <th>Programa</th>
            <th>Grupo</th>
            <th>Estudiante</th>
            <th>Barrio/Zona</th>
            <th>Estado</th>
            <th>Desempeño</th>
          </tr>
        </thead>
        <tbody>
          {resultado.filas.map((f) => (
            <tr key={f.matricula_id}>
              <td>{f.periodo}</td>
              <td>{f.programa}</td>
              <td>{f.grupo}</td>
              <td>{f.estudiante}</td>
              <td>{f.barrio_zona}</td>
              <td>{f.estado_matricula}</td>
              <td>{f.nivel_desempeno}</td>
            </tr>
          ))}
        </tbody>
      </table>
      )}
      <section className="panel-card">
        <h2>Historial de reportes</h2>
        {!trabajos.length && <p>No hay reportes disponibles en esta página.</p>}
        <ul>{trabajos.map(job=><li key={job.id}>{job.formato.toUpperCase()} · {job.tipo} · {job.estado}
          {job.error && <span> · {job.error}</span>}
          {job.estado==='listo' && <button className="btn secondary" onClick={()=>descargarArchivo('/reportes/trabajos/'+job.id+'/archivo','reporte-gea.'+job.formato).catch(e=>setError(e.message))}>Descargar</button>}
        </li>)}</ul>
      </section>
    </main>
  );
}