import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api/client.js';
import { useCarga } from '../hooks.js';
import { consulta } from '../util.js';
import { Cargando, Tabla } from '../components/ui.jsx';
import FiltrosEstudiantes, { FILTROS_VACIOS } from '../components/FiltrosEstudiantes.jsx';

export default function Estudiantes() {
  const [filtros, setFiltros] = useState(FILTROS_VACIOS);
  const [aplicados, setAplicados] = useState(FILTROS_VACIOS);
  const programas = useCarga(() => api('/programas'), []);
  const grupos = useCarga(() => api('/grupos'), []);
  const lista = useCarga(() => api(`/estudiantes${consulta(aplicados)}`), [JSON.stringify(aplicados)]);

  return (
    <>
      <h1>Estudiantes</h1>
      <p><Link className="boton" to="/estudiantes/nuevo">Registrar y matricular</Link></p>
      <FiltrosEstudiantes
        valor={filtros}
        onCambiar={setFiltros}
        onAplicar={() => setAplicados(filtros)}
        onLimpiar={() => { setFiltros(FILTROS_VACIOS); setAplicados(FILTROS_VACIOS); }}
        programas={programas.datos?.programas}
        grupos={grupos.datos?.grupos}
      />
      <Cargando cargando={lista.cargando} error={lista.error}>
        <Tabla
          titulo={`Estudiantes (${lista.datos?.estudiantes.length ?? 0})`}
          filas={lista.datos?.estudiantes ?? []}
          columnas={[
            { titulo: 'Nombre', render: (e) => e.nombre },
            { titulo: 'Documento', render: (e) => e.documento },
            { titulo: 'Género', render: (e) => e.genero },
            { titulo: 'Barrio', render: (e) => e.barrio ?? '—' },
            { titulo: 'Ciudad de origen', render: (e) => e.ciudadOrigen ?? '—' },
            { titulo: 'Acciones', render: (e) => <Link to={`/estudiantes/${e.id}`}>Ver / editar</Link> },
          ]}
        />
      </Cargando>
    </>
  );
}
