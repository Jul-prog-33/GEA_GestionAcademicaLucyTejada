import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api/client.js';
import { useCarga } from '../hooks.js';
import { Campo, Cargando } from '../components/ui.jsx';
import { EstadoSolicitud } from '../components/EstadoSolicitud.jsx';

export default function Historial() {
  const [objeto, setObjeto] = useState('escenarios');
  const [id, setId] = useState('');
  const escenarios = useCarga(() => api('/escenarios'), []);
  const bienes = useCarga(() => api('/bienes'), []);
  const historial = useCarga(() => (id ? api(`/${objeto}/${id}/mantenimientos`) : Promise.resolve(null)), [objeto, id]);
  const opciones = objeto === 'escenarios' ? escenarios.datos?.escenarios : bienes.datos?.bienes;

  return (
    <>
      <h1>Historial de mantenimiento</h1>
      <div className="barra">
        <Campo id="h-obj" etiqueta="Consultar por">
          <select id="h-obj" value={objeto} onChange={(e) => { setObjeto(e.target.value); setId(''); }}>
            <option value="escenarios">Escenario</option>
            <option value="bienes">Bien cultural</option>
          </select>
        </Campo>
        <Campo id="h-id" etiqueta={objeto === 'escenarios' ? 'Escenario' : 'Bien'}>
          <select id="h-id" value={id} onChange={(e) => setId(e.target.value)}>
            <option value="">Selecciona…</option>
            {opciones?.map((o) => <option key={o.id} value={o.id}>{o.nombre}</option>)}
          </select>
        </Campo>
      </div>
      {id && (
        <Cargando cargando={historial.cargando} error={historial.error}>
          {historial.datos?.mantenimientos.length === 0 && <p>No hay mantenimientos registrados para esta selección.</p>}
          {historial.datos?.mantenimientos.map((m) => (
            <section className="tarjeta" key={m.id} style={{ marginBottom: '1rem' }} aria-label={`Solicitud ${m.id}`}>
              <h2><Link to={`/mantenimientos/${m.id}`}>#{m.id} · {m.descripcion}</Link></h2>
              <p><EstadoSolicitud estado={m.estado} /> {m.tipo ?? 'sin clasificar'}</p>
              <ol>
                {m.eventos.map((e) => (
                  <li key={e.id}><strong>{e.estado}</strong> — {e.fecha}{e.descripcion ? `: ${e.descripcion}` : ''}</li>
                ))}
              </ol>
            </section>
          ))}
        </Cargando>
      )}
    </>
  );
}
