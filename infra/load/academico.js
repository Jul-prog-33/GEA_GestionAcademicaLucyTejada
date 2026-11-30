import http from 'k6/http';
import { check, sleep } from 'k6';

const base = __ENV.BASE_URL || 'http://127.0.0.1:8080';
export const options = {
  scenarios: {
    usuarios_academicos: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '35s', target: 200 },
        { duration: '25s', target: 200 },
        { duration: '5s', target: 0 }
      ],
      gracefulRampDown: '10s'
    }
  },
  thresholds: {
    http_req_duration: ['p(95)<4000'],
    'http_req_duration{operacion:login}': ['p(95)<4000'],
    http_req_failed: ['rate<0.01'],
    checks: ['rate>0.99']
  }
};

let token, estudianteId, intentoInicio;
export default function () {
  if (!intentoInicio) {
    intentoInicio = true;
    const entrada = http.post(base + '/api/auth/login', JSON.stringify({
      correo: 'carga-' + __VU + '@ejemplo.test', password: 'CargaAcademica123!'
    }), { headers: { 'Content-Type': 'application/json' }, tags: { operacion: 'login' }, timeout: '10s' });
    if (!check(entrada, { 'sesión iniciada': r => r.status === 200 && Boolean(r.json('token')) })) return;
    token = entrada.json('token');
    const propios = http.get(base + '/api/mi/estudiantes', { headers: { Authorization: 'Bearer ' + token } });
    if (!check(propios, { 'estudiante vinculado': r => r.status === 200 && Boolean(r.json('0.id')) })) return;
    estudianteId = propios.json('0.id');
  }
  if (token && estudianteId) {
    const cabeceras = { headers: { Authorization: 'Bearer ' + token }, timeout: '10s' };
    const [oferta, progreso] = http.batch([
      ['GET', base + '/api/grupos', null, cabeceras],
      ['GET', base + '/api/mi/hoja-vida/' + estudianteId, null, cabeceras]
    ]);
    check(oferta, { 'consulta de horarios': r => r.status === 200 });
    check(progreso, { 'consulta de matrícula y evaluación': r =>
      r.status === 200 && r.json('matriculas').length > 0 && r.json('evaluaciones').length > 0 });
  }
  sleep(1);
}
