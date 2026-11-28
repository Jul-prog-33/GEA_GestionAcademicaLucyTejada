import { useState } from 'react';
import { api } from '../api/client.js';
import { useCarga } from '../hooks.js';
import { ETIQUETA_ROL } from '../menu.js';
import { confirmar } from '../util.js';
import { Aviso, Campo, Cargando, Etiqueta, Tabla } from '../components/ui.jsx';

const VACIO = { nombre: '', correo: '', rol: 'administrativo' };

export default function Usuarios() {
  const lista = useCarga(() => api('/usuarios'), []);
  const [form, setForm] = useState(VACIO);
  const [error, setError] = useState(null);
  const [creado, setCreado] = useState(null);

  const cambiar = (c) => (e) => setForm({ ...form, [c]: e.target.value });
  async function crear(e) {
    e.preventDefault();
    setError(null);
    setCreado(null);
    try {
      setCreado(await api('/usuarios', { method: 'POST', body: form }));
      setForm(VACIO);
      lista.recargar();
    } catch (err) {
      setError(err.message);
    }
  }
  async function alternar(u) {
    if (u.activo && !confirmar(`¿Desactivar la cuenta de ${u.nombre}? No podrá iniciar sesión.`)) return;
    setError(null);
    try {
      await api(`/usuarios/${u.id}`, { method: 'PATCH', body: { activo: !u.activo } });
      lista.recargar();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <>
      <h1>Usuarios y roles</h1>
      <p className="ayuda">Los estudiantes y educadores se registran desde sus propias secciones; aquí se administran todas las cuentas.</p>
      {creado && (
        <div className="aviso aviso-exito" role="status">
          <p><strong>{creado.usuario.nombre}</strong> fue creado.</p>
          <p>Clave temporal: <span className="clave-temporal">{creado.claveTemporal}</span> (se muestra una sola vez).</p>
        </div>
      )}
      {error && <Aviso tipo="error">{error}</Aviso>}
      <form className="tarjeta" onSubmit={crear} aria-label="Nuevo usuario">
        <h2>Crear usuario</h2>
        <div className="rejilla">
          <Campo id="u-nombre" etiqueta="Nombre completo"><input id="u-nombre" required value={form.nombre} onChange={cambiar('nombre')} /></Campo>
          <Campo id="u-correo" etiqueta="Correo electrónico"><input id="u-correo" type="email" required value={form.correo} onChange={cambiar('correo')} /></Campo>
          <Campo id="u-rol" etiqueta="Rol">
            <select id="u-rol" value={form.rol} onChange={cambiar('rol')}>
              {Object.entries(ETIQUETA_ROL).filter(([v]) => !['estudiante', 'educador'].includes(v)).map(([v, t]) => <option key={v} value={v}>{t}</option>)}
            </select>
          </Campo>
        </div>
        <p><button className="boton" type="submit">Crear usuario</button></p>
      </form>
      <Cargando cargando={lista.cargando} error={lista.error}>
        <Tabla
          titulo="Usuarios"
          filas={lista.datos?.usuarios ?? []}
          columnas={[
            { titulo: 'Nombre', render: (u) => u.nombre },
            { titulo: 'Correo', render: (u) => u.correo },
            { titulo: 'Rol', render: (u) => ETIQUETA_ROL[u.rol] },
            { titulo: 'Estado', render: (u) => <Etiqueta tipo={u.activo ? 'ok' : 'mal'}>{u.activo ? 'Activo' : 'Inactivo'}</Etiqueta> },
            { titulo: 'Acciones', render: (u) => <button className="boton boton-secundario boton-chico" onClick={() => alternar(u)}>{u.activo ? 'Desactivar' : 'Activar'}</button> },
          ]}
        />
      </Cargando>
    </>
  );
}
