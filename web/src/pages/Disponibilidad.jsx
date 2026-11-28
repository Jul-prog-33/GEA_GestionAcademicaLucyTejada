import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api/client.js';
import { useAuth } from '../auth/AuthContext.jsx';
import { useCarga } from '../hooks.js';
import { hoy, verFechaHora } from '../util.js';
import { Aviso, Campo, Cargando, Tabla } from '../components/ui.jsx';

export default function Disponibilidad() {
  const { id } = useParams();
  const { usuario } = useAuth();
  const [fecha, setFecha] = useState(hoy());
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');
  const [consulta, setConsulta] = useState(null);
  const [error, setError] = useState(null);
  const dia = useCarga(() => api(`/escenarios/${id}/disponibilidad?fecha=${fecha}`), [id, fecha]);

  async function verificar(e) {
    e.preventDefault();
    setError(null);
    setConsulta(null);
    try {
      const r = await api(`/escenarios/${id}/disponibilidad?fecha=${fecha}&inicio=${fecha}T${desde}&fin=${fecha}T${hasta}`);
      setConsulta(r.disponible);
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <>
      <p><Link to="/escenarios">← Escenarios</Link></p>
      <Cargando cargando={dia.cargando && !dia.datos} error={dia.error}>
        {dia.datos && (
          <>
            <h1>Disponibilidad · {dia.datos.escenario.nombre}</h1>
            <p className="ayuda">Capacidad {dia.datos.escenario.capacidad} personas. Solo se muestran las reservas aprobadas.</p>
            <div className="barra">
              <Campo id="d-fecha" etiqueta="Fecha"><input id="d-fecha" type="date" value={fecha} onChange={(e) => { setFecha(e.target.value); setConsulta(null); }} /></Campo>
            </div>
            <Tabla
              titulo={`Horarios ocupados el ${fecha}`}
              vacio="Sin reservas aprobadas: el escenario está libre todo el día."
              filas={dia.datos.ocupadas.map((o, i) => ({ id: i, ...o }))}
              columnas={[
                { titulo: 'Desde', render: (o) => verFechaHora(o.inicio) },
                { titulo: 'Hasta', render: (o) => verFechaHora(o.fin) },
              ]}
            />
            <h2>¿Está libre este horario?</h2>
            <form className="barra" onSubmit={verificar} aria-label="Consultar un horario">
              <Campo id="d-desde" etiqueta="Hora de inicio"><input id="d-desde" type="time" required value={desde} onChange={(e) => setDesde(e.target.value)} /></Campo>
              <Campo id="d-hasta" etiqueta="Hora de fin"><input id="d-hasta" type="time" required value={hasta} onChange={(e) => setHasta(e.target.value)} /></Campo>
              <button className="boton" type="submit">Consultar</button>
            </form>
            {error && <Aviso tipo="error">{error}</Aviso>}
            {consulta === true && (
              <Aviso tipo="exito">
                Ese horario está disponible.{' '}
                {usuario.rol === 'solicitante_escenario' && (
                  <Link to={`/solicitar?escenarioId=${id}&inicio=${fecha}T${desde}&fin=${fecha}T${hasta}`}>Solicitarlo</Link>
                )}
              </Aviso>
            )}
            {consulta === false && <Aviso tipo="error">Ese horario se cruza con una reserva aprobada.</Aviso>}
          </>
        )}
      </Cargando>
    </>
  );
}
