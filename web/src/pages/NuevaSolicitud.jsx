import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../api/client.js';
import { useCarga } from '../hooks.js';
import { ahora } from '../util.js';
import { Aviso, Campo } from '../components/ui.jsx';

export default function NuevaSolicitud() {
  const [params] = useSearchParams();
  const navegar = useNavigate();
  const escenarios = useCarga(() => api('/escenarios'), []);
  const [form, setForm] = useState({
    escenarioId: params.get('escenarioId') ?? '',
    inicio: params.get('inicio') ?? '',
    fin: params.get('fin') ?? '',
    motivo: '',
    referenciaSoporte: '',
  });
  const [error, setError] = useState(null);
  const [enviando, setEnviando] = useState(false);
  const cambiar = (c) => (e) => setForm({ ...form, [c]: e.target.value });

  async function enviar(e) {
    e.preventDefault();
    setError(null);
    setEnviando(true);
    try {
      await api('/solicitudes-escenario', {
        method: 'POST',
        body: { ...form, escenarioId: Number(form.escenarioId), referenciaSoporte: form.referenciaSoporte || undefined },
      });
      navegar('/mis-solicitudes');
    } catch (err) {
      setError(err.message);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <>
      <h1>Solicitar un escenario</h1>
      <p><Link to="/escenarios">← Ver escenarios y disponibilidad</Link></p>
      {error && <Aviso tipo="error">{error}</Aviso>}
      <form className="tarjeta" onSubmit={enviar} noValidate>
        <div className="rejilla">
          <Campo id="s-esc" etiqueta="Escenario">
            <select id="s-esc" required value={form.escenarioId} onChange={cambiar('escenarioId')}>
              <option value="">Selecciona…</option>
              {escenarios.datos?.escenarios.map((x) => <option key={x.id} value={x.id}>{x.nombre} (capacidad {x.capacidad})</option>)}
            </select>
          </Campo>
          <Campo id="s-ini" etiqueta="Inicio"><input id="s-ini" type="datetime-local" min={ahora()} required value={form.inicio} onChange={cambiar('inicio')} /></Campo>
          <Campo id="s-fin" etiqueta="Fin"><input id="s-fin" type="datetime-local" min={form.inicio || ahora()} required value={form.fin} onChange={cambiar('fin')} /></Campo>
        </div>
        <Campo id="s-motivo" etiqueta="Motivo o actividad a realizar"><textarea id="s-motivo" required value={form.motivo} onChange={cambiar('motivo')} /></Campo>
        <Campo id="s-ref" etiqueta="Referencia o soporte (oficio, correo, número de radicado — opcional)">
          <input id="s-ref" value={form.referenciaSoporte} onChange={cambiar('referenciaSoporte')} />
        </Campo>
        <p className="ayuda">Tu solicitud será revisada por el responsable de escenarios. El pago y el contrato se tramitan por fuera de esta plataforma.</p>
        <p><button className="boton" type="submit" disabled={enviando}>{enviando ? 'Enviando…' : 'Enviar solicitud'}</button></p>
      </form>
    </>
  );
}
