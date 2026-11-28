import { ahoraLocal } from '../../validators.js';

const NOMBRES = ['Valentina', 'Santiago', 'Mariana', 'Mateo', 'Isabella', 'Samuel', 'Camila', 'Sebastián', 'Daniela', 'Nicolás',
  'Sofía', 'Juan David', 'Laura', 'Andrés', 'Paula', 'Felipe', 'Natalia', 'Daniel', 'Juliana', 'Alejandro'];
const APELLIDOS = ['Gómez', 'Rodríguez', 'Martínez', 'López', 'Hernández', 'García', 'Ramírez', 'Torres', 'Díaz', 'Vargas',
  'Castro', 'Ortiz', 'Rojas', 'Morales', 'Jiménez', 'Cardona', 'Ospina', 'Giraldo', 'Zapata', 'Marín'];
const BARRIOS = ['Cuba', 'Centro', 'Álamos', 'Boston', 'Villavicencio', 'Pinares', 'Ormaza', 'Kennedy', 'Los Alpes', 'Centenario'];
const EDUCADORES = [
  // El educador i atiende el programa i (y el programa 7 vuelve al primero): Danza y Artes Visuales.
  ['Carlos Andrés Ríos', 'educador@lucytejada.test', 'Danza y Artes Visuales'],
  ['Marcela Quintero', 'educador2@lucytejada.test', 'Teatro'],
  ['Hernán Duque', 'educador3@lucytejada.test', 'Cuerdas Pulsadas'],
  ['Luz Adriana Pineda', 'educador4@lucytejada.test', 'Cuerdas Sinfónicas'],
  ['Jhon Fredy Salazar', 'educador5@lucytejada.test', 'Banda Músico Marcial'],
  ['Diana Patricia Arias', 'educador6@lucytejada.test', 'Coros y Canto'],
];
// [programa, descripción, [grupos: nombre, horario, salón]]
const PROGRAMAS = [
  ['Danza', 'Danza folclórica y contemporánea', [['Danza Infantil', 'Mar y Jue 3:00-5:00 pm', 'Salón de Danza 1'], ['Danza Juvenil', 'Lun y Mié 5:00-7:00 pm', 'Salón de Danza 2']]],
  ['Teatro', 'Formación en actuación y puesta en escena', [['Teatro Iniciación', 'Lun y Mié 3:00-5:00 pm', 'Sala de Teatro'], ['Teatro Avanzado', 'Vie 2:00-6:00 pm', 'Sala de Teatro']]],
  ['Cuerdas Pulsadas', 'Tiple, guitarra y bandola', [['Cuerdas Pulsadas A', 'Sáb 8:00-10:00 am', 'Salón 4'], ['Cuerdas Pulsadas B', 'Sáb 10:00-12:00 m', 'Salón 4']]],
  ['Cuerdas Sinfónicas', 'Violín, viola, violonchelo y contrabajo', [['Cuerdas Sinfónicas Inicial', 'Mar y Jue 4:00-6:00 pm', 'Salón 5'], ['Cuerdas Sinfónicas Avanzado', 'Sáb 2:00-5:00 pm', 'Salón 5']]],
  ['Banda Músico Marcial', 'Banda de vientos y percusión', [['Banda Marcial', 'Sáb 9:00 am-12:00 m', 'Auditorio Lucy Tejada']]],
  ['Coros', 'Técnica vocal y repertorio coral', [['Coro Infantil', 'Mié 3:00-5:00 pm', 'Salón 2'], ['Coro Juvenil', 'Vie 5:00-7:00 pm', 'Salón 2']]],
  ['Laboratorio de Artes Visuales', 'Dibujo, pintura y expresión plástica', [['Laboratorio de Artes Visuales', 'Jue 4:00-6:30 pm', 'Taller de Artes']]],
];
const INDICADORES = ['Compromiso', 'Técnica', 'Participación', 'Progreso'];
const VALORACIONES = ['Inicial', 'En proceso', 'En proceso', 'Logrado', 'Logrado', 'Destacado'];
const CANTIDAD_ESTUDIANTES = 40;
const SEMANAS = 6;

function generador(semilla) {
  let s = semilla;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

const dos = (n) => String(n).padStart(2, '0');
function fechaHaceDias(dias) {
  const d = new Date();
  d.setDate(d.getDate() - dias);
  return ahoraLocal(d).slice(0, 10);
}

/** Crea programas, grupos, educadores, estudiantes, matrículas, asistencia y evaluaciones ficticias. */
export function sembrarAcademico(db, { hash }) {
  const rnd = generador(42);
  const usuario = db.prepare('INSERT INTO usuarios (nombre,correo,clave_hash,rol,telefono,debe_cambiar_clave) VALUES (?,?,?,?,?,0)');

  const educadorIds = EDUCADORES.map(([nombre, correo, especialidad], i) => {
    const id = Number(usuario.run(nombre, correo, hash, 'educador', `31000000${i}0`).lastInsertRowid);
    db.prepare('INSERT INTO educadores (usuario_id, especialidad, telefono) VALUES (?,?,?)').run(id, especialidad, `31000000${i}0`);
    return id;
  });

  const grupos = [];
  PROGRAMAS.forEach(([nombre, descripcion, gs], indice) => {
    const programaId = Number(db.prepare('INSERT INTO programas (nombre, descripcion) VALUES (?,?)').run(nombre, descripcion).lastInsertRowid);
    const educadorId = educadorIds[indice % educadorIds.length];
    gs.forEach(([gNombre, horario, salon]) => grupos.push({ programaId, educadorId, nombre: gNombre, horario, salon, miembros: [] }));
  });

  // Estudiantes y reparto en grupos (todos en uno; cada quinto en un segundo grupo).
  const estudiantes = [];
  for (let i = 0; i < CANTIDAD_ESTUDIANTES; i += 1) {
    const nombre = `${NOMBRES[i % 20]} ${APELLIDOS[(i * 3) % 20]} ${APELLIDOS[(i * 7 + 1 + Math.floor(i / 20) * 3) % 20]}`;
    const correo = i === 0 ? 'estudiante@lucytejada.test' : `est${String(i).padStart(2, '0')}@lucytejada.test`;
    const id = Number(usuario.run(nombre, correo, hash, 'estudiante', `32000${String(i).padStart(5, '0')}`).lastInsertRowid);
    const ciudad = i % 9 === 0 ? 'Santa Rosa de Cabal' : i % 6 === 0 ? 'Dosquebradas' : 'Pereira';
    db.prepare(
      `INSERT INTO estudiantes (usuario_id, documento, fecha_nacimiento, genero, telefono, direccion, barrio, ciudad_origen)
       VALUES (?,?,?,?,?,?,?,?)`,
    ).run(
      id, `1088${300000 + i}`, `${2000 + (i % 18)}-${dos(1 + (i % 12))}-${dos(1 + (i % 27))}`, i % 2 ? 'Femenino' : 'Masculino',
      `32000${String(i).padStart(5, '0')}`, `Carrera ${5 + (i % 12)} # ${10 + i}-${20 + (i % 30)}`, BARRIOS[(i * 7) % 10], ciudad,
    );
    estudiantes.push(id);
    grupos[i % grupos.length].miembros.push(id);
    if (i % 5 === 0) grupos[(i + 3) % grupos.length].miembros.push(id);
  }

  // Grupos con educador (por programa) y cupo: el primero queda lleno para demostrar el rechazo.
  const insertGrupo = db.prepare('INSERT INTO grupos (programa_id,nombre,educador_id,cupo,horario,salon,periodo) VALUES (?,?,?,?,?,?,?)');
  grupos.forEach((g, i) => {
    const cupo = i === 0 ? g.miembros.length : g.miembros.length + 3 + (i % 3);
    g.id = Number(insertGrupo.run(g.programaId, g.nombre, g.educadorId, cupo, g.horario, g.salon, '2026-2').lastInsertRowid);
  });

  // Matrículas; en tres grupos se retira al último estudiante (para el dashboard de deserción).
  const insMat = db.prepare('INSERT INTO matriculas (estudiante_id, grupo_id, fecha, estado) VALUES (?,?,?,?)');
  grupos.forEach((g, i) => {
    g.matriculas = g.miembros.map((estId, k) => {
      const retirada = [5, 6, 7].includes(i) && k === g.miembros.length - 1;
      const id = Number(insMat.run(estId, g.id, fechaHaceDias(60), retirada ? 'Retirada' : 'Activa').lastInsertRowid);
      return { id, estId, retirada };
    });
  });

  // Asistencia semanal de las últimas semanas; los retirados dejan de asistir tras 3 semanas.
  const insAsis = db.prepare('INSERT INTO asistencias (grupo_id, estudiante_id, fecha, estado) VALUES (?,?,?,?)');
  grupos.forEach((g) => {
    for (let semana = SEMANAS; semana >= 1; semana -= 1) {
      const fecha = fechaHaceDias(semana * 7);
      g.matriculas.forEach((m) => {
        if (m.retirada && semana < SEMANAS - 2) return;
        const r = rnd();
        insAsis.run(g.id, m.estId, fecha, r < 0.8 ? 'presente' : r < 0.92 ? 'ausente' : 'excusa');
      });
    }
  });

  // Indicadores y evaluaciones cualitativas de las matrículas activas.
  const indicadorIds = INDICADORES.map((n) => Number(db.prepare('INSERT INTO indicadores (nombre) VALUES (?)').run(n).lastInsertRowid));
  const insEval = db.prepare('INSERT INTO evaluaciones (matricula_id, indicador_id, valoracion, comentario, fecha, educador_id) VALUES (?,?,?,?,?,?)');
  grupos.forEach((g) => {
    g.matriculas.filter((m) => !m.retirada).forEach((m, k) => {
      [0, 1].forEach((j) => {
        const indicador = indicadorIds[(k + j) % indicadorIds.length];
        insEval.run(m.id, indicador, VALORACIONES[Math.floor(rnd() * VALORACIONES.length)], j === 0 ? 'Avance constante durante el periodo.' : null, fechaHaceDias(7 * (j + 1)), g.educadorId);
      });
    });
  });
  return { educadorIds, estudiantes, grupos };
}
