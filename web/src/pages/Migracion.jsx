import { useEffect, useState } from 'react';
import { apiFetch } from '../api/client.js';
import { useAuth } from '../auth/AuthContext.jsx';

export default function Migracion() {
  const { usuario } = useAuth();
  const [lotes, setLotes] = useState([]);
  const [loteId, setLoteId] = useState('');
  const [periodoOrigen, setPeriodoOrigen] = useState('2026-1');
  const [procedencia, setProcedencia] = useState('Secretaría de Cultura');
  const [archivo, setArchivo] = useState(null);
  const [mensaje, setMensaje] = useState('');
  const [error, setError] = useState('');

  async function cargarLotes() {
    setLotes(await apiFetch('/migracion/lotes'));
  }

  useEffect(() => {
    cargarLotes().catch((err) => setError(err.message));
  }, []);

  async function subirStaging(e) {
    e.preventDefault();
    setError('');
    setMensaje('');
    const form = new FormData();
    form.append('loteId', loteId);
    form.append('periodoOrigen', periodoOrigen);
    form.append('procedencia', procedencia);
    if (archivo) form.append('archivo', archivo);

    try {
      const res = await apiFetch('/migracion/staging', { method: 'POST', body: form, isFormData: true });
      setMensaje(`Lote ${res.loteId} cargado en staging: ${res.validos} válidos, ${res.conErrores} con errores.`);
      cargarLotes();
    } catch (err) {
      setError(err.message);
    }
  }

  async function conciliar(id) {
    setError('');
    try {
      const res = await apiFetch(`/migracion/conciliar/${id}`, { method: 'POST' });
      setMensaje(`Lote ${res.loteId} conciliado: ${res.incorporados} registros incorporados (sin migrar contraseñas).`);
      cargarLotes();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <main className="container">
      <h1>Migración de Información Histórica (Staging + Conciliación)</h1>
      {mensaje && <div role="status" className="alert-success">{mensaje}</div>}
      {error && <div role="alert" className="alert-error">{error}</div>}

      <form onSubmit={subirStaging} className="panel-card">
        <label htmlFor="lote-id">ID de Lote</label>
        <input id="lote-id" required value={loteId} onChange={(e) => setLoteId(e.target.value)} placeholder="Ej. LOTE-2026-01" />

        <label htmlFor="per-origen">Periodo de origen</label>
        <input id="per-origen" required value={periodoOrigen} onChange={(e) => setPeriodoOrigen(e.target.value)} />

        <label htmlFor="procedencia">Procedencia</label>
        <input id="procedencia" required value={procedencia} onChange={(e) => setProcedencia(e.target.value)} />

        <label htmlFor="archivo-csv">Archivo CSV o XLSX</label>
        <input id="archivo-csv" type="file" accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" required onChange={(e) => setArchivo(e.target.files?.[0] || null)} />

        <button type="submit">Cargar a Staging</button>
      </form>

      <table>
        <thead>
          <tr>
            <th>Lote</th>
            <th>Periodo</th>
            <th>Procedencia</th>
            <th>Válidos</th>
            <th>Errores</th>
            <th>Conciliados</th>
            <th>Acción</th>
          </tr>
        </thead>
        <tbody>
          {lotes.map((l) => (
            <tr key={l.lote_id}>
              <td>{l.lote_id}</td>
              <td>{l.periodo_origen}</td>
              <td>{l.procedencia}</td>
              <td>{l.validos}</td>
              <td>{l.errores}</td>
              <td>{l.conciliados}</td>
              <td>
                {usuario?.rol === 'ti' && l.validos > 0 && (
                  <button type="button" onClick={() => conciliar(l.lote_id)}>Conciliar a Producción</button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </main>
  );
}