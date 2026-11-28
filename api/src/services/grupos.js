const SELECT = `
  SELECT g.id, g.programa_id, g.nombre, g.educador_id, g.cupo, g.horario, g.salon, g.periodo, g.activo,
         p.nombre AS programa_nombre, u.nombre AS educador_nombre,
         (SELECT COUNT(*) FROM matriculas m WHERE m.grupo_id = g.id AND m.estado = 'Activa') AS ocupado
  FROM grupos g
  JOIN programas p ON p.id = g.programa_id
  JOIN usuarios u ON u.id = g.educador_id`;

export const grupoPublico = (f) => ({
  id: f.id,
  programaId: f.programa_id,
  programaNombre: f.programa_nombre,
  nombre: f.nombre,
  educadorId: f.educador_id,
  educadorNombre: f.educador_nombre,
  cupo: f.cupo,
  cupoOcupado: f.ocupado,
  horario: f.horario,
  salon: f.salon,
  periodo: f.periodo,
  activo: !!f.activo,
});

/** Lista grupos con cupo ocupado. Filtros opcionales: programaId, educadorId. */
export function listarGrupos(db, { programaId, educadorId } = {}) {
  const donde = [];
  const params = [];
  if (programaId) { donde.push('g.programa_id = ?'); params.push(programaId); }
  if (educadorId) { donde.push('g.educador_id = ?'); params.push(educadorId); }
  const sql = `${SELECT} ${donde.length ? `WHERE ${donde.join(' AND ')}` : ''} ORDER BY p.nombre, g.nombre`;
  return db.prepare(sql).all(...params).map(grupoPublico);
}

export function obtenerGrupo(db, id) {
  const f = db.prepare(`${SELECT} WHERE g.id = ?`).get(id);
  return f ? grupoPublico(f) : null;
}
