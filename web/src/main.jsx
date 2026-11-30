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
import RequireRole from './auth/RequireRole.jsx';
import { rutaInicio } from './menu.js';
import Registro from './pages/Registro.jsx';
import Programas from './pages/Programas.jsx';
import Perfil from './pages/Perfil.jsx';
import MisGrupos from './pages/MisGrupos.jsx';
import './styles.css';
import './design.css';
import './integration.css';

function RutaProtegida({ roles, children }) {
  return <RequireRole roles={roles}><Layout>{children}</Layout></RequireRole>;
}

function AppRoutes() {
  const { usuario } = useAuth();
  const inicio = rutaInicio(usuario?.rol);

  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/registro" element={<Registro />} />
      <Route path="/perfil" element={<RutaProtegida><Perfil /></RutaProtegida>} />
      <Route path="/programas" element={<RutaProtegida roles={['administrativo']}><Programas /></RutaProtegida>} />
      <Route path="/grupos" element={<RutaProtegida roles={['educador', 'administrativo']}><MisGrupos /></RutaProtegida>} />
      <Route path="/privacidad" element={<Privacidad />} />
      <Route path="/cambiar-clave" element={<CambiarClave />} />

      <Route path="/dashboard" element={<RutaProtegida roles={['administrativo', 'direccion']}><Dashboard /></RutaProtegida>} />
      <Route path="/matriculas" element={<RutaProtegida roles={['estudiante', 'acudiente', 'administrativo']}><Matriculas /></RutaProtegida>} />
      <Route path="/periodos" element={<RutaProtegida roles={['administrativo']}><Periodos /></RutaProtegida>} />
      <Route path="/grupos/:grupoId" element={<RutaProtegida roles={['educador', 'administrativo']}><GrupoDetalle /></RutaProtegida>} />
      <Route path="/mi-academico" element={<RutaProtegida roles={['estudiante', 'acudiente', 'administrativo']}><MiAcademico /></RutaProtegida>} />
      <Route path="/hoja-vida/:estudianteId" element={<RutaProtegida roles={['estudiante', 'acudiente', 'administrativo']}><HojaDeVida /></RutaProtegida>} />
      <Route path="/reportes" element={<RutaProtegida roles={['administrativo', 'direccion']}><Reportes /></RutaProtegida>} />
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