import { useEffect, useState } from 'react';
import { apiFetch, descargarArchivo } from '../api/client.js';

export default function Reportes() {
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

  useEffect(() => {
    consultar();
  }, []);

  return (
    <main className="container">
      <h1>Reportes y Exportación</h1>
      {error && <div role="alert" className="alert-error">{error}</div>}

      <div className="panel-card inline-form">
        <input placeholder="ID Periodo" value={filtros.periodoId} onChange={(e) => setFiltros({ ...filtros, periodoId: e.target.value })} />
        <select value={filtros.genero} onChange={(e) => setFiltros({ ...filtros, genero: e.target.value })}>
          <option value="">Todos los géneros</option>
          <option value="Femenino">Femenino</option>
          <option value="Masculino">Masculino</option>
          <option value="No binario">No binario</option>
          <option value="Prefiere no decir">Prefiere no decir</option>
        </select>
        <input placeholder="Barrio / Zona" value={filtros.barrioZona} onChange={(e) => setFiltros({ ...filtros, barrioZona: e.target.value })} />
        <button type="button" onClick={consultar}>Filtrar</button>
        <button type="button" onClick={() => descargarArchivo(`/reportes/exportar/csv?${queryString}`, 'reporte-gea.csv')}>CSV</button>
        <button type="button" onClick={() => descargarArchivo(`/reportes/exportar/xlsx?${queryString}`, 'reporte-gea.xlsx')}>XLSX</button>
        <button type="button" onClick={() => descargarArchivo(`/reportes/exportar/pdf?${queryString}`, 'reporte-gea.pdf')}>PDF</button>
      </div>

      <p>
        Total matrículas: <strong>{resultado.resumen.totalRegistros}</strong> |
        Participantes únicos: <strong>{resultado.resumen.participantesUnicos}</strong>
      </p>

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
    </main>
  );
}