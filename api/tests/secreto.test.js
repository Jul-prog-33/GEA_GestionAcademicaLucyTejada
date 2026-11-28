import { describe, it, expect } from 'vitest';
import { obtenerSecreto } from '../src/middleware/auth.js';

describe('secreto de firma de sesiones', () => {
  it('respeta JWT_SECRET cuando está definido', () => {
    expect(obtenerSecreto({ JWT_SECRET: 'mi-secreto-largo-y-privado', NODE_ENV: 'production' })).toBe('mi-secreto-largo-y-privado');
  });

  it('sin JWT_SECRET fuera de pruebas genera un secreto aleatorio, nunca uno publicado en el código', () => {
    const a = obtenerSecreto({ NODE_ENV: 'production' });
    const b = obtenerSecreto({});
    expect(a).not.toBe('lucytejada-prototipo-secreto');
    expect(a.length).toBeGreaterThanOrEqual(32);
    expect(a).not.toBe(b);
  });

  it('en pruebas usa un valor fijo para que los tokens sean estables', () => {
    expect(obtenerSecreto({ NODE_ENV: 'test' })).toBe(obtenerSecreto({ NODE_ENV: 'test' }));
  });
});
