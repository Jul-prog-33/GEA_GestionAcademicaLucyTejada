import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api/client.js';
import { useAuth } from '../auth/AuthContext.jsx';
import { useCarga } from '../hooks.js';
import { confirmar } from '../util.js';
import { Aviso, Campo, Cargando, Etiqueta, Tabla } from '../components/ui.jsx';

const VACIO = { nombre: '', tipo: '', capacidad: '', descripcion: '', tarifaReferencia: '' };

export default function Escenarios() {
  const { usuario } = useAuth();
  const gestiona = ['resp_escenarios', 'admin'].includes(usuario.rol);
  const lista = useCarga(() => api('/escenarios'), []);
  const [form, setForm] = useState(VACIO);
  const [editando, setEditando] = useState(null);
  const [error, setError] = useState(null);

  const cambiar = (c) => (e) => setForm({ ...form, [c]: e.target.value });
  async function guardar(e) {
    e.preventDefault();
    setError(null);
    const cuerpo = { ...form, capacidad: Number(form.capacidad) };
    try {
      await api(editando ? `/escenarios/${editando}` : '/escenarios', { method: editando ? 'PATCH' : 'POST', body: cuerpo });
      setForm(VACIO);
      setEditando(null);
      lista.recargar();
    } catch (err) {
      setError(err.message);
    }
  }
  function editar(x) {
    setEditando(x.id);
    setForm({ nombre: x.nombre, tipo: x.tipo, capacidad: x.capacidad, descripcion: x.descripcion ?? '', tarifaReferencia: x.tarifaReferencia ?? '' });
    window.scrollTo({ top: 0 });
  }
  async function alternar(x) {
    if (x.activo && !confirmar(`¿Desactivar el escenario «${x.nombre}»? No se podrán hacer nuevas solicitudes sobre él.`)) return;
    setError(null);
    try {
      await api(`/escenarios/${x.id}`, { method: 'PATCH', body: { activo: !x.activo } });
      lista.recargar();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <>
      <h1>Escenarios culturales</h1>
      {error && <Aviso tipo="error">{error}</Aviso>}
      {gestiona && (
        <form className="tarjeta" onSubmit={guardar} aria-label={editando ? 'Editar escenario' : 'Nuevo escenario'}>
          <h2>{editando ? 'Editar escenario' : 'Registrar escenario'}</h2>
          <div className="rejilla">
            <Campo id="es-nombre" etiqueta="Nombre"><input id="es-nombre" required value={form.nombre} onChange={cambiar('nombre')} /></Campo>
            <Campo id="es-tipo" etiqueta="Tipo (auditorio, salón…)"><input id="es-tipo" required value={form.tipo} onChange={cambiar('tipo')} /></Campo>
            <Campo id="es-cap" etiqueta="Capacidad"><input id="es-cap" type="number" min="1" required value={form.capacidad} onChange={cambiar('capacidad')} /></Campo>
            <Campo id="es-tarifa" etiqueta="Tarifa de referencia (informativa)"><input id="es-tarifa" value={form.tarifaReferencia} onChange={cambiar('tarifaReferencia')} /></Campo>
          </div>
          <Campo id="es-desc" etiqueta="Descripción"><textarea id="es-desc" value={form.descripcion} onChange={cambiar('descripcion')} /></Campo>
          <p>
            <button className="boton" type="submit">{editando ? 'Guardar cambios' : 'Registrar escenario'}</button>{' '}
            {editando && <button className="boton boton-secundario" type="button" onClick={() => { setEditando(null); setForm(VACIO); }}>Cancelar</button>}
          </p>
        </form>
      )}
      <Cargando cargando={lista.cargando} error={lista.error}>
        <Tabla
          titulo="Escenarios"
          filas={lista.datos?.escenarios ?? []}
          columnas={[
            { titulo: 'Escenario', render: (x) => <><strong>{x.nombre}</strong><br /><small>{x.descripcion}</small></> },
            { titulo: 'Tipo', render: (x) => x.tipo },
            { titulo: 'Capacidad', render: (x) => x.capacidad },
            { titulo: 'Tarifa de referencia', render: (x) => x.tarifaReferencia ?? '—' },
            ...(gestiona ? [{ titulo: 'Estado', render: (x) => <Etiqueta tipo={x.activo ? 'ok' : 'mal'}>{x.activo ? 'Activo' : 'Inactivo'}</Etiqueta> }] : []),
            {
              titulo: 'Acciones',
              render: (x) => (
                <span className="acciones">
                  <Link to={`/escenarios/${x.id}/disponibilidad`}>Disponibilidad</Link>
                  {usuario.rol === 'solicitante_escenario' && x.activo && <Link to={`/solicitar?escenarioId=${x.id}`}>Solicitar</Link>}
                  {gestiona && <button className="boton boton-secundario boton-chico" onClick={() => editar(x)}>Editar</button>}
                  {gestiona && <button className="boton boton-secundario boton-chico" onClick={() => alternar(x)}>{x.activo ? 'Desactivar' : 'Activar'}</button>}
                </span>
              ),
            },
          ]}
        />
      </Cargando>
    </>
  );
}
