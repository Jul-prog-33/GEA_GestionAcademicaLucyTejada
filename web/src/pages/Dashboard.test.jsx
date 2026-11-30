import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { AuthContext } from '../auth/AuthContext.jsx';
import { simularFetch } from '../test/fetchSimulado.js';
import Dashboard from './Dashboard.jsx';

afterEach(() => vi.unstubAllGlobals());

it('aplica el filtro de programa y distingue indicadores sin datos de un porcentaje cero', async () => {
  const user = userEvent.setup();
  const empty = {
    matricula: { total_matriculas: 0, participantes_unicos: 0, activas: 0 },
    asistencia: { total_registros: 0, presentes: 0, ausentes: 0, porcentaje_asistencia: 0 },
    desempeno: { evaluaciones_registradas: 0 },
    permanencia: { total: 0, permanecen: 0, retirados: 0, perdida_cupo: 0, tasa_permanencia: 0 },
    programas: [], distribucionGeografica: []
  };
  simularFetch({
    'GET /api/periodos?limite=100': [],
    'GET /api/programas': [{ id: 7, nombre: 'Teatro' }],
    'GET /api/dashboard': empty,
    'GET /api/dashboard?programaId=7': {
      ...empty,
      asistencia: { total_registros: 1, presentes: 0, ausentes: 1, porcentaje_asistencia: 0 }
    }
  });
  render(<MemoryRouter><AuthContext.Provider value={{ usuario: { rol: 'direccion' } }}>
    <Dashboard />
  </AuthContext.Provider></MemoryRouter>);
  expect(await screen.findAllByText('Sin datos')).toHaveLength(2);
  await screen.findByRole('option', { name: 'Teatro' });
  await user.selectOptions(screen.getByRole('combobox', { name: 'Programa' }), '7');
  expect(await screen.findByText('0 %')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Generar reporte' })).toHaveAttribute('href', '/reportes');
});
