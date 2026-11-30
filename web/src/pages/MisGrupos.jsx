import { Link } from 'react-router-dom';
import { apiFetch } from '../api/client.js';
import { useCarga } from '../hooks.js';
import { Cargando } from '../components/ui.jsx';

export default function MisGrupos() {
  const { datos, cargando, error } = useCarga(() => apiFetch('/grupos'), []);
  return (
    <section>
      <h1>Grupos académicos</h1>
      <Cargando cargando={cargando} error={error}>
        {datos?.length ? <ul>{datos.map(g => (
          <li key={g.id}><Link to={'/grupos/' + g.id}>{g.codigo} · {g.programa_nombre}</Link> · {g.horario_texto}</li>
        ))}</ul> : <p>No hay grupos disponibles.</p>}
      </Cargando>
    </section>
  );
}
