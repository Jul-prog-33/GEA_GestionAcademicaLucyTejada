import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, descargar } from '../api/client.js';
import { useAuth } from '../auth/AuthContext.jsx';
import { useCarga } from '../hooks.js';
import { confirmar } from '../util.js';
import { Aviso, Campo, Cargando, Etiqueta } from '../components/ui.jsx';
import { EstadoSolicitud } from '../components/EstadoSolicitud.jsx';

function Evidencia({ valor }) {
  if (!valor) return null;
  if (!valor.startsWith('/api/')) return <p><strong>Evidencia:</strong> {valor}</p>;
  const nombre = valor.split('/').pop();
  return (
    <p>
      <strong>Evidencia:</strong>{' '}
      <button className="boton boton-secundario boton-chico" onClick={() => descargar(valor.replace(/^\/api/, ''), nombre).catch(() => {})}>
        Abrir archivo adjunto
      </button>
    </p>
  );
}

export default function MantenimientoDetalle() {
  const { id } = useParams();
  const { usuario } = useAuth();
  const { datos, cargando, error: errorCarga, recargar } = useCarga(() => api(`/mantenimientos/${id}`), [id]);
  const [error, setError] = useState(null);
  const [tipo, setTipo] = useState('');
  const [remitidoA, setRemitidoA] = useState('');
  const [trabajo, setTrabajo] = useState('');
  const [referencia, setReferencia] = useState('');
  const [archivo, setArchivo] = useState(null);

  const m = datos?.mantenimiento;
  const gestiona = ['resp_mantenimiento', 'admin'].includes(usuario.rol);

  async function llamar(ruta, cuerpo, mensaje) {
    if (mensaje && !confirmar(mensaje)) return;
    setError(null);
    try {
      await api(`/mantenimientos/${id}/${ruta}`, { method: 'POST', body: cuerpo });
      recargar();
    } catch (err) {
      setError(err.message);
    }
  }
  async function finalizar(e) {
    e.preventDefault();
    setError(null);
    const fd = new FormData();
    fd.append('estado', 'Finalizada');
    fd.append('descripcion', trabajo);
    if (archivo) fd.append('evidencia', archivo);
    else if (referencia) fd.append('evidencia', referencia);
    try {
      await api(`/mantenimientos/${id}/estado`, { method: 'POST', formData: fd });
      setTrabajo('');
      setReferencia('');
      setArchivo(null);
      recargar();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <>
      <p><Link to="/mantenimientos">← Solicitudes de mantenimiento</Link></p>
      <Cargando cargando={cargando && !m} error={errorCarga}>
        {m && (
          <>
            <h1>Solicitud #{m.id} · {m.bienNombre ?? m.escenarioNombre}</h1>
            <p>
              <EstadoSolicitud estado={m.estado} />{' '}
              {m.tipo ? <Etiqueta>{m.tipo}</Etiqueta> : <small>Sin clasificar</small>}
            </p>
            <dl className="rejilla tarjeta">
              <div><dt>Descripción</dt><dd>{m.descripcion}</dd></div>
              <div><dt>Solicitante</dt><dd>{m.solicitanteNombre}</dd></div>
              <div><dt>Responsable</dt><dd>{m.responsableNombre ?? '—'}</dd></div>
              <div><dt>Remitida a</dt><dd>{m.remitidoA ?? '—'}</dd></div>
            </dl>
            {error && <Aviso tipo="error">{error}</Aviso>}

            {gestiona && m.estado !== 'Finalizada' && (
              <section className="tarjeta" aria-label="Acciones del responsable" style={{ margin: '1rem 0' }}>
                <h2>Acciones</h2>
                {m.estado === 'Pendiente' && <button className="boton" onClick={() => llamar('estado', { estado: 'En revisión' }, `¿Pasar a revisión la solicitud #${m.id}?`)}>Pasar a revisión</button>}
                {m.estado === 'En revisión' && (
                  <>
                    <div className="barra">
                      <Campo id="d-tipo" etiqueta="Clasificación">
                        <select id="d-tipo" value={tipo || m.tipo || ''} onChange={(e) => setTipo(e.target.value)}>
                          <option value="">Selecciona…</option>
                          <option value="preventivo">Preventivo</option>
                          <option value="correctivo">Correctivo</option>
                        </select>
                      </Campo>
                      <button className="boton boton-secundario" disabled={!(tipo || m.tipo)} onClick={() => llamar('clasificar', { tipo: tipo || m.tipo })}>Guardar clasificación</button>
                    </div>
                    {m.tipo ? (
                      <div className="barra">
                        {usuario.rol === 'resp_mantenimiento' && <button className="boton" onClick={() => llamar('asignar', { responsableId: usuario.id }, `¿Asignarte la solicitud #${m.id}?`)}>Asignarme esta solicitud</button>}
                        <Campo id="d-remitir" etiqueta="O remitir a otra dependencia">
                          <input id="d-remitir" value={remitidoA} onChange={(e) => setRemitidoA(e.target.value)} placeholder="Ej.: Secretaría de Infraestructura" />
                        </Campo>
                        <button className="boton boton-secundario" disabled={!remitidoA.trim()} onClick={() => llamar('remitir', { remitidoA }, `¿Registrar la remisión a «${remitidoA}»? Solo queda anotada aquí; la plataforma no avisa a esa dependencia.`)}>Registrar remisión</button>
                      </div>
                    ) : <p className="ayuda">Clasifica la solicitud para poder asignarla o remitirla.</p>}
                    <p className="ayuda">La remisión solo se registra aquí; la plataforma no se comunica con la otra dependencia.</p>
                  </>
                )}
                {m.estado === 'Asignada/Remitida' && <button className="boton" onClick={() => llamar('estado', { estado: 'En proceso' }, `¿Iniciar el trabajo de la solicitud #${m.id}?`)}>Iniciar trabajo</button>}
                {m.estado === 'En proceso' && (
                  <form onSubmit={finalizar} aria-label="Finalizar mantenimiento">
                    <Campo id="d-trabajo" etiqueta="Descripción del trabajo realizado (obligatoria)">
                      <textarea id="d-trabajo" required value={trabajo} onChange={(e) => setTrabajo(e.target.value)} />
                    </Campo>
                    <div className="rejilla">
                      <Campo id="d-archivo" etiqueta="Evidencia: foto o PDF (máx. 5 MB)">
                        <input id="d-archivo" type="file" accept="image/png,image/jpeg,application/pdf" onChange={(e) => setArchivo(e.target.files[0] ?? null)} />
                      </Campo>
                      <Campo id="d-ref" etiqueta="o referencia de la evidencia">
                        <input id="d-ref" value={referencia} onChange={(e) => setReferencia(e.target.value)} placeholder="Ej.: fotos en la carpeta compartida" />
                      </Campo>
                    </div>
                    <p><button className="boton" type="submit">Finalizar solicitud</button></p>
                  </form>
                )}
              </section>
            )}

            <h2>Historial</h2>
            <ol className="tarjeta" aria-label="Historial de la solicitud">
              {m.eventos.map((e) => (
                <li key={e.id} style={{ marginBottom: '.75rem' }}>
                  <EstadoSolicitud estado={e.estado} /> <small>{e.fecha} · {e.usuarioNombre ?? '—'}</small>
                  {e.descripcion && <p style={{ margin: '.25rem 0' }}>{e.descripcion}</p>}
                  <Evidencia valor={e.evidencia} />
                </li>
              ))}
            </ol>
          </>
        )}
      </Cargando>
    </>
  );
}
