import { useState } from 'react';
import { api } from '../api/client.js';
import { useCarga } from '../hooks.js';
import { consulta } from '../util.js';
import { Campo, Cargando, Tabla } from '../components/ui.jsx';

const VACIOS = { accion: '', desde: '', hasta: '' };

export default function Auditoria() {
  const [filtros, setFiltros] = useState(VACIOS);
  const [aplicados, setAplicados] = useState(VACIOS);
  const lista = useCarga(() => api(`/auditoria${consulta(aplicados)}`), [JSON.stringify(aplicados)]);
  const cambiar = (c) => (e) => setFiltros({ ...filtros, [c]: e.target.value });

  return (
    <>
      <h1>Auditoría</h1>
      <p className="ayuda">Registro de accesos y acciones relevantes (últimos 200 eventos).</p>
      <form className="barra" onSubmit={(e) => { e.preventDefault(); setAplicados(filtros); }} aria-label="Filtros de auditoría">
        <Campo id="au-accion" etiqueta="Acción">
          <select id="au-accion" value={filtros.accion} onChange={cambiar('accion')}>
            <option value="">Todas</option>
            {['login_exitoso', 'login_fallido', 'cambio_clave', 'usuario_creado', 'estudiante_creado', 'matricula_creada', 'matricula_retirada', 'asistencia_registrada', 'evaluacion_registrada', 'solicitud_aprobada', 'reporte_exportado'].map((a) => <option key={a}>{a}</option>)}
          </select>
        </Campo>
        <Campo id="au-desde" etiqueta="Desde"><input id="au-desde" type="date" value={filtros.desde} onChange={cambiar('desde')} /></Campo>
        <Campo id="au-hasta" etiqueta="Hasta"><input id="au-hasta" type="date" value={filtros.hasta} onChange={cambiar('hasta')} /></Campo>
        <button className="boton" type="submit">Filtrar</button>
        <button className="boton boton-secundario" type="button" onClick={() => { setFiltros(VACIOS); setAplicados(VACIOS); }}>Limpiar</button>
      </form>
      <Cargando cargando={lista.cargando} error={lista.error}>
        <Tabla
          titulo={`Eventos (${lista.datos?.registros.length ?? 0})`}
          filas={lista.datos?.registros ?? []}
          columnas={[
            { titulo: 'Fecha y hora', render: (r) => r.fecha },
            { titulo: 'Usuario', render: (r) => r.usuarioNombre ?? '—' },
            { titulo: 'Acción', render: (r) => r.accion },
            { titulo: 'Entidad', render: (r) => (r.entidad ? `${r.entidad}${r.entidadId ? ` #${r.entidadId}` : ''}` : '—') },
            { titulo: 'Detalle', render: (r) => r.detalle ?? '—' },
          ]}
        />
      </Cargando>
    </>
  );
}
