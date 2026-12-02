import { useCallback, useEffect, useState } from 'react';

/**
 * Carga datos asíncronos: devuelve { datos, error, cargando, recargar }.
 * `cargar` debe ser estable o se vuelve a ejecutar al cambiar `deps`.
 */
export function useCarga(cargar, deps = []) {
  const [estado, setEstado] = useState({ datos: null, error: null, cargando: true });
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let vigente = true;
    setEstado((e) => ({ ...e, cargando: true, error: null }));
    cargar(controller.signal)
      .then((datos) => vigente && setEstado({ datos, error: null, cargando: false }))
      .catch((error) => vigente && setEstado({ datos: null, error: error.message, cargando: false }));
    return () => {
      vigente = false;
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, version]);

  const recargar = useCallback(() => setVersion((v) => v + 1), []);
  return { ...estado, recargar };
}
