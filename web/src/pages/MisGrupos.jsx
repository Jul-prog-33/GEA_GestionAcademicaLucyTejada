import { Link } from 'react-router-dom';
import { api } from '../api/client.js';
import { useCarga } from '../hooks.js';
import { Cargando } from '../components/ui.jsx';

export default function MisGrupos() {
  const { datos, cargando, error } = useCarga(() => api('/mi/grupos'), []);
  return (
    <>
      <h1>Mis grupos</h1>
      <Cargando cargando={cargando} error={error}>
        {datos?.grupos.length === 0 && <p>No tienes grupos asignados.</p>}
        <ul className="accesos">
          {datos?.grupos.map((g) => (
            <li key={g.id}>
              <Link className="tarjeta acceso" to={`/mis-grupos/${g.id}`}>
                {g.programaNombre} · {g.nombre}
                <small style={{ display: 'block', fontWeight: 400 }}>{g.horario ?? ''} · {g.salon ?? ''}</small>
                <small style={{ display: 'block', fontWeight: 400 }}>{g.cupoOcupado} estudiantes matriculados</small>
              </Link>
            </li>
          ))}
        </ul>
      </Cargando>
    </>
  );
}
