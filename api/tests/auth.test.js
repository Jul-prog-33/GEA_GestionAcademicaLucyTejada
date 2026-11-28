import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { makeTestApp, crearUsuario, agenteComo } from './helpers.js';
import { requireAuth, requireRole, firmarToken } from '../src/middleware/auth.js';
import { validarPolitica, generarClaveTemporal, hashPassword, verifyPassword } from '../src/services/passwords.js';

function appConRutasDemo() {
  return makeTestApp({
    rutasExtra(app) {
      app.get('/api/demo/protegida', requireAuth(), (req, res) => res.json({ id: req.user.id }));
      app.get('/api/demo/solo-admin', requireAuth(), requireRole('admin'), (_req, res) => res.json({ ok: true }));
    },
  });
}

describe('política de contraseñas', () => {
  it('rechaza claves débiles y acepta una válida', () => {
    expect(validarPolitica('abc')).not.toBeNull();
    expect(validarPolitica('abcdefgh1!')).not.toBeNull(); // sin mayúscula
    expect(validarPolitica('Abcdefgh!')).not.toBeNull(); // sin número
    expect(validarPolitica('Abcdefg12')).not.toBeNull(); // sin carácter especial
    expect(validarPolitica('Abcdef1!')).toBeNull();
  });

  it('generarClaveTemporal cumple siempre la política', () => {
    for (let i = 0; i < 30; i += 1) expect(validarPolitica(generarClaveTemporal())).toBeNull();
  });

  it('hashPassword no guarda texto plano y verifyPassword lo reconoce', async () => {
    const h = await hashPassword('Abcdef1!');
    expect(h).not.toContain('Abcdef1!');
    expect(await verifyPassword('Abcdef1!', h)).toBe(true);
    expect(await verifyPassword('otra', h)).toBe(false);
  });
});

describe('POST /api/auth/login', () => {
  it('devuelve token y usuario con credenciales correctas y audita el acceso', async () => {
    const { app, db } = makeTestApp();
    const u = crearUsuario(db, { rol: 'educador' });
    const res = await request(app).post('/api/auth/login').send({ correo: u.correo, clave: u.clave });
    expect(res.status).toBe(200);
    expect(res.body.token).toBeTruthy();
    expect(res.body.usuario).toMatchObject({ id: u.id, rol: 'educador', debeCambiarClave: false });
    expect(res.body.usuario.clave_hash).toBeUndefined();
    expect(db.prepare("SELECT COUNT(*) n FROM auditoria WHERE accion='login_exitoso' AND usuario_id=?").get(u.id).n).toBe(1);
  });

  it('clave errónea → 401 y queda auditoría login_fallido', async () => {
    const { app, db } = makeTestApp();
    const u = crearUsuario(db, { rol: 'educador' });
    const res = await request(app).post('/api/auth/login').send({ correo: u.correo, clave: 'incorrecta' });
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('CREDENCIALES');
    expect(db.prepare("SELECT COUNT(*) n FROM auditoria WHERE accion='login_fallido'").get().n).toBe(1);
  });

  it('correo inexistente → 401 con el mismo mensaje y auditoría', async () => {
    const { app, db } = makeTestApp();
    const res = await request(app).post('/api/auth/login').send({ correo: 'nadie@x.test', clave: 'Abcdef1!' });
    expect(res.status).toBe(401);
    expect(db.prepare("SELECT COUNT(*) n FROM auditoria WHERE accion='login_fallido'").get().n).toBe(1);
  });

  it('usuario inactivo no puede iniciar sesión', async () => {
    const { app, db } = makeTestApp();
    const u = crearUsuario(db, { rol: 'educador', activo: 0 });
    const res = await request(app).post('/api/auth/login').send({ correo: u.correo, clave: u.clave });
    expect(res.status).toBe(401);
  });

  it('cuerpo sin correo o clave → 400', async () => {
    const { app } = makeTestApp();
    const res = await request(app).post('/api/auth/login').send({ correo: 'a@b.test' });
    expect(res.status).toBe(400);
  });
});

describe('middleware de autenticación y roles', () => {
  it('sin token → 401', async () => {
    const { app } = appConRutasDemo();
    const res = await request(app).get('/api/demo/protegida');
    expect(res.status).toBe(401);
  });

  it('token inválido → 401', async () => {
    const { app } = appConRutasDemo();
    const res = await request(app).get('/api/demo/protegida').set('Authorization', 'Bearer basura');
    expect(res.status).toBe(401);
  });

  it('token vencido → 401', async () => {
    const { app, db } = appConRutasDemo();
    const u = crearUsuario(db, { rol: 'admin' });
    const vencido = firmarToken({ id: u.id, rol: 'admin' }, { expiresIn: -10 });
    const res = await request(app).get('/api/demo/protegida').set('Authorization', `Bearer ${vencido}`);
    expect(res.status).toBe(401);
  });

  it('rol equivocado → 403 y rol correcto → 200', async () => {
    const { app, db } = appConRutasDemo();
    const educador = await agenteComo(app, db, 'educador');
    const admin = await agenteComo(app, db, 'admin');
    expect((await educador.get('/api/demo/solo-admin')).status).toBe(403);
    expect((await admin.get('/api/demo/solo-admin')).status).toBe(200);
  });

  it('un usuario desactivado después de iniciar sesión pierde el acceso', async () => {
    const { app, db } = appConRutasDemo();
    const ag = await agenteComo(app, db, 'admin');
    db.prepare('UPDATE usuarios SET activo=0 WHERE id=?').run(ag.usuario.id);
    expect((await ag.get('/api/demo/protegida')).status).toBe(401);
  });

  it('con clave temporal pendiente solo se permite cambiarla', async () => {
    const { app, db } = appConRutasDemo();
    const ag = await agenteComo(app, db, 'educador', { debeCambiarClave: 1 });
    const bloqueada = await ag.get('/api/demo/protegida');
    expect(bloqueada.status).toBe(403);
    expect(bloqueada.body.error.code).toBe('CAMBIO_CLAVE_REQUERIDO');
    expect((await ag.get('/api/auth/yo')).status).toBe(200);
  });
});

describe('POST /api/auth/cambiar-clave', () => {
  it('clave nueva débil → 400', async () => {
    const { app, db } = makeTestApp();
    const ag = await agenteComo(app, db, 'estudiante');
    const res = await ag.post('/api/auth/cambiar-clave').send({ claveActual: ag.usuario.clave, claveNueva: 'abc' });
    expect(res.status).toBe(400);
  });

  it('clave actual incorrecta → 403 (no 401, para no cerrar la sesión del usuario)', async () => {
    const { app, db } = makeTestApp();
    const ag = await agenteComo(app, db, 'estudiante');
    const res = await ag.post('/api/auth/cambiar-clave').send({ claveActual: 'mal', claveNueva: 'Nueva123!' });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('CLAVE_ACTUAL_INCORRECTA');
  });

  it('clave válida quita la marca de clave temporal y permite iniciar sesión con la nueva', async () => {
    const { app, db } = makeTestApp();
    const ag = await agenteComo(app, db, 'estudiante', { debeCambiarClave: 1 });
    const res = await ag.post('/api/auth/cambiar-clave').send({ claveActual: ag.usuario.clave, claveNueva: 'Nueva123!' });
    expect(res.status).toBe(200);
    expect(db.prepare('SELECT debe_cambiar_clave d FROM usuarios WHERE id=?').get(ag.usuario.id).d).toBe(0);
    const login = await request(app).post('/api/auth/login').send({ correo: ag.usuario.correo, clave: 'Nueva123!' });
    expect(login.status).toBe(200);
    expect(login.body.usuario.debeCambiarClave).toBe(false);
  });
});

describe('GET /api/auth/yo', () => {
  it('devuelve el usuario autenticado', async () => {
    const { app, db } = makeTestApp();
    const ag = await agenteComo(app, db, 'educador');
    const res = await ag.get('/api/auth/yo');
    expect(res.status).toBe(200);
    expect(res.body.usuario).toMatchObject({ id: ag.usuario.id, rol: 'educador' });
  });
});
