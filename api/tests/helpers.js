import request from 'supertest';
import bcrypt from 'bcryptjs';
import { openDb } from '../src/db/index.js';
import { createApp } from '../src/app.js';

/** App de pruebas con base en memoria. `rutasExtra(app)` monta rutas solo de prueba. */
export function makeTestApp(opciones = {}) {
  const db = openDb(':memory:');
  const app = createApp(db, opciones);
  return { app, db };
}

let contador = 0;

/** Inserta un usuario directamente en la base. Devuelve { id, correo, clave, rol }. */
export function crearUsuario(db, { rol, correo, clave = 'Clave1234!', nombre, debeCambiarClave = 0, activo = 1 } = {}) {
  contador += 1;
  const mail = correo ?? `${rol}${contador}@prueba.test`;
  const hash = bcrypt.hashSync(clave, 4);
  const info = db
    .prepare('INSERT INTO usuarios (nombre,correo,clave_hash,rol,debe_cambiar_clave,activo) VALUES (?,?,?,?,?,?)')
    .run(nombre ?? `Usuario ${rol} ${contador}`, mail, hash, rol, debeCambiarClave, activo);
  return { id: Number(info.lastInsertRowid), correo: mail, clave, rol };
}

/** Crea un usuario con el rol dado, inicia sesión y devuelve un cliente autenticado. */
export async function agenteComo(app, db, rol, opciones = {}) {
  const usuario = crearUsuario(db, { rol, ...opciones });
  const res = await request(app).post('/api/auth/login').send({ correo: usuario.correo, clave: usuario.clave });
  if (res.status !== 200) throw new Error(`login de prueba falló: ${res.status} ${JSON.stringify(res.body)}`);
  const auth = { Authorization: `Bearer ${res.body.token}` };
  const conAuth = (metodo) => (url) => request(app)[metodo](url).set(auth);
  return {
    usuario,
    token: res.body.token,
    get: conAuth('get'),
    post: conAuth('post'),
    put: conAuth('put'),
    patch: conAuth('patch'),
    delete: conAuth('delete'),
  };
}
