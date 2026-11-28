import { useState } from 'react';
import { api } from '../api/client.js';
import { useCarga } from '../hooks.js';
import { confirmar } from '../util.js';
import { Aviso, Campo, Cargando, Etiqueta, Tabla } from '../components/ui.jsx';

export default function Programas() {
  const lista = useCarga(() => api('/programas'), []);
  const [nombre, setNombre] = useState('');
  const [descripcion, setDescripcion] = useState('');
  const [error, setError] = useState(null);

  async function crear(e) {
    e.preventDefault();
    setError(null);
    try {
      await api('/programas', { method: 'POST', body: { nombre, descripcion } });
      setNombre('');
      setDescripcion('');
      lista.recargar();
    } catch (err) {
      setError(err.message);
    }
  }
  async function alternar(p) {
    if (p.activo && !confirmar(`¿Desactivar el programa «${p.nombre}»? Dejará de ofrecerse para nuevos grupos.`)) return;
    setError(null);
    try {
      await api(`/programas/${p.id}`, { method: 'PATCH', body: { activo: !p.activo } });
      lista.recargar();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <>
      <h1>Programas formativos</h1>
      {error && <Aviso tipo="error">{error}</Aviso>}
      <form className="tarjeta barra" onSubmit={crear} aria-label="Nuevo programa">
        <Campo id="p-nombre" etiqueta="Nombre del programa"><input id="p-nombre" required value={nombre} onChange={(e) => setNombre(e.target.value)} /></Campo>
        <Campo id="p-desc" etiqueta="Descripción"><input id="p-desc" value={descripcion} onChange={(e) => setDescripcion(e.target.value)} /></Campo>
        <button className="boton" type="submit">Crear programa</button>
      </form>
      <Cargando cargando={lista.cargando} error={lista.error}>
        <Tabla
          titulo="Programas"
          filas={lista.datos?.programas ?? []}
          columnas={[
            { titulo: 'Programa', render: (p) => p.nombre },
            { titulo: 'Descripción', render: (p) => p.descripcion ?? '—' },
            { titulo: 'Estado', render: (p) => <Etiqueta tipo={p.activo ? 'ok' : 'mal'}>{p.activo ? 'Activo' : 'Inactivo'}</Etiqueta> },
            { titulo: 'Acciones', render: (p) => <button className="boton boton-secundario boton-chico" onClick={() => alternar(p)}>{p.activo ? 'Desactivar' : 'Activar'}</button> },
          ]}
        />
      </Cargando>
    </>
  );
}
