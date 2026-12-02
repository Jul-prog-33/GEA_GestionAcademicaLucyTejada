export const ETIQUETA_ROL = {
  estudiante: 'Estudiante (18+)',
  acudiente: 'Acudiente',
  educador: 'Educador',
  administrativo: 'Personal Administrativo',
  ti: 'Representante de TI',
  direccion: 'Dirección'
};

export const MENU_ITEMS = [
  { path: '/dashboard', label: 'Dashboard', roles: ['administrativo', 'direccion'] },
  { path: '/mi-academico', label: 'Mi Información Académica', roles: ['estudiante', 'acudiente'] },
  { path: '/menores', label: 'Menores a cargo', roles: ['acudiente'] },
  { path: '/matriculas', label: 'Matrículas', roles: ['estudiante', 'acudiente', 'administrativo'] },
  { path: '/estudiantes', label: 'Estudiantes', roles: ['administrativo'] },
  { path: '/acudientes', label: 'Acudientes', roles: ['administrativo'] },
  { path: '/periodos', label: 'Periodos', roles: ['administrativo'] },
  { path: '/inicio-educador', label: 'Inicio', roles: ['educador'] },
  { path: '/grupos', label: 'Seguimiento de Grupo', roles: ['educador', 'administrativo'] },
  { path: '/reportes', label: 'Reportes', roles: ['administrativo', 'direccion','educador'] },
  { path: '/salones', label: 'Salones', roles: ['administrativo'] },
  { path: '/educadores', label: 'Educadores', roles: ['administrativo'] },
  { path: '/programas', label: 'Programas', roles: ['administrativo'] },
  { path: '/perfil', label: 'Mi perfil', roles: Object.keys(ETIQUETA_ROL) },
  { path: '/inicio-ti', label: 'Centro de operación', roles: ['ti'] },
  { path: '/usuarios', label: 'Usuarios', roles: ['ti'] },
  { path: '/gestion-privacidad', label: 'Gestión de privacidad', roles: ['ti'] },
  { path: '/auditoria', label: 'Auditoría', roles: ['ti'] },
  { path: '/notificaciones', label: 'Notificaciones', roles: ['ti'] },
  { path: '/migracion', label: 'Migración Histórica', roles: ['ti', 'administrativo'] },
  { path: '/privacidad', label: 'Privacidad (Ley 1581)', roles: ['estudiante', 'acudiente', 'educador', 'administrativo', 'ti', 'direccion'] }
];

export function obtenerMenuPorRol(rol) {
  return MENU_ITEMS.filter((item) => item.roles.includes(rol));
}

export const menuPorRol = obtenerMenuPorRol;
export function rutaInicio(rol) {
  if (rol === 'ti') return '/inicio-ti';
  if (rol === 'educador') return '/inicio-educador';
  if (rol === 'administrativo' || rol === 'direccion') return '/dashboard';
  return '/mi-academico';
}
