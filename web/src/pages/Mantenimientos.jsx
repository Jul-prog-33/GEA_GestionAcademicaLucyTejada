import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api/client.js';
import { useCarga } from '../hooks.js';
import { consulta } from '../util.js';
import { Campo, Cargando, Etiqueta, Tabla } from '../components/ui.jsx';
import { EstadoSolicitud } from '../components/EstadoSolicitud.jsx';

const ESTADOS = ['Pendiente', 'En revisión', 'Asignada/Remitida', 'En proceso', 'Finalizada'];

export default function Mantenimientos() {
  const [filtros, setFiltros] = useState({ estado: '', tipo: '' });
  const lista = useCarga(() => api(`/mantenimientos${consulta(filtros)}`), [JSON.stringify(filtros)]);
  const cambiar = (c) => (e) => setFiltros({ ...filtros, [c]: e.target.value });

  return (
    <>
      <h1>Solicitudes de mantenimiento</h1>
      <p><Link className="boton" to="/mantenimientos/nuevo">Nueva solicitud</Link></p>
      <div className="barra">
        <Campo id="m-estado" etiqueta="Estado">
          <select id="m-estado" value={filtros.estado} onChange={cambiar('estado')}>
            <option value="">Todos</option>
            {ESTADOS.map((x) => <option key={x}>{x}</option>)}
          </select>
        </Campo>
        <Campo id="m-tipo" etiqueta="Tipo">
          <select id="m-tipo" value={filtros.tipo} onChange={cambiar('tipo')}>
            <option value="">Todos</option>
            <option value="preventivo">Preventivo</option>
            <option value="correctivo">Correctivo</option>
          </select>
        </Campo>
      </div>
      <Cargando cargando={lista.cargando} error={lista.error}>
        <Tabla
          titulo={`Solicitudes (${lista.datos?.mantenimientos.length ?? 0})`}
          vacio="No hay solicitudes de mantenimiento."
          filas={lista.datos?.mantenimientos ?? []}
          columnas={[
            { titulo: '#', render: (m) => m.id },
            { titulo: 'Escenario o bien', render: (m) => m.bienNombre ?? m.escenarioNombre },
            { titulo: 'Descripción', render: (m) => m.descripcion },
            { titulo: 'Tipo', render: (m) => (m.tipo ? <Etiqueta>{m.tipo}</Etiqueta> : <small>Sin clasificar</small>) },
            { titulo: 'Estado', render: (m) => <EstadoSolicitud estado={m.estado} /> },
            { titulo: 'Solicitante', render: (m) => m.solicitanteNombre },
            { titulo: 'Acciones', render: (m) => <Link to={`/mantenimientos/${m.id}`}>Ver detalle</Link> },
          ]}
        />
      </Cargando>
    </>
  );
}
