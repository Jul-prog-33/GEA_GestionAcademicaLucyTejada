import { useState } from 'react';
import { api } from '../api/client.js';
import { useCarga } from '../hooks.js';
import { confirmar, consulta, verFechaHora } from '../util.js';
import { Aviso, Campo, Cargando, Tabla } from '../components/ui.jsx';
import { EstadoSolicitud } from '../components/EstadoSolicitud.jsx';

const ESTADOS = ['Pendiente', 'En revisión', 'Aprobada', 'Rechazada', 'Finalizada'];

export default function BandejaSolicitudes() {
  const [estado, setEstado] = useState('');
  const [accion, setAccion] = useState(null); // { solicitud, tipo }
  const [texto, setTexto] = useState('');
  const [error, setError] = useState(null);
  const [mensaje, setMensaje] = useState(null);
  const lista = useCarga(() => api(`/solicitudes-escenario${consulta({ estado })}`), [estado]);

  async function ejecutar(solicitud, tipo, cuerpo = {}) {
    setError(null);
    setMensaje(null);
    try {
      await api(`/solicitudes-escenario/${solicitud.id}/${tipo}`, { method: 'POST', body: cuerpo });
      setMensaje(
        { revisar: 'La solicitud pasó a revisión.', aprobar: 'Solicitud aprobada y reserva creada.', rechazar: 'Solicitud rechazada.', finalizar: 'Reserva finalizada.' }[tipo],
      );
      setAccion(null);
      setTexto('');
      lista.recargar();
    } catch (err) {
      setError(err.message); // p. ej. SOLAPAMIENTO: "El escenario ya tiene una reserva aprobada en ese horario"
    }
  }
  const abrir = (solicitud, tipo) => { setAccion({ solicitud, tipo }); setTexto(''); setError(null); setMensaje(null); };

  function confirmar(e) {
    e.preventDefault();
    const { solicitud, tipo } = accion;
    if (tipo === 'rechazar') return ejecutar(solicitud, 'rechazar', { observacion: texto });
    if (tipo === 'aprobar') return ejecutar(solicitud, 'aprobar', texto ? { observacion: texto } : {});
    return ejecutar(solicitud, 'finalizar', texto ? { encuestaSatisfaccion: texto } : {});
  }

  return (
    <>
      <h1>Solicitudes de escenarios</h1>
      <div className="barra">
        <Campo id="b-estado" etiqueta="Estado">
          <select id="b-estado" value={estado} onChange={(e) => setEstado(e.target.value)}>
            <option value="">Todos</option>
            {ESTADOS.map((x) => <option key={x}>{x}</option>)}
          </select>
        </Campo>
      </div>
      {error && <Aviso tipo="error">{error}</Aviso>}
      {mensaje && <Aviso tipo="exito">{mensaje}</Aviso>}

      {accion && (
        <form className="tarjeta" onSubmit={confirmar} aria-label="Confirmar acción sobre la solicitud">
          <h2>
            {{ aprobar: 'Aprobar', rechazar: 'Rechazar', finalizar: 'Finalizar' }[accion.tipo]} solicitud de {accion.solicitud.escenarioNombre}
          </h2>
          <p className="ayuda">{verFechaHora(accion.solicitud.inicio)} → {verFechaHora(accion.solicitud.fin)} · {accion.solicitud.solicitanteNombre}</p>
          <Campo id="b-texto" etiqueta={accion.tipo === 'rechazar' ? 'Motivo del rechazo (obligatorio)' : accion.tipo === 'finalizar' ? 'Encuesta de satisfacción del cliente (opcional)' : 'Observación (opcional)'}>
            <textarea id="b-texto" required={accion.tipo === 'rechazar'} value={texto} onChange={(e) => setTexto(e.target.value)} />
          </Campo>
          <p>
            <button className={`boton ${accion.tipo === 'rechazar' ? 'boton-peligro' : ''}`} type="submit">Confirmar</button>{' '}
            <button className="boton boton-secundario" type="button" onClick={() => setAccion(null)}>Cancelar</button>
          </p>
        </form>
      )}

      <Cargando cargando={lista.cargando} error={lista.error}>
        <Tabla
          titulo={`Solicitudes (${lista.datos?.solicitudes.length ?? 0})`}
          filas={lista.datos?.solicitudes ?? []}
          columnas={[
            { titulo: 'Escenario', render: (s) => s.escenarioNombre },
            { titulo: 'Solicitante', render: (s) => s.solicitanteNombre },
            { titulo: 'Horario', render: (s) => `${verFechaHora(s.inicio)} → ${verFechaHora(s.fin)}` },
            { titulo: 'Motivo y soporte', render: (s) => <>{s.motivo}{s.referenciaSoporte && <><br /><small>Soporte: {s.referenciaSoporte}</small></>}</> },
            { titulo: 'Estado', render: (s) => <EstadoSolicitud estado={s.estado} /> },
            {
              titulo: 'Acciones',
              render: (s) => (
                <span className="acciones">
                  {s.estado === 'Pendiente' && <button className="boton boton-secundario boton-chico" onClick={() => confirmar(`¿Pasar a revisión la solicitud de ${s.solicitanteNombre} para ${s.escenarioNombre}?`) && ejecutar(s, 'revisar')}>Revisar</button>}
                  {['Pendiente', 'En revisión'].includes(s.estado) && (
                    <>
                      <button className="boton boton-chico" onClick={() => abrir(s, 'aprobar')}>Aprobar</button>
                      <button className="boton boton-secundario boton-chico" onClick={() => abrir(s, 'rechazar')}>Rechazar</button>
                    </>
                  )}
                  {s.estado === 'Aprobada' && <button className="boton boton-secundario boton-chico" onClick={() => abrir(s, 'finalizar')}>Finalizar</button>}
                </span>
              ),
            },
          ]}
        />
      </Cargando>
    </>
  );
}
