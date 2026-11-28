import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { openDb } from '../src/db/index.js';
import { createApp } from '../src/app.js';
import { sembrar, USUARIOS_DEMO, CLAVE_DEMO } from '../src/db/seed.js';
import { aprobarSolicitud } from '../src/services/reservas.js';
import { ahoraLocal } from '../src/validators.js';

const cuenta = (db, tabla) => db.prepare(`SELECT COUNT(*) n FROM ${tabla}`).get().n;

describe('seed académico', () => {
  it('crea programas, grupos, educadores, estudiantes, asistencia y evaluaciones', () => {
    const db = openDb(':memory:');
    sembrar(db);
    expect(cuenta(db, 'programas')).toBe(7);
    expect(cuenta(db, 'grupos')).toBeGreaterThanOrEqual(12);
    expect(cuenta(db, 'educadores')).toBe(6);
    expect(cuenta(db, 'estudiantes')).toBeGreaterThanOrEqual(40);
    expect(cuenta(db, 'indicadores')).toBe(4);
    expect(cuenta(db, 'asistencias')).toBeGreaterThan(100);
    expect(cuenta(db, 'evaluaciones')).toBeGreaterThan(40);
  });

  it('los programas son los del caso de estudio', () => {
    const db = openDb(':memory:');
    sembrar(db);
    const nombres = db.prepare('SELECT nombre FROM programas ORDER BY nombre').all().map((p) => p.nombre);
    expect(nombres).toEqual(
      ['Banda Músico Marcial', 'Coros', 'Cuerdas Pulsadas', 'Cuerdas Sinfónicas', 'Danza', 'Laboratorio de Artes Visuales', 'Teatro'].sort(),
    );
  });

  it('ningún grupo supera su cupo y al menos uno está lleno (para demostrar el rechazo)', () => {
    const db = openDb(':memory:');
    sembrar(db);
    const filas = db
      .prepare("SELECT g.cupo, (SELECT COUNT(*) FROM matriculas m WHERE m.grupo_id=g.id AND m.estado='Activa') ocupado FROM grupos g")
      .all();
    expect(filas.every((f) => f.ocupado <= f.cupo)).toBe(true);
    expect(filas.some((f) => f.ocupado === f.cupo)).toBe(true);
  });

  it('hay al menos un usuario por rol y todos los usuarios demo pueden iniciar sesión', async () => {
    const db = openDb(':memory:');
    sembrar(db);
    const app = createApp(db);
    const roles = new Set(db.prepare('SELECT DISTINCT rol FROM usuarios').all().map((r) => r.rol));
    for (const rol of ['admin', 'administrativo', 'educador', 'estudiante', 'solicitante_escenario', 'resp_escenarios', 'solicitante_mantenimiento', 'resp_mantenimiento']) {
      expect(roles.has(rol), rol).toBe(true);
    }
    for (const u of USUARIOS_DEMO) {
      const res = await request(app).post('/api/auth/login').send({ correo: u.correo, clave: CLAVE_DEMO });
      expect(res.status, u.correo).toBe(200);
      expect(res.body.usuario.rol).toBe(u.rol);
      expect(res.body.usuario.debeCambiarClave).toBe(false);
    }
  });

  it('es idempotente: sembrar dos veces no duplica datos', () => {
    const db = openDb(':memory:');
    sembrar(db);
    const antes = ['usuarios', 'estudiantes', 'grupos', 'matriculas', 'asistencias'].map((t) => cuenta(db, t));
    sembrar(db);
    const despues = ['usuarios', 'estudiantes', 'grupos', 'matriculas', 'asistencias'].map((t) => cuenta(db, t));
    expect(despues).toEqual(antes);
  });

  it('sembrar dos veces no duplica escenarios, solicitudes ni mantenimientos', () => {
    const db = openDb(':memory:');
    sembrar(db);
    const tablas = ['escenarios', 'bienes', 'solicitudes_escenario', 'reservas', 'mantenimientos', 'mantenimiento_eventos'];
    const antes = tablas.map((t) => cuenta(db, t));
    sembrar(db);
    expect(tablas.map((t) => cuenta(db, t))).toEqual(antes);
  });

  it('los datos sembrados son ficticios: correos del dominio .test', () => {
    const db = openDb(':memory:');
    sembrar(db);
    expect(db.prepare("SELECT COUNT(*) n FROM usuarios WHERE correo NOT LIKE '%.test'").get().n).toBe(0);
  });
});

describe('seed de escenarios y mantenimiento', () => {
  const sembrada = () => {
    const db = openDb(':memory:');
    sembrar(db);
    return db;
  };

  it('crea los escenarios del Centro Cultural con capacidad y tarifa de referencia', () => {
    const db = sembrada();
    const nombres = db.prepare('SELECT nombre FROM escenarios').all().map((e) => e.nombre);
    expect(nombres.length).toBeGreaterThanOrEqual(6);
    for (const esperado of ['Auditorio Lucy Tejada', 'Teatro Municipal Santiago Londoño', 'Salón de la Ciudadanía', 'Expo-rampa']) {
      expect(nombres).toContain(esperado);
    }
    expect(db.prepare('SELECT COUNT(*) n FROM escenarios WHERE tarifa_referencia IS NOT NULL').get().n).toBeGreaterThan(0);
  });

  it('las solicitudes cubren varios estados y las fechas pendientes están en el futuro', () => {
    const db = sembrada();
    const estados = new Set(db.prepare('SELECT estado FROM solicitudes_escenario').all().map((s) => s.estado));
    for (const e of ['Pendiente', 'En revisión', 'Aprobada', 'Rechazada', 'Finalizada']) expect(estados.has(e), e).toBe(true);
    const futuras = db.prepare("SELECT COUNT(*) n FROM solicitudes_escenario WHERE estado IN ('Pendiente','En revisión','Aprobada') AND inicio >= ?").get(ahoraLocal()).n;
    expect(futuras).toBe(db.prepare("SELECT COUNT(*) n FROM solicitudes_escenario WHERE estado IN ('Pendiente','En revisión','Aprobada')").get().n);
  });

  it('no hay reservas aprobadas superpuestas y existe una solicitud pendiente cuya aprobación genera conflicto', () => {
    const db = sembrada();
    const solapadas = db
      .prepare("SELECT COUNT(*) n FROM reservas a JOIN reservas b ON a.escenario_id=b.escenario_id AND a.id<b.id AND a.estado='Aprobada' AND b.estado='Aprobada' AND a.inicio<b.fin AND a.fin>b.inicio")
      .get().n;
    expect(solapadas).toBe(0);
    const conflicto = db.prepare("SELECT id FROM solicitudes_escenario WHERE motivo LIKE '%Ensayo general%'").get();
    const resp = db.prepare("SELECT id FROM usuarios WHERE rol='resp_escenarios'").get();
    expect(() => aprobarSolicitud(db, conflicto.id, resp.id)).toThrow(/ya tiene una reserva aprobada/);
  });

  it('los mantenimientos cubren varios estados, tipos y tienen historial coherente', () => {
    const db = sembrada();
    const filas = db.prepare('SELECT estado, tipo FROM mantenimientos').all();
    expect(filas.length).toBeGreaterThanOrEqual(6);
    expect(new Set(filas.map((m) => m.estado)).size).toBeGreaterThanOrEqual(3);
    expect(new Set(filas.map((m) => m.tipo))).toEqual(new Set(['preventivo', 'correctivo']));
    // el último evento de cada solicitud coincide con su estado actual
    const incoherentes = db
      .prepare(`SELECT COUNT(*) n FROM mantenimientos m WHERE m.estado <>
                (SELECT estado FROM mantenimiento_eventos e WHERE e.mantenimiento_id = m.id ORDER BY e.id DESC LIMIT 1)`)
      .get().n;
    expect(incoherentes).toBe(0);
  });

  it('incluye tareas preventivas del manual de la Secretaría y una remisión a otra dependencia', () => {
    const db = sembrada();
    const textos = db.prepare('SELECT descripcion FROM mantenimientos').all().map((m) => m.descripcion.toLowerCase()).join(' | ');
    for (const palabra of ['ascensor', 'planta eléctrica', 'motobomba', 'alarma', 'sillería', 'luminarias']) expect(textos).toContain(palabra);
    expect(db.prepare("SELECT COUNT(*) n FROM mantenimientos WHERE remitido_a IS NOT NULL").get().n).toBeGreaterThanOrEqual(1);
  });
});
