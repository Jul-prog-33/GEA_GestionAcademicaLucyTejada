import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiFetch } from '../api/client.js';
import { useCarga } from '../hooks.js';
import { ETIQUETA_ROL } from '../menu.js';
import { Aviso, Campo, Cargando } from '../components/ui.jsx';

const campos = [
  ['nombres', 'Nombres'], ['apellidos', 'Apellidos'], ['telefono', 'Teléfono'],
  ['direccion', 'Dirección'], ['barrio_zona', 'Barrio o zona'], ['ciudad_origen', 'Ciudad de origen']
];

export default function Perfil() {
  const perfil = useCarga(() => apiFetch('/usuarios/perfil'), []);
  const p = perfil.datos;
  const tieneContacto = ['estudiante','acudiente'].includes(p?.rol);
  const contacto = useCarga(() => tieneContacto ? apiFetch('/mi/perfil') : Promise.resolve(null), [tieneContacto]);
  const [datos, setDatos] = useState({});
  const [error, setError] = useState(null);
  const [guardado, setGuardado] = useState(false);

  useEffect(() => {
    if (p) setDatos(d => ({ ...d, nombres: p.nombres, apellidos: p.apellidos }));
  }, [p]);
  useEffect(() => {
    if (contacto.datos) setDatos(d => ({ ...d, ...contacto.datos }));
  }, [contacto.datos]);

  async function guardar(event) {
    event.preventDefault();
    setError(null);
    setGuardado(false);
    try {
      const { nombres, apellidos, ...domicilio } = datos;
      await apiFetch('/usuarios/perfil', { method: 'PATCH', body: { nombres, apellidos } });
      if (contacto.datos) await apiFetch('/mi/perfil', { method: 'PATCH', body: domicilio });
      setGuardado(true);
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <>
      <h1>Mi perfil</h1>
      <Cargando cargando={perfil.cargando} error={perfil.error}>
        {p && <form className="tarjeta" onSubmit={guardar}>
          <p className="ayuda">{p.correo} · {ETIQUETA_ROL[p.rol]}</p>
          {error && <Aviso tipo="error">{error}</Aviso>}
          {guardado && <Aviso tipo="exito">Perfil actualizado.</Aviso>}
          {tieneContacto && contacto.error && <Aviso tipo="info">No se pudieron cargar los datos de contacto.</Aviso>}
          <div className="rejilla">
            {campos.slice(0, contacto.datos ? undefined : 2).map(([campo, label]) => (
              <Campo key={campo} id={'pf-' + campo} etiqueta={label}>
                <input id={'pf-' + campo} required value={datos[campo] ?? ''}
                  onChange={e => setDatos(d => ({ ...d, [campo]: e.target.value }))} />
              </Campo>
            ))}
          </div>
          <p>
            <button className="boton" type="submit">Guardar cambios</button>{' '}
            <Link className="boton boton-secundario" to="/cambiar-clave">Cambiar contraseña</Link>
          </p>
        </form>}
      </Cargando>
    </>
  );
}
