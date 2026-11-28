import { Campo } from './ui.jsx';

export const FILTROS_VACIOS = { q: '', genero: '', barrio: '', ciudad: '', programaId: '', grupoId: '' };

/** Formulario de filtros básicos de estudiantes (CAR-09), compartido por Estudiantes y Reportes. */
export default function FiltrosEstudiantes({ valor, onCambiar, onAplicar, onLimpiar, programas = [], grupos = [] }) {
  const cambiar = (campo) => (e) => onCambiar({ ...valor, [campo]: e.target.value });
  return (
    <form className="barra" onSubmit={(e) => { e.preventDefault(); onAplicar(); }} aria-label="Filtros de estudiantes">
      <Campo id="f-q" etiqueta="Nombre o documento"><input id="f-q" value={valor.q} onChange={cambiar('q')} /></Campo>
      <Campo id="f-programa" etiqueta="Programa">
        <select id="f-programa" value={valor.programaId} onChange={cambiar('programaId')}>
          <option value="">Todos</option>
          {programas.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
        </select>
      </Campo>
      <Campo id="f-grupo" etiqueta="Grupo">
        <select id="f-grupo" value={valor.grupoId} onChange={cambiar('grupoId')}>
          <option value="">Todos</option>
          {grupos.map((g) => <option key={g.id} value={g.id}>{g.nombre}</option>)}
        </select>
      </Campo>
      <Campo id="f-genero" etiqueta="Género">
        <select id="f-genero" value={valor.genero} onChange={cambiar('genero')}>
          <option value="">Todos</option>
          <option>Femenino</option>
          <option>Masculino</option>
          <option>Otro</option>
        </select>
      </Campo>
      <Campo id="f-barrio" etiqueta="Barrio"><input id="f-barrio" value={valor.barrio} onChange={cambiar('barrio')} /></Campo>
      <Campo id="f-ciudad" etiqueta="Ciudad de origen"><input id="f-ciudad" value={valor.ciudad} onChange={cambiar('ciudad')} /></Campo>
      <button className="boton" type="submit">Filtrar</button>
      <button className="boton boton-secundario" type="button" onClick={onLimpiar}>Limpiar</button>
    </form>
  );
}
