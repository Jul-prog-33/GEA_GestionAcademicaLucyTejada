import { useState } from 'react';
import { apiFetch } from '../api/client.js';
import { useCarga } from '../hooks.js';

const empty = { periodoId: '', programaId: '', grupoId: '', genero: '', barrioZona: '', ciudadOrigen: '', estado: '' };
export const academicFilters = empty;

export default function FiltrosAcademicos({ value, onChange, assigned = false, formLayout = false, periods, programs }) {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [kept, setKept] = useState(null);
  const params = new URLSearchParams(Object.entries({ pagina: page, limite: 25, buscar: search.trim(),
    periodoId: value.periodoId, programaId: value.programaId }).filter(([, field]) => field));
  const url = '/reportes/catalogo-grupos?' + params;
  const groups = useCarga(signal => apiFetch(url, { signal }), [url]);
  const options = groups.cargando ? [] : groups.datos ?? [];
  const retained = kept && String(kept.id) === value.grupoId && !options.some(group => group.id === kept.id);

  function update(key, selection) {
    const dependent = ['periodoId', 'programaId'].includes(key);
    if (dependent) { setPage(1); setSearch(''); setKept(null); }
    onChange({ ...value, ...(dependent && { grupoId: '' }), [key]: selection });
  }

  return <div className={formLayout ? "form-grid report-filters" : "filter-strip"}>
    <label>Periodo académico <select value={value.periodoId} onChange={e => update('periodoId', e.target.value)}>
      <option value="">Todos</option>{periods?.map(row => <option key={row.id} value={row.id}>{row.nombre}</option>)}
    </select></label>
    <label>Programa <select value={value.programaId} onChange={e => update('programaId', e.target.value)}>
      <option value="">Todos</option>{programs?.map(row => <option key={row.id} value={row.id}>{row.nombre}</option>)}
    </select></label>
    <label>{assigned ? 'Grupo asignado' : 'Grupo'} <select value={value.grupoId} onChange={e => {
      setKept(options.find(group => String(group.id) === e.target.value) ?? kept);
      update('grupoId', e.target.value);
    }}>
      <option value="">{assigned ? 'Selecciona un grupo' : 'Todos'}</option>
      {retained && <option value={kept.id}>{kept.codigo} · {kept.programa_nombre}</option>}
      {options.map(group => <option key={group.id} value={group.id}>{group.codigo} · {group.programa_nombre} · {group.periodo}</option>)}
    </select></label>
    <details className="catalog-search"><summary>Buscar en el catálogo de grupos</summary>
      <label>Buscar grupo <input value={search} maxLength={120} onChange={e => { setSearch(e.target.value); setPage(1); }} /></label>
      <div className="pagination">
        <button type="button" className="btn secondary" disabled={page === 1 || groups.cargando}
          onClick={() => setPage(page - 1)}>Anterior</button>
        <button type="button" className="btn secondary" disabled={groups.cargando || options.length !== 25}
          onClick={() => setPage(page + 1)}>Siguiente</button>
      </div>
    </details>
    {groups.error && <p role="alert">{groups.error}</p>}
    <label>Género <select value={value.genero} onChange={e => update('genero', e.target.value)}>
      <option value="">Todos</option>{['Femenino', 'Masculino', 'No binario', 'Prefiere no decir'].map(item => <option key={item}>{item}</option>)}
    </select></label>
    <label>Barrio o zona <input value={value.barrioZona} maxLength={120} onChange={e => update('barrioZona', e.target.value)} /></label>
    <label>Ciudad de origen <input value={value.ciudadOrigen} maxLength={120} onChange={e => update('ciudadOrigen', e.target.value)} /></label>
    <label>Estado de matrícula <select value={value.estado} onChange={e => update('estado', e.target.value)}>
      <option value="">Todos</option><option value="activa">Activa</option><option value="finalizada">Finalizada</option>
      <option value="retirada">Retirada</option><option value="perdida_cupo">Pérdida de cupo</option>
    </select></label>
  </div>;
}
