import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { AuthContext } from './AuthContext.jsx';
import RequireRole from './RequireRole.jsx';

function montar(usuario, roles) {
  return render(
    <AuthContext.Provider value={{ usuario, cargando: false, debeCambiarClave: usuario?.debeCambiarClave }}>
      <MemoryRouter initialEntries={['/x']}>
        <Routes>
          <Route path="/login" element={<p>PAGINA LOGIN</p>} />
          <Route path="/cambiar-clave" element={<p>PAGINA CAMBIAR CLAVE</p>} />
          <Route path="/x" element={<RequireRole roles={roles}><p>CONTENIDO</p></RequireRole>} />
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>,
  );
}

describe('RequireRole', () => {
  it('muestra el contenido cuando el rol está permitido', () => {
    montar({ id: 1, rol: 'educador', debeCambiarClave: false }, ['educador', 'administrativo']);
    expect(screen.getByText('CONTENIDO')).toBeInTheDocument();
  });

  it('redirige a /login sin sesión', () => {
    montar(null, ['educador']);
    expect(screen.getByText('PAGINA LOGIN')).toBeInTheDocument();
    expect(screen.queryByText('CONTENIDO')).not.toBeInTheDocument();
  });

  it('muestra "Acceso denegado" con un rol no permitido', () => {
    montar({ id: 1, rol: 'estudiante', debeCambiarClave: false }, ['educador']);
    expect(screen.getByText(/acceso denegado/i)).toBeInTheDocument();
    expect(screen.queryByText('CONTENIDO')).not.toBeInTheDocument();
  });

  it('redirige a /cambiar-clave si la clave es temporal', () => {
    montar({ id: 1, rol: 'educador', debeCambiarClave: true }, ['educador']);
    expect(screen.getByText('PAGINA CAMBIAR CLAVE')).toBeInTheDocument();
  });
});
