import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import Registro from './Registro.jsx';
import { simularFetch } from '../test/fetchSimulado.js';

afterEach(() => vi.unstubAllGlobals());
const politica = { version: 'v1', titulo: 'Política' };
const datos = {
  Nombres: 'Marta', Apellidos: 'Ríos', 'Tipo de documento': 'CC', 'Número de documento': '11223344',
  'Fecha de nacimiento': '1995-05-10', 'Teléfono': '3001234567', 'Dirección': 'Cra 4',
  'Barrio o zona': 'Centro', 'Ciudad de origen': 'Pereira', 'Correo electrónico': 'marta@ejemplo.test',
  'Contraseña': 'Abcdef1!', 'Confirmar contraseña': 'Abcdef1!'
};
async function montar(u, rest = {}, confirmar = datos['Confirmar contraseña']) {
  const { llamadas } = simularFetch({ 'GET /api/privacidad/vigente': politica, ...rest });
  render(<MemoryRouter><Registro /></MemoryRouter>);
  for (const [label, value] of Object.entries({ ...datos, "Confirmar contrase?a": confirmar })) {
    const el = screen.getByLabelText(label, { exact: true });
    if (el.tagName === "SELECT") await u.selectOptions(el, value);
    else await u.type(el, value);
  }
  await u.selectOptions(screen.getByLabelText('Género'), 'Femenino');
  await u.click(screen.getByRole('checkbox', { name: /acepto la política/i }));
  return llamadas;
}

describe('Registro académico', () => {
  it('envía el perfil, el rol y la aceptación y solicita el código de activación', async () => {
    const u = userEvent.setup();
    const llamadas = await montar(u, { 'POST /api/auth/registro': { status: 201, cuerpo: { ok: true } } });
    await u.click(screen.getByRole('button', { name: 'Crear cuenta' }));
    expect(await screen.findByRole('status')).toHaveTextContent(/cuenta creada/i);
    expect(llamadas.find(r => r.metodo === 'POST').cuerpo).toEqual({
      nombres: 'Marta', apellidos: 'Ríos', tipo_doc: 'CC', numero_doc: '11223344', fecha_nacimiento: '1995-05-10',
      telefono: '3001234567', direccion: 'Cra 4', barrio_zona: 'Centro', ciudad_origen: 'Pereira', genero: 'Femenino',
      correo: 'marta@ejemplo.test', clave: 'Abcdef1!', version: 'v1', rol: 'estudiante', aceptaPrivacidad: true
    });
    expect(screen.getByLabelText('Código enviado por correo')).toBeInTheDocument();
  });

  it('avisa si la confirmación no coincide y evita el envío', async () => {
    const u = userEvent.setup();
    const llamadas = await montar(u, {}, 'Otra1234!');
    await u.click(screen.getByRole('button', { name: 'Crear cuenta' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/no coincide/i);
    expect(llamadas.filter(r => r.metodo === 'POST')).toHaveLength(0);
  });

  it('muestra un error de registro del servidor', async () => {
    const u = userEvent.setup();
    await montar(u, { 'POST /api/auth/registro': { status: 409, cuerpo: { error: 'Ya existe un usuario con ese correo' } } });
    await u.click(screen.getByRole('button', { name: 'Crear cuenta' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Ya existe un usuario con ese correo');
  });
});
