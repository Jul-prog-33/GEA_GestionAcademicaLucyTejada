import { useEffect, useState } from 'react';
import { apiFetch, descargarArchivo } from '../api/client.js';

export default function Reportes() {
  const [periodos,setPeriodos] = useState([]);
  const [filtros, setFiltros] = useState({ periodoId: '', genero: '', barrioZona: '' });
  const [resultado, setResultado] = useState({ resumen: { totalRegistros: 0, participantesUnicos: 0 }, filas: [] });
  const [error, setError] = useState('');

  const queryString = new URLSearchParams(
    Object.entries(filtros).filter(([, v]) => v)
  ).toString();

  async function consultar() {
    setError('');
    try {
      const data = await apiFetch(`/reportes${queryString ? `?${queryString}` : ''}`);
      setResultado(data);
    } catch (err) {
      setError(err.message);
    }
  }

  const [generando, setGenerando] = useState(false);

  async function exportar(formato) {
    setError('');
    setGenerando(true);
    try {
      const trabajo = await apiFetch('/reportes/trabajos', {
        method: 'POST', body: { formato, filtros: Object.fromEntries(new URLSearchParams(queryString)) }
      });
      for (let intento = 0; intento < 40; intento++) {
        await new Promise(resolve => setTimeout(resolve, 1500));
        const actual = await apiFetch('/reportes/trabajos/' + trabajo.id);
        if (actual.estado === 'fallido') throw new Error(actual.error);
        if (actual.estado === 'listo') {
          await descargarArchivo('/reportes/trabajos/' + trabajo.id + '/archivo', 'reporte-gea.' + formato);
          return;
        }
      }
      throw new Error('El reporte continúa en la cola. Identificador: ' + trabajo.id);
    } catch (err) {
      setError(err.message);
    } finally {
      setGenerando(false);
    }
  }

  useEffect(() => {
    consultar();
    apiFetch("/periodos").then(setPeriodos).catch(err => setError(err.message));
  }, []);

  return (
    <main className="container">
      <h1>Reportes y Exportación</h1>
      {error && <div role="alert" className="alert-error">{error}</div>}

      <div className="panel-card inline-form">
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
        <button type="button" disabled={generando} onClick={() => exportar('csv')}>CSV</button>
        <button type="button" disabled={generando} onClick={() => exportar('xlsx')}>XLSX</button>
        <button type="button" disabled={generando} onClick={() => exportar('pdf')}>PDF</button>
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
    </main>
  );
}