import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api/client.js';
import { useCarga } from '../hooks.js';
import { Aviso, Campo, Cargando } from '../components/ui.jsx';

const NUEVO = { nombre: '', correo: '', documento: '', fechaNacimiento: '', genero: 'Femenino', telefono: '', direccion: '', barrio: '', ciudadOrigen: 'Pereira' };

export default function EstudianteForm() {
  const { id } = useParams();
  const edicion = Boolean(id);
  const [datos, setDatos] = useState(NUEVO);
  const [grupoId, setGrupoId] = useState('');
  const [error, setError] = useState(null);
  const [resultado, setResultado] = useState(null);
  const [guardado, setGuardado] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const grupos = useCarga(() => api('/grupos'), []);
  const actual = useCarga(() => (edicion ? api(`/estudiantes/${id}`) : Promise.resolve(null)), [id]);

  useEffect(() => {
    if (actual.datos?.estudiante) setDatos({ ...NUEVO, ...Object.fromEntries(Object.entries(actual.datos.estudiante).map(([k, v]) => [k, v ?? ''])) });
  }, [actual.datos]);

  const cambiar = (campo) => (e) => setDatos({ ...datos, [campo]: e.target.value });

  async function enviar(e) {
    e.preventDefault();
    setError(null);
    setGuardado(false);
    setEnviando(true);
    try {
      if (edicion) {
        const { correo, id: _id, activo, ...editable } = datos;
        await api(`/estudiantes/${id}`, { method: 'PATCH', body: editable });
        setGuardado(true);
      } else {
        const r = await api('/estudiantes', { method: 'POST', body: datos });
        let matricula = null;
        let errorMatricula = null;
        if (grupoId) {
          try {
            matricula = (await api('/matriculas', { method: 'POST', body: { estudianteId: r.estudiante.id, grupoId: Number(grupoId) } })).matricula;
          } catch (err) {
            errorMatricula = err.message;
          }
        }
        setResultado({ ...r, matricula, errorMatricula });
        setDatos(NUEVO);
        setGrupoId('');
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <>
      <h1>{edicion ? 'Editar estudiante' : 'Registrar y matricular estudiante'}</h1>
      <p><Link to="/estudiantes">← Volver a estudiantes</Link></p>

      {resultado && (
        <div className="aviso aviso-exito" role="status">
          <p><strong>{resultado.estudiante.nombre}</strong> fue registrado.</p>
          <p>
            Clave temporal: <span className="clave-temporal">{resultado.claveTemporal}</span>. Entrégala al estudiante: se muestra una sola vez
            y deberá cambiarla en su primer ingreso (usuario: {resultado.estudiante.correo}).
          </p>
          {resultado.matricula && <p>Quedó matriculado en el grupo seleccionado.</p>}
          {resultado.errorMatricula && <p role="alert">No se pudo matricular: {resultado.errorMatricula}. Puedes matricularlo desde «Matrículas».</p>}
        </div>
      )}
      {error && <Aviso tipo="error">{error}</Aviso>}
      {guardado && <Aviso tipo="exito">Cambios guardados.</Aviso>}

      <Cargando cargando={actual.cargando && edicion} error={actual.error}>
        <form className="tarjeta" onSubmit={enviar} noValidate>
          <div className="rejilla">
            <Campo id="nombre" etiqueta="Nombre completo"><input id="nombre" required value={datos.nombre} onChange={cambiar('nombre')} /></Campo>
            <Campo id="correo" etiqueta="Correo electrónico">
              <input id="correo" type="email" required disabled={edicion} value={datos.correo} onChange={cambiar('correo')} />
            </Campo>
            <Campo id="documento" etiqueta="Documento de identidad"><input id="documento" required value={datos.documento} onChange={cambiar('documento')} /></Campo>
            <Campo id="fechaNacimiento" etiqueta="Fecha de nacimiento">
              <input id="fechaNacimiento" type="date" required value={datos.fechaNacimiento} onChange={cambiar('fechaNacimiento')} />
            </Campo>
            <Campo id="genero" etiqueta="Género">
              <select id="genero" value={datos.genero} onChange={cambiar('genero')}>
                <option>Femenino</option>
                <option>Masculino</option>
                <option>Otro</option>
              </select>
            </Campo>
            <Campo id="telefono" etiqueta="Teléfono"><input id="telefono" value={datos.telefono} onChange={cambiar('telefono')} /></Campo>
            <Campo id="direccion" etiqueta="Dirección"><input id="direccion" value={datos.direccion} onChange={cambiar('direccion')} /></Campo>
            <Campo id="barrio" etiqueta="Barrio"><input id="barrio" value={datos.barrio} onChange={cambiar('barrio')} /></Campo>
            <Campo id="ciudadOrigen" etiqueta="Ciudad de origen"><input id="ciudadOrigen" value={datos.ciudadOrigen} onChange={cambiar('ciudadOrigen')} /></Campo>
            {!edicion && (
              <Campo id="grupo" etiqueta="Matricular en el grupo (opcional)">
                <select id="grupo" value={grupoId} onChange={(e) => setGrupoId(e.target.value)}>
                  <option value="">— Solo registrar —</option>
                  {grupos.datos?.grupos.filter((g) => g.activo).map((g) => (
                    <option key={g.id} value={g.id}>{g.programaNombre} · {g.nombre} ({g.cupoOcupado}/{g.cupo})</option>
                  ))}
                </select>
              </Campo>
            )}
          </div>
          <p><button className="boton" type="submit" disabled={enviando}>{enviando ? 'Guardando…' : edicion ? 'Guardar cambios' : 'Registrar'}</button></p>
        </form>
      </Cargando>
    </>
  );
}
