import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { AuthContext } from '../auth/AuthContext.jsx';
import Perfil from './Perfil.jsx';
import { simularFetch } from '../test/fetchSimulado.js';

afterEach(() => vi.unstubAllGlobals());

const perfil = { id: 7, nombre: 'Ana Pérez', correo: 'ana@x.test', rol: 'estudiante', telefono: '3001' };
const estudiante = { id: 7, nombre: 'Ana Pérez', documento: '1', direccion: 'Carrera 5 # 10-20', barrio: 'Cuba', ciudadOrigen: 'Santa Rosa de Cabal', telefono: '3001' };

function montar() {
  return render(
    <AuthContext.Provider value={{ usuario: { id: 7, rol: 'estudiante' }, refrescar: async () => {} }}>
      <MemoryRouter>
        <Perfil />
      </MemoryRouter>
    </AuthContext.Provider>,
  );
}

describe('Mi perfil (estudiante)', () => {
  it('precarga dirección, barrio y ciudad desde /api/mi/perfil y los conserva al guardar un cambio', async () => {
    const u = userEvent.setup();
    const { llamadas } = simularFetch({
      'GET /api/perfil': { perfil },
      'GET /api/mi/perfil': { estudiante },
      'PATCH /api/perfil': { perfil },
      'PATCH /api/mi/perfil': { estudiante },
    });
    montar();
    await waitFor(() => expect(screen.getByLabelText('Barrio')).toHaveValue('Cuba'));
    expect(screen.getByLabelText('Dirección')).toHaveValue('Carrera 5 # 10-20');
    await u.clear(screen.getByLabelText('Teléfono'));
    await u.type(screen.getByLabelText('Teléfono'), '3109999999');
    await u.click(screen.getByRole('button', { name: /guardar cambios/i }));
    await waitFor(() => expect(llamadas.some((l) => l.metodo === 'PATCH' && l.url === '/api/mi/perfil')).toBe(true));
    const enviado = llamadas.find((l) => l.metodo === 'PATCH' && l.url === '/api/mi/perfil').cuerpo;
    expect(enviado).toMatchObject({ telefono: '3109999999', direccion: 'Carrera 5 # 10-20', barrio: 'Cuba', ciudadOrigen: 'Santa Rosa de Cabal' });
  });

  it('si los datos del estudiante no se pudieron cargar, no envía campos vacíos que borrarían los guardados', async () => {
    const u = userEvent.setup();
    const { llamadas } = simularFetch({
      'GET /api/perfil': { perfil },
      'GET /api/mi/perfil': { status: 500, cuerpo: { error: { message: 'fallo' } } },
      'PATCH /api/perfil': { perfil },
      'PATCH /api/mi/perfil': { estudiante },
    });
    montar();
    await screen.findByRole('button', { name: /guardar cambios/i });
    await u.click(screen.getByRole('button', { name: /guardar cambios/i }));
    await waitFor(() => expect(llamadas.some((l) => l.metodo === 'PATCH' && l.url === '/api/perfil')).toBe(true));
    const parcial = llamadas.find((l) => l.metodo === 'PATCH' && l.url === '/api/mi/perfil');
    expect(parcial?.cuerpo ?? {}).not.toHaveProperty('barrio');
    expect(parcial?.cuerpo ?? {}).not.toHaveProperty('direccion');
  });
});
