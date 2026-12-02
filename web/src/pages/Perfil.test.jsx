import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import Perfil from './Perfil.jsx';
import { simularFetch } from '../test/fetchSimulado.js';

afterEach(() => vi.unstubAllGlobals());
const cuenta = { rol: 'estudiante', nombres: 'Olga', apellidos: 'Gómez', correo: 'olga@ejemplo.test' };
const contacto = { direccion: 'Cra 5', barrio_zona: 'Centro', ciudad_origen: 'Pereira', telefono: '3001234567' };
function montar(rutas) {
  const { llamadas } = simularFetch({
    'GET /api/usuarios/perfil': cuenta,
    'PATCH /api/usuarios/perfil': cuenta,
    ...rutas
  });
  render(<MemoryRouter><Perfil /></MemoryRouter>);
  return llamadas;
}
describe('Perfil académico', () => {
  it('precarga y conserva dirección, barrio y ciudad al actualizar el perfil', async () => {
    const u = userEvent.setup();
    const llamadas = montar({ 'GET /api/mi/perfil': contacto, 'PATCH /api/mi/perfil': contacto });
    expect(await screen.findByLabelText('Dirección')).toHaveValue('Cra 5');
    await u.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    expect(await screen.findByText('Perfil actualizado.')).toBeInTheDocument();
    expect(llamadas.find(r => r.url === '/api/mi/perfil' && r.metodo === 'PATCH').cuerpo).toEqual(contacto);
  });

  it('no sobrescribe el contacto si la consulta del domicilio falla', async () => {
    const u = userEvent.setup();
    const llamadas = montar({ 'GET /api/mi/perfil': { status: 503, cuerpo: { error: 'No disponible' } } });
    expect(await screen.findByText('No se pudieron cargar los datos de contacto.')).toBeInTheDocument();
    await u.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    expect(await screen.findByText('Perfil actualizado.')).toBeInTheDocument();
    expect(llamadas.filter(r => r.metodo === 'PATCH').map(r => r.url)).toEqual(['/api/usuarios/perfil']);
  });
});
