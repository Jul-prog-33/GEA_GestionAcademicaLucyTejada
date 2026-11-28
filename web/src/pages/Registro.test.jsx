import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import Registro from './Registro.jsx';
import { simularFetch } from '../test/fetchSimulado.js';

afterEach(() => vi.unstubAllGlobals());

const llenar = async (u, { clave = 'Abcdef1!', confirmar = 'Abcdef1!' } = {}) => {
  await u.type(screen.getByLabelText('Nombre completo'), 'Marta Ríos');
  await u.type(screen.getByLabelText('Correo electrónico'), 'marta@x.test');
  await u.type(screen.getByLabelText('Contraseña'), clave);
  await u.type(screen.getByLabelText('Confirmar contraseña'), confirmar);
};

describe('Registro público de solicitantes', () => {
  it('envía nombre, correo y clave (sin rol) y muestra la confirmación con enlace al inicio de sesión', async () => {
    const u = userEvent.setup();
    const { llamadas } = simularFetch({ 'POST /api/auth/registro': { status: 201, cuerpo: { usuario: { id: 1 } } } });
    render(<MemoryRouter><Registro /></MemoryRouter>);
    await llenar(u);
    await u.click(screen.getByRole('button', { name: /crear cuenta/i }));
    await waitFor(() => expect(screen.getByText(/cuenta creada/i)).toBeInTheDocument());
    expect(llamadas).toHaveLength(1);
    expect(llamadas[0].cuerpo).toEqual({ nombre: 'Marta Ríos', correo: 'marta@x.test', clave: 'Abcdef1!' });
    expect(screen.getByRole('link', { name: /iniciar sesión/i })).toHaveAttribute('href', '/login');
  });

  it('si la confirmación no coincide, avisa y no llama al servidor', async () => {
    const u = userEvent.setup();
    const { llamadas } = simularFetch({});
    render(<MemoryRouter><Registro /></MemoryRouter>);
    await llenar(u, { confirmar: 'Otra1234!' });
    await u.click(screen.getByRole('button', { name: /crear cuenta/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/no coincide/i);
    expect(llamadas).toHaveLength(0);
  });

  it('muestra el mensaje del servidor cuando rechaza el registro (p. ej. clave débil o correo repetido)', async () => {
    const u = userEvent.setup();
    simularFetch({ 'POST /api/auth/registro': { status: 409, cuerpo: { error: { code: 'CORREO_DUPLICADO', message: 'Ya existe un usuario con ese correo' } } } });
    render(<MemoryRouter><Registro /></MemoryRouter>);
    await llenar(u);
    await u.click(screen.getByRole('button', { name: /crear cuenta/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Ya existe un usuario con ese correo');
    expect(screen.queryByText(/cuenta creada/i)).not.toBeInTheDocument();
  });
});
