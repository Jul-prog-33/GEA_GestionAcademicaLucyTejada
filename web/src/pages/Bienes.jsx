import { useState } from 'react';
import { api } from '../api/client.js';
import { useCarga } from '../hooks.js';
import { Aviso, Campo, Cargando, Tabla } from '../components/ui.jsx';

export default function Bienes() {
  const lista = useCarga(() => api('/bienes'), []);
  const escenarios = useCarga(() => api('/escenarios'), []);
  const [nombre, setNombre] = useState('');
  const [escenarioId, setEscenarioId] = useState('');
  const [error, setError] = useState(null);

  async function crear(e) {
    e.preventDefault();
    setError(null);
    try {
      await api('/bienes', { method: 'POST', body: { nombre, escenarioId: escenarioId ? Number(escenarioId) : undefined } });
      setNombre('');
      setEscenarioId('');
      lista.recargar();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <>
      <h1>Bienes culturales</h1>
      <p className="ayuda">Equipos y elementos de los escenarios que pueden requerir mantenimiento (ascensores, plantas eléctricas, sillería…).</p>
      {error && <Aviso tipo="error">{error}</Aviso>}
      <form className="tarjeta barra" onSubmit={crear} aria-label="Nuevo bien cultural">
        <Campo id="bn-nombre" etiqueta="Nombre del bien"><input id="bn-nombre" required value={nombre} onChange={(e) => setNombre(e.target.value)} /></Campo>
        <Campo id="bn-esc" etiqueta="Escenario donde está (opcional)">
          <select id="bn-esc" value={escenarioId} onChange={(e) => setEscenarioId(e.target.value)}>
            <option value="">Sin escenario</option>
            {escenarios.datos?.escenarios.map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}
          </select>
        </Campo>
        <button className="boton" type="submit">Registrar bien</button>
      </form>
      <Cargando cargando={lista.cargando} error={lista.error}>
        <Tabla
          titulo="Bienes"
          filas={lista.datos?.bienes ?? []}
          columnas={[
            { titulo: 'Bien', render: (b) => b.nombre },
            { titulo: 'Escenario', render: (b) => b.escenarioNombre ?? '—' },
          ]}
        />
      </Cargando>
    </>
  );
}
