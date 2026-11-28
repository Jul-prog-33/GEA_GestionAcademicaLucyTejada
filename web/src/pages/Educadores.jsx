import { useState } from 'react';
import { api } from '../api/client.js';
import { useCarga } from '../hooks.js';
import { Aviso, Campo, Cargando, Tabla } from '../components/ui.jsx';

const VACIO = { nombre: '', correo: '', especialidad: '', telefono: '' };

export default function Educadores() {
  const lista = useCarga(() => api('/educadores'), []);
  const [form, setForm] = useState(VACIO);
  const [error, setError] = useState(null);
  const [creado, setCreado] = useState(null);

  const cambiar = (c) => (e) => setForm({ ...form, [c]: e.target.value });
  async function crear(e) {
    e.preventDefault();
    setError(null);
    setCreado(null);
    try {
      const r = await api('/educadores', { method: 'POST', body: form });
      setCreado(r);
      setForm(VACIO);
      lista.recargar();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <>
      <h1>Educadores</h1>
      {creado && (
        <div className="aviso aviso-exito" role="status">
          <p><strong>{creado.educador.nombre}</strong> fue registrado.</p>
          <p>Clave temporal: <span className="clave-temporal">{creado.claveTemporal}</span> (se muestra una sola vez; deberá cambiarla al ingresar).</p>
        </div>
      )}
      {error && <Aviso tipo="error">{error}</Aviso>}
      <form className="tarjeta" onSubmit={crear} aria-label="Nuevo educador">
        <h2>Registrar educador</h2>
        <div className="rejilla">
          <Campo id="ed-nombre" etiqueta="Nombre completo"><input id="ed-nombre" required value={form.nombre} onChange={cambiar('nombre')} /></Campo>
          <Campo id="ed-correo" etiqueta="Correo electrónico"><input id="ed-correo" type="email" required value={form.correo} onChange={cambiar('correo')} /></Campo>
          <Campo id="ed-esp" etiqueta="Especialidad"><input id="ed-esp" value={form.especialidad} onChange={cambiar('especialidad')} /></Campo>
          <Campo id="ed-tel" etiqueta="Teléfono"><input id="ed-tel" value={form.telefono} onChange={cambiar('telefono')} /></Campo>
        </div>
        <p><button className="boton" type="submit">Registrar educador</button></p>
      </form>
      <Cargando cargando={lista.cargando} error={lista.error}>
        <Tabla
          titulo="Educadores"
          filas={lista.datos?.educadores ?? []}
          columnas={[
            { titulo: 'Nombre', render: (x) => x.nombre },
            { titulo: 'Correo', render: (x) => x.correo },
            { titulo: 'Especialidad', render: (x) => x.especialidad ?? '—' },
            { titulo: 'Teléfono', render: (x) => x.telefono ?? '—' },
          ]}
        />
      </Cargando>
    </>
  );
}
