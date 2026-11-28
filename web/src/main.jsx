import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './auth/AuthContext.jsx';
import Layout from './components/Layout.jsx';
import Login from './pages/Login.jsx';
import CambiarClave from './pages/CambiarClave.jsx';
import Privacidad from './pages/Privacidad.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Matriculas from './pages/Matriculas.jsx';
import Periodos from './pages/Periodos.jsx';
import GrupoDetalle from './pages/GrupoDetalle.jsx';
import MiAcademico from './pages/MiAcademico.jsx';
import HojaDeVida from './pages/HojaDeVida.jsx';
import Reportes from './pages/Reportes.jsx';
import Migracion from './pages/Migracion.jsx';
import './styles.css';

function RutaProtegida({ roles, children }) {
  const { usuario, debeCambiarClave } = useAuth();
  if (!usuario) return <Navigate to="/login" replace />;
  if (debeCambiarClave) return <Navigate to="/cambiar-clave" replace />;
  if (roles && !roles.includes(usuario.rol)) {
    return <main className="container"><h1>Acceso denegado (403)</h1><p>No cuenta con permisos para esta sección.</p></main>;
  }
  return <Layout>{children}</Layout>;
}

function AppRoutes() {
  const { usuario } = useAuth();
  const inicio = usuario && ['administrativo', 'direccion', 'ti'].includes(usuario.rol)
    ? '/dashboard'
    : '/mi-academico';

  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/privacidad" element={<Privacidad />} />
      <Route path="/cambiar-clave" element={<CambiarClave />} />

      <Route path="/dashboard" element={<RutaProtegida roles={['administrativo', 'direccion', 'ti']}><Dashboard /></RutaProtegida>} />
      <Route path="/matriculas" element={<RutaProtegida roles={['estudiante', 'acudiente', 'administrativo']}><Matriculas /></RutaProtegida>} />
      <Route path="/periodos" element={<RutaProtegida roles={['administrativo', 'ti']}><Periodos /></RutaProtegida>} />
      <Route path="/grupos/:grupoId" element={<RutaProtegida roles={['educador', 'administrativo']}><GrupoDetalle /></RutaProtegida>} />
      <Route path="/mi-academico" element={<RutaProtegida roles={['estudiante', 'acudiente', 'educador', 'administrativo', 'ti', 'direccion']}><MiAcademico /></RutaProtegida>} />
      <Route path="/hoja-vida/:estudianteId" element={<RutaProtegida roles={['estudiante', 'acudiente', 'educador', 'administrativo', 'ti', 'direccion']}><HojaDeVida /></RutaProtegida>} />
      <Route path="/reportes" element={<RutaProtegida roles={['administrativo', 'direccion', 'ti']}><Reportes /></RutaProtegida>} />
      <Route path="/migracion" element={<RutaProtegida roles={['ti', 'administrativo']}><Migracion /></RutaProtegida>} />

      <Route path="*" element={<Navigate to={usuario ? inicio : '/login'} replace />} />
    </Routes>
  );
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </BrowserRouter>
  </React.StrictMode>
);