export const ROLES = Object.freeze({
  ESTUDIANTE: 'estudiante',
  ACUDIENTE: 'acudiente',
  EDUCADOR: 'educador',
  ADMINISTRATIVO: 'administrativo',
  TI: 'ti',
  DIRECCION: 'direccion'
});

export const ROLES_MFA_OBLIGATORIO = new Set([ROLES.TI, ROLES.ADMINISTRATIVO]);