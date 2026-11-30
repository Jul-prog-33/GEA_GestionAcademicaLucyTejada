import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import Programas from './Programas.jsx';
import { simularFetch } from '../test/fetchSimulado.js';

beforeEach(() => {
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: { configurable: true, value() { this.open = true; } },
    close: { configurable: true, value() {
      this.open = false;
      this.dispatchEvent(new Event('close'));
    } }
  });
});

afterEach(() => {
  delete HTMLDialogElement.prototype.showModal;
  delete HTMLDialogElement.prototype.close;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const programa = { id: 5, nombre: 'Danza', descripcion: 'Danza folclórica', activo: true };

describe('acciones destructivas piden confirmación', () => {
  it('si la persona cancela, no se desactiva el programa', async () => {
    const u = userEvent.setup();

    const { llamadas } = simularFetch({ 'GET /api/programas?pagina=1&limite=12': [programa] });
    render(<Programas />);
    await u.click(await screen.findByRole('button', { name: 'Desactivar' }));
    const dialog = screen.getByRole('dialog', { name: 'Desactivar Danza' });
    await u.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    expect(llamadas.filter((l) => l.metodo === 'PATCH')).toHaveLength(0);
  });

  it('si la persona acepta, se envía el cambio', async () => {
    const u = userEvent.setup();

    const { llamadas } = simularFetch({
      'GET /api/programas?pagina=1&limite=12': [programa],
      'PATCH /api/programas/5': { ...programa, activo: false },
    });
    render(<Programas />);
    await u.click(await screen.findByRole('button', { name: 'Desactivar' }));
    await u.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Confirmar' }));
    await waitFor(() => expect(llamadas.filter((l) => l.metodo === 'PATCH')).toHaveLength(1));
    expect(llamadas.find((l) => l.metodo === 'PATCH').cuerpo).toEqual({ activo: false });
  });

  it('activar un programa inactivo no necesita confirmación', async () => {
    const u = userEvent.setup();

    const { llamadas } = simularFetch({
      'GET /api/programas?pagina=1&limite=12': [{ ...programa, activo: false }],
      'PATCH /api/programas/5': { programa },
    });
    render(<Programas />);
    await u.click(await screen.findByRole('button', { name: 'Activar' }));
    await waitFor(() => expect(llamadas.filter((l) => l.metodo === 'PATCH')).toHaveLength(1));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(llamadas.find((l) => l.metodo === 'PATCH').cuerpo).toEqual({ activo: true });
  });
});
