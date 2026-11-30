import AccesoLayout from './components/AccesoLayout.jsx';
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
import Menores from './pages/Menores.jsx';
import MiAcademico from './pages/MiAcademico.jsx';
import HojaDeVida from './pages/HojaDeVida.jsx';
import Reportes from './pages/Reportes.jsx';
import Monitoreo from './pages/Monitoreo.jsx';
import Migracion from './pages/Migracion.jsx';
import RequireRole from './auth/RequireRole.jsx';
import { rutaInicio } from './menu.js';
import Registro from './pages/Registro.jsx';
import OfertaAdmin from './pages/OfertaAdmin.jsx';
import Estudiantes from './pages/Estudiantes.jsx';
import EstudianteForm from './pages/EstudianteForm.jsx';
import Programas from './pages/Programas.jsx';
import Perfil from './pages/Perfil.jsx';
import MisGrupos from './pages/MisGrupos.jsx';
import InicioEducador from './pages/InicioEducador.jsx';
import InicioTI from './pages/InicioTI.jsx';
import Usuarios from './pages/Usuarios.jsx';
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
      <Route path="/login" element={<AccesoLayout><Login /></AccesoLayout>} />
      <Route path="/registro" element={<AccesoLayout><Registro key="registro" /></AccesoLayout>} />
      <Route path="/recuperar" element={<AccesoLayout><Registro key="recuperar" modoInicial="recuperar" /></AccesoLayout>} />
      <Route path="/activar" element={<AccesoLayout><Registro key="activar" modoInicial="activar" /></AccesoLayout>} />
      <Route path="/invitacion" element={<AccesoLayout><Registro key="invitacion" modoInicial="invitacion" /></AccesoLayout>} />
      <Route path="/restablecer" element={<AccesoLayout><Registro key="restablecer" modoInicial="restablecer" /></AccesoLayout>} />
      <Route path="/perfil" element={<RutaProtegida><Perfil /></RutaProtegida>} />
      <Route path="/salones" element={<RutaProtegida roles={['administrativo']}><OfertaAdmin key="salones" recurso="salones" /></RutaProtegida>} />
      <Route path="/educadores" element={<RutaProtegida roles={['administrativo']}><OfertaAdmin key="educadores" recurso="educadores" /></RutaProtegida>} />
      <Route path="/estudiantes" element={<RutaProtegida roles={['administrativo']}><Estudiantes /></RutaProtegida>} />
      <Route path="/estudiantes/nuevo" element={<RutaProtegida roles={['administrativo']}><EstudianteForm key="estudiante-nuevo" /></RutaProtegida>} />
      <Route path="/estudiantes/:id" element={<RutaProtegida roles={['administrativo']}><EstudianteForm key="estudiante-editar" /></RutaProtegida>} />
      <Route path="/acudientes" element={<RutaProtegida roles={['administrativo']}><Estudiantes key="acudientes" recurso="acudientes" /></RutaProtegida>} />
      <Route path="/acudientes/nuevo" element={<RutaProtegida roles={['administrativo']}><EstudianteForm key="acudiente-nuevo" recurso="acudientes" /></RutaProtegida>} />
      <Route path="/acudientes/:id" element={<RutaProtegida roles={['administrativo']}><EstudianteForm key="acudiente-editar" recurso="acudientes" /></RutaProtegida>} />
      <Route path="/programas" element={<RutaProtegida roles={['administrativo']}><Programas /></RutaProtegida>} />
      <Route path="/inicio-educador" element={<RutaProtegida roles={['educador']}><InicioEducador /></RutaProtegida>} />
      <Route path="/grupos" element={<RutaProtegida roles={['educador', 'administrativo']}><MisGrupos /></RutaProtegida>} />
      <Route path="/privacidad" element={<Privacidad />} />
      <Route path="/cambiar-clave" element={usuario ? <AccesoLayout><CambiarClave /></AccesoLayout> : <Navigate to="/login" replace />} />

      <Route path="/dashboard" element={<RutaProtegida roles={['administrativo', 'direccion']}><Dashboard /></RutaProtegida>} />
      <Route path="/matriculas" element={<RutaProtegida roles={['estudiante', 'acudiente', 'administrativo']}><Matriculas /></RutaProtegida>} />
      <Route path="/periodos" element={<RutaProtegida roles={['administrativo']}><Periodos /></RutaProtegida>} />
      <Route path="/grupos/:grupoId" element={<RutaProtegida roles={['educador', 'administrativo']}><GrupoDetalle /></RutaProtegida>} />
      <Route path="/menores" element={<RutaProtegida roles={['acudiente']}><Menores /></RutaProtegida>} />
      <Route path="/mi-academico" element={<RutaProtegida roles={['estudiante', 'acudiente', 'administrativo']}><MiAcademico /></RutaProtegida>} />
      <Route path="/hoja-vida/:estudianteId" element={<RutaProtegida roles={['estudiante', 'acudiente', 'administrativo']}><HojaDeVida /></RutaProtegida>} />
      <Route path="/reportes" element={<RutaProtegida roles={['administrativo', 'direccion','educador']}><Reportes /></RutaProtegida>} />
      <Route path="/inicio-ti" element={<RutaProtegida roles={['ti']}><InicioTI /></RutaProtegida>} />
      <Route path="/usuarios" element={<RutaProtegida roles={['ti']}><Usuarios /></RutaProtegida>} />
      <Route path="/gestion-privacidad" element={<RutaProtegida roles={['ti']}><Privacidad key="gestion" management /></RutaProtegida>} />
      <Route path="/auditoria" element={<RutaProtegida roles={['ti']}><Monitoreo key="auditoria" recurso="auditoria" /></RutaProtegida>} />
      <Route path="/notificaciones" element={<RutaProtegida roles={['ti']}><Monitoreo key="notificaciones" recurso="notificaciones" /></RutaProtegida>} />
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