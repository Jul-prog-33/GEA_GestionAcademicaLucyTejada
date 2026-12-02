import { createContext, useContext, useEffect, useState } from 'react';
import { apiFetch, getToken, setToken } from '../api/client.js';

export const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [usuario, setUsuario] = useState(() => {
    const raw = sessionStorage.getItem('gea_usuario');
    return raw ? JSON.parse(raw) : null;
  });
  const [debeCambiarClave, setDebeCambiarClave] = useState(
    () => sessionStorage.getItem('gea_cambiar_clave') === '1'
  );

  function iniciarSesion({ token, usuario: u, debeCambiarClave: cambiar }) {
    setToken(token);
    sessionStorage.setItem('gea_usuario', JSON.stringify(u));
    sessionStorage.setItem('gea_cambiar_clave', cambiar ? '1' : '0');
    setUsuario(u);
    setDebeCambiarClave(Boolean(cambiar));
  }

  function actualizarIdentidad(datos) {
    setUsuario(previous => {
      if (!previous) return previous;
      const next = { ...previous, ...datos, nombre: [datos.nombres, datos.apellidos].join(' ') };
      sessionStorage.setItem('gea_usuario', JSON.stringify(next));
      return next;
    });
  }

  function marcarClaveCambiada() {
    sessionStorage.setItem('gea_cambiar_clave', '0');
    setDebeCambiarClave(false);
  }

  function limpiarSesion() {
    setToken(null);
    sessionStorage.removeItem('gea_usuario');
    sessionStorage.removeItem('gea_cambiar_clave');
    setUsuario(null);
    setDebeCambiarClave(false);
  }

  useEffect(() => {
    window.addEventListener('gea:sesion-expirada', limpiarSesion);
    return () => window.removeEventListener('gea:sesion-expirada', limpiarSesion);
  }, []);

  async function cerrarSesion() {
    try {
      if (getToken()) await apiFetch('/auth/logout', { method: 'POST' });
    } finally {
      limpiarSesion();
    }
  }

  return (
    <AuthContext.Provider value={{ usuario, debeCambiarClave, iniciarSesion, marcarClaveCambiada, cerrarSesion, limpiarSesion, actualizarIdentidad }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}