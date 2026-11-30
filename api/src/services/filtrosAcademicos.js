import { z } from 'zod';
import { idNumero, textoCorto, validar } from '../validators.js';

export const filtrosAcademicos = z.object({
  periodoId: idNumero.optional(), programaId: idNumero.optional(), grupoId: idNumero.optional(),
  genero: z.enum(['Femenino', 'Masculino', 'No binario', 'Prefiere no decir']).optional(),
  barrioZona: textoCorto.optional(), ciudadOrigen: textoCorto.optional(),
  estado: z.enum(['activa', 'retirada', 'perdida_cupo', 'finalizada']).optional()
});

const columnas = {
  periodoId: 'g.periodo_id', programaId: 'g.programa_id', grupoId: 'g.id',
  genero: 'e.genero', barrioZona: 'e.barrio_zona', ciudadOrigen: 'e.ciudad_origen', estado: 'm.estado'
};

export function filtrarAcademico(entrada) {
  const filtros = validar(filtrosAcademicos, entrada);
  const condiciones = [];
  const condicionesGrupos = [];
  const params = [];
  // Group predicates precede individual predicates so the same positional parameters can be reused.
  for (const [nombre, columna] of Object.entries(columnas)) {
    if (filtros[nombre] === undefined) continue;
    params.push(filtros[nombre]);
    const condicion = columna + ' = $' + params.length;
    condiciones.push(condicion);
    if (columna.startsWith('g.')) condicionesGrupos.push(condicion);
  }
  return {
    filtros, params, where: condiciones.join(' AND ') || 'TRUE',
    whereGrupos: condicionesGrupos.join(' AND ') || 'TRUE'
  };
}
