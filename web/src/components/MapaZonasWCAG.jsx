import { useState } from 'react';

const COORDENADAS_ZONAS = {
  Centro: { x: 150, y: 110 },
  Cuba: { x: 70, y: 160 },
  Alamos: { x: 225, y: 140 },
  'San Joaquín': { x: 60, y: 120 },
  Villavicencio: { x: 195, y: 75 },
  'El Jardín': { x: 210, y: 170 }
};

export default function MapaZonasWCAG({ datos = [] }) {
  const [modoTabla, setModoTabla] = useState(false);
  const [zonaActiva, setZonaActiva] = useState(null);

  const maxValor = Math.max(1, ...datos.map((d) => d.participantes_unicos));

  return (
    <section aria-labelledby="titulo-mapa-zonas" className="panel-card">
      <div className="panel-header">
        <h2 id="titulo-mapa-zonas">2. Distribución Geográfica (Agregada por Barrio/Zona)</h2>
        <button
          type="button"
          aria-pressed={modoTabla}
          onClick={() => setModoTabla((prev) => !prev)}
        >
          {modoTabla ? 'Ver mapa interactivo' : 'Ver tabla accesible (WCAG)'}
        </button>
      </div>
      <p className="hint">
        Por privacidad (ES-06 / Ley 1581), solo se muestran totales agregados por barrio o zona; nunca domicilios individuales.
      </p>

      {!modoTabla ? (
        <div>
          <svg
            viewBox="0 0 300 220"
            role="img"
            aria-label="Mapa esquemático agregado de participantes por barrio o zona de Pereira"
            className="mapa-svg"
          >
            <rect x="0" y="0" width="300" height="220" fill="#f1f5f9" rx="8" />
            {datos.map((item, idx) => {
              const coord = COORDENADAS_ZONAS[item.barrio_zona] || { x: 50 + (idx * 45) % 200, y: 50 + (idx * 35) % 130 };
              const radio = 10 + Math.round((item.participantes_unicos / maxValor) * 18);
              return (
                <g
                  key={`${item.barrio_zona}-${item.ciudad_origen}`}
                  tabIndex={0}
                  role="button"
                  aria-label={`${item.barrio_zona} (${item.ciudad_origen}): ${item.participantes_unicos} participantes únicos`}
                  onClick={() => setZonaActiva(item)}
                  onFocus={() => setZonaActiva(item)}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') setZonaActiva(item); }}
                  style={{ cursor: 'pointer' }}
                >
                  <circle cx={coord.x} cy={coord.y} r={radio} fill="#1d4ed8" fillOpacity="0.75" stroke="#0f172a" strokeWidth="1.5" />
                  <text x={coord.x} y={coord.y + 4} textAnchor="middle" fill="#ffffff" fontSize="10" fontWeight="bold">
                    {item.participantes_unicos}
                  </text>
                  <text x={coord.x} y={coord.y + radio + 12} textAnchor="middle" fill="#0f172a" fontSize="9">
                    {item.barrio_zona}
                  </text>
                </g>
              );
            })}
          </svg>
          <div aria-live="polite" className="zona-detalle">
            {zonaActiva
              ? `Zona seleccionada: ${zonaActiva.barrio_zona} (${zonaActiva.ciudad_origen}) — ${zonaActiva.participantes_unicos} participantes únicos.`
              : 'Seleccione o navegue con Tab sobre una zona para ver el detalle.'}
          </div>
        </div>
      ) : (
        <table>
          <caption>Participantes únicos agregados por barrio/zona y ciudad de origen</caption>
          <thead>
            <tr>
              <th scope="col">Barrio / Zona</th>
              <th scope="col">Ciudad de Origen</th>
              <th scope="col">Participantes Únicos</th>
            </tr>
          </thead>
          <tbody>
            {datos.length === 0 ? (
              <tr><td colSpan={3}>Sin datos disponibles para el filtro actual.</td></tr>
            ) : (
              datos.map((d) => (
                <tr key={`${d.barrio_zona}-${d.ciudad_origen}`}>
                  <td>{d.barrio_zona}</td>
                  <td>{d.ciudad_origen}</td>
                  <td>{d.participantes_unicos}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      )}
    </section>
  );
}