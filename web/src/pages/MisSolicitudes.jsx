import { Link } from 'react-router-dom';
import { api } from '../api/client.js';
import { useCarga } from '../hooks.js';
import { verFechaHora } from '../util.js';
import { Cargando, Tabla } from '../components/ui.jsx';
import { EstadoSolicitud } from '../components/EstadoSolicitud.jsx';

export default function MisSolicitudes() {
  const { datos, cargando, error } = useCarga(() => api('/solicitudes-escenario'), []);
  return (
    <>
      <h1>Mis solicitudes de escenario</h1>
      <p><Link className="boton" to="/solicitar">Nueva solicitud</Link></p>
      <Cargando cargando={cargando} error={error}>
        <Tabla
          titulo="Solicitudes"
          vacio="Aún no has hecho solicitudes."
          filas={datos?.solicitudes ?? []}
          columnas={[
            { titulo: 'Escenario', render: (s) => s.escenarioNombre },
            { titulo: 'Horario', render: (s) => `${verFechaHora(s.inicio)} → ${verFechaHora(s.fin)}` },
            { titulo: 'Motivo', render: (s) => s.motivo },
            { titulo: 'Estado', render: (s) => <EstadoSolicitud estado={s.estado} /> },
            { titulo: 'Observación del responsable', render: (s) => s.observacionRevision ?? '—' },
          ]}
        />
      </Cargando>
    </>
  );
}
