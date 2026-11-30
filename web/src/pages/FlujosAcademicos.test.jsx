import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { AuthContext } from '../auth/AuthContext.jsx';
import { simularFetch } from '../test/fetchSimulado.js';
import Matriculas from './Matriculas.jsx';
import { AttendanceForm } from './SeguimientoForms.jsx';

beforeEach(() => {
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: { configurable: true, value() { this.open = true; } },
    close: { configurable: true, value() { this.open = false; this.dispatchEvent(new Event('close')); } }
  });
});
afterEach(() => {
  delete HTMLDialogElement.prototype.showModal;
  delete HTMLDialogElement.prototype.close;
  vi.unstubAllGlobals();
});

it('permite matricular a una persona de la segunda página sin introducir identificadores', async () => {
  const user = userEvent.setup();
  const students = Array.from({ length: 12 }, (_, index) =>
    ({ id: index + 1, nombres: 'Persona ' + (index + 1), apellidos: 'Prueba', numero_doc: 'D' + (index + 1) }));
  const group = { id: 90, programa_nombre: 'Teatro', codigo: 'TEA-1', periodo: '2026-2', cupos_ocupados: 1, cupos: 10 };
  const { llamadas } = simularFetch({
    'GET /api/periodos?limite=100': [],
    'GET /api/programas?limite=100': [],
    'GET /api/matriculas?pagina=1&limite=12': [],
    'GET /api/estudiantes?activo=1&pagina=1&limite=12': students,
    'GET /api/estudiantes?activo=1&pagina=2&limite=12': [{ id: 13, nombres: 'Ana', apellidos: 'Ejemplo', numero_doc: 'D13' }],
    'GET /api/grupos?activo=1&pagina=1&limite=12': [group],
    'POST /api/matriculas': { id: 100 }
  });
  render(<MemoryRouter><AuthContext.Provider value={{ usuario: { rol: 'administrativo' } }}><Matriculas /></AuthContext.Provider></MemoryRouter>);
  await user.click(screen.getByRole('button', { name: 'Nueva matrícula' }));
  const dialog = within(screen.getByRole('dialog'));
  const picker = within(dialog.getByRole('group', { name: 'Estudiante' }));
  await picker.findByRole('option', { name: 'Persona 12 Prueba · D12' });
  await user.click(picker.getByRole('button', { name: 'Siguiente' }));
  await picker.findByRole('option', { name: 'Ana Ejemplo · D13' });
  await user.selectOptions(picker.getByRole('combobox'), '13');
  await user.selectOptions(dialog.getByRole('combobox', { name: 'Seleccionar grupo' }), '90');
  await user.click(dialog.getByRole('button', { name: 'Confirmar matrícula' }));
  expect(await screen.findByText('Matrícula confirmada.')).toBeInTheDocument();
  expect(llamadas.find(item => item.metodo === 'POST')?.cuerpo).toEqual({ estudianteId: 13, grupoId: 90 });
});

it('envía solo los cambios de asistencia y conserva los registros sin marcar', async () => {
  const user = userEvent.setup();
  const first = { estudiante_id: 1, nombres: 'Ana', apellidos: 'Prueba', estado: null };
  const second = { estudiante_id: 2, nombres: 'Luis', apellidos: 'Prueba', estado: null };
  const data = { estudiantes: [first, second], elegibles: 2, registrados: 0, presentes: 0, ausentes: 0, sinRegistrar: 2 };
  simularFetch({ 'GET /api/asistencia/sesion/3': data });
  const save = vi.fn().mockResolvedValue({ ...data, estudiantes: [{ ...first, estado: 'Presente' }, second],
    registrados: 1, presentes: 1, sinRegistrar: 1, porcentajeAsistencia: 100 });
  render(<AttendanceForm action={{ row: { id: 3, fecha: '2026-11-30', hora_inicio: '10:00', hora_fin: '11:00' } }}
    educator save={save} close={() => {}} />);
  const ana = await screen.findByRole('combobox', { name: 'Asistencia de Ana Prueba' });
  await user.selectOptions(ana, 'Presente');
  await user.click(screen.getByRole('button', { name: 'Guardar asistencia' }));
  expect(save).toHaveBeenCalledWith('/asistencia/sesion/3', 'POST',
    { registros: [{ estudianteId: 1, estado: 'Presente' }] }, 'Asistencia guardada.', true);
  expect(screen.getByRole('combobox', { name: 'Asistencia de Luis Prueba' })).toHaveValue('');
});
