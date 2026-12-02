import http from 'k6/http';
import exec from 'k6/execution';
import { check, sleep } from 'k6';
import { Counter, Trend } from 'k6/metrics';

const base=__ENV.BASE_URL || 'http://127.0.0.1:8080';
const cuposOcupados=new Counter('matriculas_confirmadas');
const cuposDenegados=new Counter('matriculas_sin_cupo');
const informeCompleto=new Trend('reporte_completo_ms',true);
const informes=new Counter('reportes_descargados');
export const options={
  summaryTrendStats:['avg','med','p(95)','max','count'],
  scenarios:{ usuarios_academicos:{ executor:'ramping-vus',startVUs:0,stages:[
    { duration:'35s',target:200 },{ duration:'25s',target:200 },{ duration:'5s',target:0 }
  ],gracefulRampDown:'10s' }},
  thresholds:{
    http_req_duration:['p(95)<4000'],
    'http_req_duration{operacion:login}':['p(95)<4000'],
    'http_req_duration{operacion:dashboard}':['p(95)<4000'],
    'http_req_duration{operacion:matricula}':['p(95)<4000'],
    'http_req_duration{operacion:reporte_solicitud}':['p(95)<4000'],
    'http_req_duration{operacion:reporte_descarga}':['p(95)<4000'],
    reporte_completo_ms:['p(95)<4000'],
    matriculas_confirmadas:['count==10'],matriculas_sin_cupo:['count==10'],reportes_descargados:['count==4'],
    http_req_failed:['rate<0.01'],checks:['rate>0.99']
  }
};

function params(token,operacion) {
  return { headers:{ 'Content-Type':'application/json',...(token?{ Authorization:'Bearer '+token }:{}) },
    tags:{ operacion },timeout:'10s' };
}
function login(correo,password) {
  return http.post(base+'/api/auth/login',JSON.stringify({correo,password}),params(null,'login'));
}
export function setup() {
  const r=login('direccion@lucytejada.gov.co','LucyTejada2026*');
  if (r.status!==200 || !r.json('token')) throw new Error('Falta la cuenta ficticia de dirección');
  const educador=login('educador.teatro@lucytejada.gov.co','LucyTejada2026*');
  if (educador.status!==200 || !educador.json('token')) throw new Error('Falta la cuenta ficticia de teatro');
  const tokenEducador=educador.json('token');
  const grupos=http.get(base+'/api/grupos?buscar=CARGA-GEA',params(tokenEducador,'grupo_reporte'));
  const grupo=grupos.status===200 && grupos.json().find(g=>g.codigo==='CARGA-GEA');
  if (!grupo) throw new Error('Falta el grupo de carga asignado al educador');
  return { direccion:r.json('token'), educador:tokenEducador, grupoReporte:grupo.id };
}

let token,id,grupoCupo,matriculo=false,reporteSolicitado=false;
export default function({ direccion, educador, grupoReporte }) {
  const vu=exec.vu.idInTest;
  if (!token) {
    const r=login('carga-'+vu+'@ejemplo.test','CargaAcademica123!');
    if (!check(r,{ 'sesión iniciada':x=>x.status===200 && Boolean(x.json('token')) })) { sleep(1); return; }
    token=r.json('token');
    const perfil=http.get(base+'/api/mi/estudiantes',params(token,'estudiante'));
    if (!check(perfil,{ 'estudiante vinculado':x=>x.status===200 && Boolean(x.json('0.id')) })) return;
    id=perfil.json('0.id');
  }
  const [oferta,progreso]=http.batch([
    ['GET',base+'/api/grupos',null,params(token,'oferta')],
    ['GET',base+'/api/mi/hoja-vida/'+id,null,params(token,'historia')]
  ]);
  check(oferta,{ 'consulta de horarios':r=>r.status===200 });
  check(progreso,{ 'consulta de historia académica':r=>r.status===200 && Array.isArray(r.json('matriculas'))
    && (vu>180 || (r.json('matriculas').length>0 && r.json('evaluaciones').length>0)) });
  const meseta=exec.instance.currentTestRunDuration>=37000;
  if (vu>180 && meseta && !matriculo && oferta.status===200) {
    matriculo=true;
    grupoCupo=oferta.json().find(g=>g.codigo==='CARGA-CUPO')?.id;
    const r=http.post(base+'/api/matriculas',JSON.stringify({ estudianteId:id,grupoId:grupoCupo }),
      { ...params(token,'matricula'),responseCallback:http.expectedStatuses(201,409) });
    const lleno=r.status===409 && r.json('code')==='SIN_CUPOS';
    check(r,{ 'matrícula confirmada o cupo agotado':x=>x.status===201 || lleno });
    if (r.status===201) cuposOcupados.add(1);
    if (lleno) cuposDenegados.add(1);
  }
  if (vu<=20) {
    const r=http.get(base+'/api/dashboard',params(direccion,'dashboard'));
    check(r,{ 'dashboard con historial':x=>x.status===200 && x.json('matricula.total_matriculas')>=980 });
  }
  if (vu<=4 && meseta && !reporteSolicitado) {
    reporteSolicitado=true;
    const start=Date.now();
    const formatos=['csv','xlsx','pdf','csv'];
    const detallado=vu%2===0;
    const solicitante=detallado ? educador : direccion;
    const tipo=detallado ? 'detallado' : 'agregado';
    const filtros=detallado ? { grupoId:grupoReporte } : {};
    const r=http.post(base+'/api/reportes/trabajos',
      JSON.stringify({ formato:formatos[vu-1],tipo,filtros }),params(solicitante,'reporte_solicitud'));
    if (!check(r,{ 'exportación encolada':x=>x.status===202 && Boolean(x.json('id')) })) return;
    const ruta=base+'/api/reportes/trabajos/'+r.json('id');
    let listo=false;
    for (let i=0;i<40;i++) {
      const estado=http.get(ruta,params(solicitante,'reporte_estado'));
      if (estado.status!==200 || estado.json('estado')==='fallido') break;
      if (estado.json('estado')==='listo') {
        informeCompleto.add(Date.now()-start);
        const descarga=http.get(ruta+'/archivo',params(solicitante,'reporte_descarga'));
        listo=check(descarga,{ 'archivo descargado':x=>x.status===200 && x.body.length>0 });
        if (listo) informes.add(1);
        break;
      }
      sleep(0.25);
    }
    check(listo,{ 'exportación disponible':x=>x===true });
  }
  sleep(1);
}
