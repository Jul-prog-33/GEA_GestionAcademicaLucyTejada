export function Aviso({ tipo = 'info', children }) {
  return (
    <p role={tipo === 'error' ? 'alert' : 'status'} className={`aviso aviso-${tipo}`}>
      {children}
    </p>
  );
}

/** Muestra estado de carga o error; si todo va bien, renderiza los hijos. */
export function Cargando({ cargando, error, children }) {
  if (cargando) return <p role="status" className="cargando">Cargando…</p>;
  if (error) return <Aviso tipo="error">{error}</Aviso>;
  return children;
}

export function Campo({ id, etiqueta, children }) {
  return (
    <div className="campo">
      <label htmlFor={id}>{etiqueta}</label>
      {children}
    </div>
  );
}

/** Tabla accesible. columnas: [{ titulo, render(fila) }]. */
export function Tabla({ titulo, columnas, filas, vacio = 'No hay registros para mostrar.' }) {
  return (
    <div className="tabla-contenedor">
      <table>
        <caption>{titulo}</caption>
        <thead>
          <tr>
            {columnas.map((c) => (
              <th key={c.titulo} scope="col">{c.titulo}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {filas.length === 0 ? (
            <tr><td colSpan={columnas.length}>{vacio}</td></tr>
          ) : (
            filas.map((f, i) => (
              <tr key={f.id ?? i}>
                {columnas.map((c) => (
                  <td key={c.titulo}>{c.render(f)}</td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}

export const Etiqueta = ({ tipo, children }) => <span className={`etiqueta${tipo ? ` etiqueta-${tipo}` : ''}`}>{children}</span>;
