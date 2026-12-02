/** Integration helpers for Codex. Use the repository's existing apiFetch client.
 * This file never switches the design preview into production mode.
 * Verify the final OpenAPI contract before wiring endpoints marked proposed.
 */
export const confirmed = {
  profile: '/usuarios/perfil', contact: '/mi/perfil', privacy: '/privacidad/vigente',
  ownStudents: '/mi/estudiantes', history: id => `/mi/hoja-vida/${encodeURIComponent(id)}`,
  students: '/estudiantes', guardians: '/acudientes', educators: '/educadores',
  programs: '/programas', rooms: '/salones', periods: '/periodos', groups: '/grupos',
  group: id => `/grupos/${encodeURIComponent(id)}`, groupEnrollments: id => `/grupos/${encodeURIComponent(id)}/matriculas`,
  sessions: id => `/sesiones/grupo/${encodeURIComponent(id)}`, dashboard: '/dashboard',
  reportJobs: '/reportes/trabajos', reportJob: id => `/reportes/trabajos/${encodeURIComponent(id)}`,
  reportFile: id => `/reportes/trabajos/${encodeURIComponent(id)}/archivo`,
  users: '/usuarios', migrationBatches: '/migracion/lotes', migrationErrors: id => `/migracion/lotes/${encodeURIComponent(id)}/errores`,
};
export const proposed = {
  audit: '/auditoria', notifications: '/notificaciones', enrollments: '/matriculas',
  attendance: id => `/asistencia/sesion/${encodeURIComponent(id)}`,
  evaluation: id => `/evaluaciones/matricula/${encodeURIComponent(id)}`,
  evaluationHistory: id => `/evaluaciones/matricula/${encodeURIComponent(id)}/historial`,
  observations: id => `/observaciones/grupo/${encodeURIComponent(id)}`,
  groupStudents: id => `/grupos/${encodeURIComponent(id)}/estudiantes`,
  ownMinor: id => `/mi/estudiantes/${encodeURIComponent(id)}`,
};
export function query(path, filters={}) {
  const q=new URLSearchParams();
  for(const [k,v] of Object.entries(filters)) if(v!==undefined&&v!==null&&v!==''&&v!=='Todos') q.set(k,String(v));
  return path+(q.size?'?'+q:'');
}
export const option=(row,label)=>({value:String(row.id),label});
export function numericId(value) {const n=Number(value);if(!Number.isSafeInteger(n)||n<1)throw new Error('Selecciona un registro válido.');return n;}
export function bindApi(apiFetch) {
  const get=(path,filters)=>apiFetch(query(path,filters));
  const post=(path,body)=>apiFetch(path,{method:'POST',body});
  const patch=(path,body)=>apiFetch(path,{method:'PATCH',body});
  return {
    get,post,patch,
    login:(correo,password)=>post('/auth/login',{correo,password}),
    verifyMfa:(mfaToken,codigo)=>post('/auth/mfa/verificar',{mfaToken,codigo}),
    recoverMfa:(mfaToken,codigo)=>post('/auth/mfa/recuperar',{mfaToken,codigo}),
    logout:()=>post('/auth/logout'),
    enroll:(estudianteId,grupoId,excepcion)=>post('/matriculas',{estudianteId:numericId(estudianteId),grupoId:numericId(grupoId),...(excepcion?{excepcion}:{})}),
    withdraw:(id,motivoRetiro)=>post(`/matriculas/${numericId(id)}/retirar`,{motivoRetiro}),
    saveAttendance:(sessionId,records)=>post(`/asistencia/sesion/${numericId(sessionId)}`,{registros:records.filter(x=>['Presente','Ausente'].includes(x.estado)).map(x=>({estudianteId:numericId(x.estudianteId),estado:x.estado}))}),
    saveEvaluation:(matriculaId,nivel,comentario)=>post('/evaluaciones',{matriculaId:numericId(matriculaId),nivel,comentario}),
    createReport:(formato,filtros,extra={})=>post(confirmed.reportJobs,{formato,filtros,...extra}),
    uploadBatch:(archivo,datos)=>{const fd=new FormData();Object.entries(datos).forEach(([k,v])=>fd.append(k,v));fd.append('archivo',archivo);return apiFetch('/migracion/staging',{method:'POST',body:fd,isFormData:true});},
    reconcileBatch:id=>post(`/migracion/conciliar/${encodeURIComponent(id)}`,{}),
  };
}
