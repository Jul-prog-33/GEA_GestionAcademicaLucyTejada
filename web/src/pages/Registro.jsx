import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api/client.js';

/** Autoregistro público: solo crea cuentas de solicitante de escenario. */
export default function Registro() {
  const [form, setForm] = useState({ nombre: '', correo: '', clave: '', confirmar: '' });
  const [error, setError] = useState(null);
  const [creada, setCreada] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const cambiar = (c) => (e) => setForm({ ...form, [c]: e.target.value });

  async function enviar(e) {
    e.preventDefault();
    setError(null);
    if (form.clave !== form.confirmar) return setError('La confirmación no coincide con la contraseña');
    setEnviando(true);
    try {
      await api('/auth/registro', { method: 'POST', body: { nombre: form.nombre, correo: form.correo, clave: form.clave } });
      setCreada(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setEnviando(false);
    }
  }

  if (creada) {
    return (
      <main className="pagina-centrada" id="contenido">
        <div className="tarjeta">
          <h1>Cuenta creada</h1>
          <p role="status" className="aviso aviso-exito">Ya puedes solicitar escenarios culturales con tu correo y contraseña.</p>
          <p><Link className="boton" to="/login">Iniciar sesión</Link></p>
        </div>
      </main>
    );
  }

  return (
    <main className="pagina-centrada" id="contenido">
      <form className="tarjeta formulario" onSubmit={enviar} noValidate>
        <h1>Crear cuenta</h1>
        <p className="ayuda">Para personas y organizaciones que quieren solicitar un escenario cultural. Las cuentas de estudiantes y educadores las crea el Centro.</p>
        {error && <p role="alert" className="aviso aviso-error">{error}</p>}
        <label htmlFor="r-nombre">Nombre completo</label>
        <input id="r-nombre" autoComplete="name" required value={form.nombre} onChange={cambiar('nombre')} />
        <label htmlFor="r-correo">Correo electrónico</label>
        <input id="r-correo" type="email" autoComplete="username" required value={form.correo} onChange={cambiar('correo')} />
        <label htmlFor="r-clave">Contraseña</label>
        <input id="r-clave" type="password" autoComplete="new-password" required value={form.clave} onChange={cambiar('clave')} aria-describedby="r-ayuda" />
        <p id="r-ayuda" className="ayuda">Mínimo 8 caracteres, con una mayúscula, un número y un carácter especial.</p>
        <label htmlFor="r-confirmar">Confirmar contraseña</label>
        <input id="r-confirmar" type="password" autoComplete="new-password" required value={form.confirmar} onChange={cambiar('confirmar')} />
        <button className="boton" type="submit" disabled={enviando}>{enviando ? 'Creando…' : 'Crear cuenta'}</button>
        <p className="ayuda">¿Ya tienes cuenta? <Link to="/login">Inicia sesión</Link></p>
      </form>
    </main>
  );
}
