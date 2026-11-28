import { createContext, useContext, useState } from 'react';
import { setToken } from '../api/client.js';

const AuthContext = createContext(null);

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

  function marcarClaveCambiada() {
    sessionStorage.setItem('gea_cambiar_clave', '0');
    setDebeCambiarClave(false);
  }

  function cerrarSesion() {
    setToken(null);
    sessionStorage.removeItem('gea_usuario');
    sessionStorage.removeItem('gea_cambiar_clave');
    setUsuario(null);
    setDebeCambiarClave(false);
  }

  return (
    <AuthContext.Provider value={{ usuario, debeCambiarClave, iniciarSesion, marcarClaveCambiada, cerrarSesion }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}