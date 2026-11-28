import { useState } from 'react';
import { api } from '../api/client.js';
import { useCarga } from '../hooks.js';
import { confirmar } from '../util.js';
import { Aviso, Campo, Cargando, Etiqueta, Tabla } from '../components/ui.jsx';

const VACIO = { programaId: '', nombre: '', educadorId: '', cupo: '', horario: '', salon: '', periodo: '2026-2' };

export default function Grupos() {
  const lista = useCarga(() => api('/grupos'), []);
  const programas = useCarga(() => api('/programas'), []);
  const educadores = useCarga(() => api('/educadores'), []);
  const [form, setForm] = useState(VACIO);
  const [editando, setEditando] = useState(null);
  const [error, setError] = useState(null);

  const cambiar = (c) => (e) => setForm({ ...form, [c]: e.target.value });

  async function guardar(e) {
    e.preventDefault();
    setError(null);
    const cuerpo = { ...form, programaId: Number(form.programaId), educadorId: Number(form.educadorId), cupo: Number(form.cupo) };
    try {
      if (editando) {
        const { programaId, ...edit } = cuerpo;
        await api(`/grupos/${editando}`, { method: 'PATCH', body: edit });
      } else {
        await api('/grupos', { method: 'POST', body: cuerpo });
      }
      setForm(VACIO);
      setEditando(null);
      lista.recargar();
    } catch (err) {
      setError(err.message);
    }
  }
  function editar(g) {
    setEditando(g.id);
    setForm({ programaId: g.programaId, nombre: g.nombre, educadorId: g.educadorId, cupo: g.cupo, horario: g.horario ?? '', salon: g.salon ?? '', periodo: g.periodo ?? '' });
    window.scrollTo({ top: 0 });
  }
  async function alternar(g) {
    if (g.activo && !confirmar(`¿Desactivar el grupo «${g.nombre}»? No admitirá nuevas matrículas.`)) return;
    setError(null);
    try {
      await api(`/grupos/${g.id}`, { method: 'PATCH', body: { activo: !g.activo } });
      lista.recargar();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <>
      <h1>Grupos</h1>
      {error && <Aviso tipo="error">{error}</Aviso>}
      <form className="tarjeta" onSubmit={guardar} aria-label={editando ? 'Editar grupo' : 'Nuevo grupo'}>
        <h2>{editando ? 'Editar grupo' : 'Nuevo grupo'}</h2>
        <div className="rejilla">
          <Campo id="g-programa" etiqueta="Programa">
            <select id="g-programa" required disabled={Boolean(editando)} value={form.programaId} onChange={cambiar('programaId')}>
              <option value="">Selecciona…</option>
              {programas.datos?.programas.filter((p) => p.activo).map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
            </select>
          </Campo>
          <Campo id="g-nombre" etiqueta="Nombre del grupo"><input id="g-nombre" required value={form.nombre} onChange={cambiar('nombre')} /></Campo>
          <Campo id="g-educador" etiqueta="Educador">
            <select id="g-educador" required value={form.educadorId} onChange={cambiar('educadorId')}>
              <option value="">Selecciona…</option>
              {educadores.datos?.educadores.map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}
            </select>
          </Campo>
          <Campo id="g-cupo" etiqueta="Cupo"><input id="g-cupo" type="number" min="1" required value={form.cupo} onChange={cambiar('cupo')} /></Campo>
          <Campo id="g-horario" etiqueta="Horario"><input id="g-horario" value={form.horario} onChange={cambiar('horario')} /></Campo>
          <Campo id="g-salon" etiqueta="Salón"><input id="g-salon" value={form.salon} onChange={cambiar('salon')} /></Campo>
          <Campo id="g-periodo" etiqueta="Periodo"><input id="g-periodo" value={form.periodo} onChange={cambiar('periodo')} /></Campo>
        </div>
        <p>
          <button className="boton" type="submit">{editando ? 'Guardar cambios' : 'Crear grupo'}</button>{' '}
          {editando && <button className="boton boton-secundario" type="button" onClick={() => { setEditando(null); setForm(VACIO); }}>Cancelar</button>}
        </p>
      </form>

      <Cargando cargando={lista.cargando} error={lista.error}>
        <Tabla
          titulo="Grupos"
          filas={lista.datos?.grupos ?? []}
          columnas={[
            { titulo: 'Programa', render: (g) => g.programaNombre },
            { titulo: 'Grupo', render: (g) => g.nombre },
            { titulo: 'Educador', render: (g) => g.educadorNombre },
            { titulo: 'Cupo', render: (g) => <span className="cupo">{g.cupoOcupado} / {g.cupo}</span> },
            { titulo: 'Horario y salón', render: (g) => `${g.horario ?? '—'} · ${g.salon ?? '—'}` },
            { titulo: 'Estado', render: (g) => <Etiqueta tipo={g.activo ? 'ok' : 'mal'}>{g.activo ? 'Activo' : 'Inactivo'}</Etiqueta> },
            {
              titulo: 'Acciones',
              render: (g) => (
                <span className="acciones">
                  <button className="boton boton-secundario boton-chico" onClick={() => editar(g)}>Editar</button>
                  <button className="boton boton-secundario boton-chico" onClick={() => alternar(g)}>{g.activo ? 'Desactivar' : 'Activar'}</button>
                </span>
              ),
            },
          ]}
        />
      </Cargando>
    </>
  );
}
