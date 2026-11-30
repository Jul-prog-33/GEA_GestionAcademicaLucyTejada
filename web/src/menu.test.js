import { describe, it, expect } from 'vitest';
import { menuPorRol, ETIQUETA_ROL, rutaInicio } from './menu.js';

describe('Menús académicos', () => {
  it('ofrece a los seis roles una ruta de inicio que pueden usar', () => {
    expect(Object.keys(ETIQUETA_ROL)).toEqual(['estudiante','acudiente','educador','administrativo','ti','direccion']);
    for (const rol of Object.keys(ETIQUETA_ROL)) {
      expect(menuPorRol(rol).map(item => item.path)).toContain(rutaInicio(rol));
    }
  });
  it('reserva los indicadores para Dirección y para Administración', () => {
    expect(menuPorRol('ti').map(item => item.path)).not.toContain('/dashboard');
    expect(menuPorRol('direccion').map(item => item.path)).toContain('/dashboard');
    expect(menuPorRol('educador').map(item => item.path)).toContain('/grupos');
  });
});
