import { db } from './index.js';
import { hashPassword } from '../services/passwords.js';
import { generarSecretoMFA } from '../services/mfa.js';

export const PROGRAMAS_OFICIALES = [
  { codigo: 'ART-VIS', nombre: 'Laboratorio de Artes Visuales', descripcion: 'Formación en dibujo, pintura, escultura y técnicas plásticas.' },
  { codigo: 'DANZA', nombre: 'Danza', descripcion: 'Formación en danza folclórica, contemporánea y expresión corporal.' },
  { codigo: 'TEATRO', nombre: 'Teatro', descripcion: 'Formación actoral, dramaturgia y puesta en escena.' },
  { codigo: 'CUE-PUL', nombre: 'Cuerdas Pulsadas', descripcion: 'Interpretación de guitarra, tiple, bandola y requinto.' },
  { codigo: 'CUE-SIN', nombre: 'Cuerdas Sinfónicas', descripcion: 'Formación en violín, viola, violonchelo y contrabajo.' },
  { codigo: 'BAN-MAR', nombre: 'Banda Músico Marcial', descripcion: 'Vientos, percusión marcial y ensamble de banda.' },
  { codigo: 'COROS', nombre: 'Coros', descripcion: 'Técnica vocal y práctica coral infantil, juvenil y adultos.' }
];

export function ejecutarSeed(conexion = db) {
  const tx = conexion.transaction(() => {
    conexion.prepare(`
      INSERT OR IGNORE INTO politicas_privacidad (version, titulo, contenido_html, vigente)
      VALUES (?, ?, ?, 1)
    `).run(
      'v1.0-2026',
      'Política de Tratamiento de Datos Personales - Alcaldía de Pereira (Ley 1581 de 2012)',
      '<p>En cumplimiento de la Ley 1581 de 2012 y el Decreto 1377 de 2013, la Alcaldía de Pereira y el Centro Cultural Lucy Tejada informan que los datos personales recolectados se destinan exclusivamente a la gestión académica de los programas de formación artística. El tratamiento de datos de menores de edad cuenta con autorización expresa de su representante legal o acudiente.</p>'
    );

    const insProg = conexion.prepare(`
      INSERT OR IGNORE INTO programas (codigo, nombre, descripcion, activo)
      VALUES (?, ?, ?, 1)
    `);
    for (const p of PROGRAMAS_OFICIALES) {
      insProg.run(p.codigo, p.nombre, p.descripcion);
    }

    conexion.prepare(`
      INSERT OR IGNORE INTO periodos (nombre, fecha_inicio, fecha_fin, vigente, max_ausencias_perdida_cupo)
      VALUES ('2026-1', '2026-02-01', '2026-06-30', 0, 3),
             ('2026-2', '2026-08-01', '2026-12-15', 1, 3)
    `).run();

    const claveDemo = hashPassword('LucyTejada2026*');
    const secretoTI = process.env.SEED_MFA_TI || 'JBSWY3DPEHPK3PXP';
    const secretoAdmin = process.env.SEED_MFA_ADMIN || 'JBSWY3DPEHPK3PXQ';

    const insUser = conexion.prepare(`
      INSERT OR IGNORE INTO usuarios (correo, password_hash, rol, nombres, apellidos, activo, debe_cambiar_clave, mfa_habilitado, mfa_secreto)
      VALUES (?, ?, ?, ?, ?, 1, 0, ?, ?)
    `);

    insUser.run('ti@lucytejada.gov.co', claveDemo, 'ti', 'Carlos', 'Mendoza', 1, secretoTI);
    insUser.run('admin@lucytejada.gov.co', claveDemo, 'administrativo', 'Laura', 'Gómez', 1, secretoAdmin);
    insUser.run('direccion@lucytejada.gov.co', claveDemo, 'direccion', 'Martha', 'Salazar', 0, null);
    insUser.run('educador.danza@lucytejada.gov.co', claveDemo, 'educador', 'Andrés', 'Ríos', 0, null);
    insUser.run('educador.teatro@lucytejada.gov.co', claveDemo, 'educador', 'Diana', 'Castaño', 0, null);
    insUser.run('acudiente@ejemplo.com', claveDemo, 'acudiente', 'Patricia', 'Londoño', 0, null);
    insUser.run('estudiante.adulto@ejemplo.com', claveDemo, 'estudiante', 'Mateo', 'Ospina', 0, null);

    const uAcudiente = conexion.prepare('SELECT id FROM usuarios WHERE correo = ?').get('acudiente@ejemplo.com');
    const uAdulto = conexion.prepare('SELECT id FROM usuarios WHERE correo = ?').get('estudiante.adulto@ejemplo.com');
    const uEduDanza = conexion.prepare('SELECT id FROM usuarios WHERE correo = ?').get('educador.danza@lucytejada.gov.co');
    const uEduTeatro = conexion.prepare('SELECT id FROM usuarios WHERE correo = ?').get('educador.teatro@lucytejada.gov.co');

    conexion.prepare(`
      INSERT OR IGNORE INTO acudientes (usuario_id, tipo_doc, numero_doc, telefono, direccion, barrio_zona, ciudad_origen, acepto_privacidad_version)
      VALUES (?, 'CC', '42100200', '3105550101', 'Cra 7 # 18-20', 'Centro', 'Pereira', 'v1.0-2026')
    `).run(uAcudiente.id);

    const acudiente = conexion.prepare('SELECT id FROM acudientes WHERE usuario_id = ?').get(uAcudiente.id);

    conexion.prepare(`
      INSERT OR IGNORE INTO estudiantes (usuario_id, acudiente_id, tipo_doc, numero_doc, nombres, apellidos, fecha_nacimiento, genero, telefono, direccion, barrio_zona, ciudad_origen, acepto_privacidad_version)
      VALUES (?, NULL, 'CC', '1088300400', 'Mateo', 'Ospina', '2001-05-14', 'Masculino', '3125550202', 'Calle 20 # 5-10', 'Cuba', 'Pereira', 'v1.0-2026'),
             (NULL, ?, 'TI', '1088900100', 'Sofía', 'Londoño', '2014-09-22', 'Femenino', NULL, 'Cra 7 # 18-20', 'Centro', 'Pereira', 'v1.0-2026')
    `).run(uAdulto.id, acudiente.id);

    const periodo = conexion.prepare('SELECT id FROM periodos WHERE vigente = 1').get();
    const progDanza = conexion.prepare('SELECT id FROM programas WHERE codigo = ?').get('DANZA');
    const progTeatro = conexion.prepare('SELECT id FROM programas WHERE codigo = ?').get('TEATRO');

    conexion.prepare(`
      INSERT OR IGNORE INTO grupos (programa_id, periodo_id, educador_id, codigo, salon, horario_texto, edad_minima, edad_maxima, cupos, cupos_ocupados, activo)
      VALUES (?, ?, ?, 'DAN-2026-2-INF', 'Salón 301 - Danza', 'Martes y Jueves 15:00-17:00', 8, 15, 20, 0, 1),
             (?, ?, ?, 'TEA-2026-2-ADU', 'Salón 402 - Teatro', 'Miércoles y Viernes 18:00-20:00', 18, 60, 15, 0, 1)
    `).run(progDanza.id, periodo.id, uEduDanza.id, progTeatro.id, periodo.id, uEduTeatro.id);

    return { secretoTI, secretoAdmin };
  });

  return tx();
}

if (process.argv[1] && process.argv[1].endsWith('seed.js')) {
  const res = ejecutarSeed();
  console.log('Seed GEA completado.', res);
}