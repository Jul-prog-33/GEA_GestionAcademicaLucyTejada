import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api/client.js';
import { useAuth } from '../auth/AuthContext.jsx';
import { useCarga } from '../hooks.js';
import { Aviso, Campo } from '../components/ui.jsx';

export default function NuevoMantenimiento() {
  const { usuario } = useAuth();
  const navegar = useNavigate();
  const escenarios = useCarga(() => api('/escenarios'), []);
  const bienes = useCarga(() => api('/bienes'), []);
  const [objeto, setObjeto] = useState('escenario');
  const [id, setId] = useState('');
  const [descripcion, setDescripcion] = useState('');
  const [tipo, setTipo] = useState('');
  const [error, setError] = useState(null);
  const [enviando, setEnviando] = useState(false);

  async function enviar(e) {
    e.preventDefault();
    setError(null);
    setEnviando(true);
    try {
      const cuerpo = { descripcion, tipo: tipo || undefined, [objeto === 'escenario' ? 'escenarioId' : 'bienId']: Number(id) };
      const r = await api('/mantenimientos', { method: 'POST', body: cuerpo });
      navegar(`/mantenimientos/${r.mantenimiento.id}`);
    } catch (err) {
      setError(err.message);
    } finally {
      setEnviando(false);
    }
  }

  const opciones = objeto === 'escenario' ? escenarios.datos?.escenarios : bienes.datos?.bienes;
  return (
    <>
      <h1>Nueva solicitud de mantenimiento</h1>
      <p><Link to="/mantenimientos">← Volver a solicitudes</Link></p>
      {error && <Aviso tipo="error">{error}</Aviso>}
      <form className="tarjeta" onSubmit={enviar} noValidate>
        <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
          <legend><strong>¿Qué requiere mantenimiento?</strong></legend>
          <label><input type="radio" name="objeto" checked={objeto === 'escenario'} onChange={() => { setObjeto('escenario'); setId(''); }} style={{ width: 'auto' }} /> Un escenario</label>{' '}
          <label><input type="radio" name="objeto" checked={objeto === 'bien'} onChange={() => { setObjeto('bien'); setId(''); }} style={{ width: 'auto' }} /> Un bien cultural</label>
        </fieldset>
        <Campo id="n-obj" etiqueta={objeto === 'escenario' ? 'Escenario' : 'Bien cultural'}>
          <select id="n-obj" required value={id} onChange={(e) => setId(e.target.value)}>
            <option value="">Selecciona…</option>
            {opciones?.map((o) => <option key={o.id} value={o.id}>{o.nombre}{o.escenarioNombre ? ` — ${o.escenarioNombre}` : ''}</option>)}
          </select>
        </Campo>
        <Campo id="n-desc" etiqueta="Descripción de la necesidad">
          <textarea id="n-desc" required value={descripcion} onChange={(e) => setDescripcion(e.target.value)} />
        </Campo>
        {usuario.rol === 'resp_mantenimiento' && (
          <Campo id="n-tipo" etiqueta="Tipo (opcional)">
            <select id="n-tipo" value={tipo} onChange={(e) => setTipo(e.target.value)}>
              <option value="">Sin clasificar</option>
              <option value="preventivo">Preventivo</option>
              <option value="correctivo">Correctivo</option>
            </select>
          </Campo>
        )}
        <p><button className="boton" type="submit" disabled={enviando}>{enviando ? 'Enviando…' : 'Registrar solicitud'}</button></p>
      </form>
    </>
  );
}
