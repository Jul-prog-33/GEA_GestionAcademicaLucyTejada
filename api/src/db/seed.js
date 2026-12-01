import { db, crearConexion, conConexion } from './index.js';
import { protegerMfa } from '../services/credenciales.js';
import { hashPassword } from '../services/passwords.js';

export const PROGRAMAS_OFICIALES = [
  { codigo: 'ART-VIS', nombre: 'Laboratorio de Artes Visuales', descripcion: 'Formación en dibujo, pintura, escultura y técnicas plásticas.' },
  { codigo: 'DANZA', nombre: 'Danza', descripcion: 'Formación en danza folclórica, contemporánea y expresión corporal.' },
  { codigo: 'TEATRO', nombre: 'Teatro', descripcion: 'Formación actoral, dramaturgia y puesta en escena.' },
  { codigo: 'CUE-PUL', nombre: 'Cuerdas Pulsadas', descripcion: 'Interpretación de guitarra, tiple, bandola y requinto.' },
  { codigo: 'CUE-SIN', nombre: 'Cuerdas Sinfónicas', descripcion: 'Formación en violín, viola, violonchelo y contrabajo.' },
  { codigo: 'BAN-MAR', nombre: 'Banda Músico Marcial', descripcion: 'Vientos, percusión marcial y ensamble de banda.' },
  { codigo: 'COROS', nombre: 'Coros', descripcion: 'Técnica vocal y práctica coral infantil, juvenil y adultos.' }
];

export async function ejecutarSeed(conexion = db) {
  if (process.env.NODE_ENV === 'production') throw new Error('Demo seed cannot run in production');
  return conexion.transaction(async () => {
    await conexion.run(`
      INSERT INTO politicas_privacidad (version, titulo, contenido_html, vigente)
      VALUES ($1, $2, $3, 1)
     ON CONFLICT DO NOTHING`, 'v1.0-2026',
      'Política de Tratamiento de Datos Personales - Alcaldía de Pereira (Ley 1581 de 2012)',
      '<p>En cumplimiento de la Ley 1581 de 2012 y el Decreto 1377 de 2013, la Alcaldía de Pereira y el Centro Cultural Lucy Tejada informan que los datos personales recolectados se destinan exclusivamente a la gestión académica de los programas de formación artística. El tratamiento de datos de menores de edad cuenta con autorización expresa de su representante legal o acudiente.</p>'
    );


    for (const p of PROGRAMAS_OFICIALES) {
      await conexion.run(`
      INSERT INTO programas (codigo, nombre, descripcion, activo)
      VALUES ($1, $2, $3, 1)
     ON CONFLICT DO NOTHING`, p.codigo, p.nombre, p.descripcion);
    }

    await conexion.run(`
      INSERT INTO periodos (nombre, fecha_inicio, fecha_fin, vigente, estado, max_ausencias_perdida_cupo, matricula_inicio, matricula_fin)
      VALUES ('2026-1', '2026-02-01', '2026-06-30', 0, 'closed', 3, '2026-02-01', '2026-06-30'),
             ('2026-2', '2026-08-01', '2026-12-15', 1, 'active', 3, '2026-08-01', '2026-12-15')
     ON CONFLICT DO NOTHING`);

    const secretoJwt = process.env.JWT_SECRET;
    if (Buffer.byteLength(secretoJwt ?? '') < 32) throw new Error('JWT_SECRET is required for demo MFA');
    const claveDemo = await hashPassword('LucyTejada2026*');
    const secretoTI = process.env.SEED_MFA_TI || 'JBSWY3DPEHPK3PXP';
    const secretoAdmin = process.env.SEED_MFA_ADMIN || 'JBSWY3DPEHPK3PXQ';



    await conexion.run(`
      INSERT INTO usuarios (correo, password_hash, rol, nombres, apellidos, activo, debe_cambiar_clave, mfa_habilitado, mfa_secreto, verificado_en)
      VALUES ($1, $2, $3, $4, $5, 1, 0, $6, $7, now())
     ON CONFLICT DO NOTHING`, 'ti@lucytejada.gov.co', claveDemo, 'ti', 'Carlos', 'Mendoza', process.env.MFA_SIEMPRE_QR !== '1' ? 1 : 0, process.env.MFA_SIEMPRE_QR !== '1' ? protegerMfa(secretoJwt, secretoTI) : null);
    await conexion.run(`
      INSERT INTO usuarios (correo, password_hash, rol, nombres, apellidos, activo, debe_cambiar_clave, mfa_habilitado, mfa_secreto, verificado_en)
      VALUES ($1, $2, $3, $4, $5, 1, 0, $6, $7, now())
     ON CONFLICT DO NOTHING`, 'admin@lucytejada.gov.co', claveDemo, 'administrativo', 'Laura', 'Gómez', process.env.MFA_SIEMPRE_QR !== '1' ? 1 : 0, process.env.MFA_SIEMPRE_QR !== '1' ? protegerMfa(secretoJwt, secretoAdmin) : null);
    await conexion.run(`
      INSERT INTO usuarios (correo, password_hash, rol, nombres, apellidos, activo, debe_cambiar_clave, mfa_habilitado, mfa_secreto, verificado_en)
      VALUES ($1, $2, $3, $4, $5, 1, 0, $6, $7, now())
     ON CONFLICT DO NOTHING`, 'direccion@lucytejada.gov.co', claveDemo, 'direccion', 'Martha', 'Salazar', 0, null);
    await conexion.run(`
      INSERT INTO usuarios (correo, password_hash, rol, nombres, apellidos, activo, debe_cambiar_clave, mfa_habilitado, mfa_secreto, verificado_en)
      VALUES ($1, $2, $3, $4, $5, 1, 0, $6, $7, now())
     ON CONFLICT DO NOTHING`, 'educador.danza@lucytejada.gov.co', claveDemo, 'educador', 'Andrés', 'Ríos', 0, null);
    await conexion.run(`
      INSERT INTO usuarios (correo, password_hash, rol, nombres, apellidos, activo, debe_cambiar_clave, mfa_habilitado, mfa_secreto, verificado_en)
      VALUES ($1, $2, $3, $4, $5, 1, 0, $6, $7, now())
     ON CONFLICT DO NOTHING`, 'educador.teatro@lucytejada.gov.co', claveDemo, 'educador', 'Diana', 'Castaño', 0, null);
    await conexion.run(`
      INSERT INTO usuarios (correo, password_hash, rol, nombres, apellidos, activo, debe_cambiar_clave, mfa_habilitado, mfa_secreto, verificado_en)
      VALUES ($1, $2, $3, $4, $5, 1, 0, $6, $7, now())
     ON CONFLICT DO NOTHING`, 'acudiente@ejemplo.com', claveDemo, 'acudiente', 'Patricia', 'Londoño', 0, null);
    await conexion.run(`
      INSERT INTO usuarios (correo, password_hash, rol, nombres, apellidos, activo, debe_cambiar_clave, mfa_habilitado, mfa_secreto, verificado_en)
      VALUES ($1, $2, $3, $4, $5, 1, 0, $6, $7, now())
     ON CONFLICT DO NOTHING`, 'estudiante.adulto@ejemplo.com', claveDemo, 'estudiante', 'Mateo', 'Ospina', 0, null);

    const uAcudiente = await conexion.one('SELECT id FROM usuarios WHERE correo = $1', 'acudiente@ejemplo.com');
    const uAdulto = await conexion.one('SELECT id FROM usuarios WHERE correo = $1', 'estudiante.adulto@ejemplo.com');
    const uEduDanza = await conexion.one('SELECT id FROM usuarios WHERE correo = $1', 'educador.danza@lucytejada.gov.co');
    const uEduTeatro = await conexion.one('SELECT id FROM usuarios WHERE correo = $1', 'educador.teatro@lucytejada.gov.co');

    await conexion.run(`
      INSERT INTO acudientes (usuario_id, tipo_doc, numero_doc, telefono, direccion, barrio_zona, ciudad_origen, acepto_privacidad_version)
      VALUES ($1, 'CC', '42100200', '3105550101', 'Cra 7 # 18-20', 'Centro', 'Pereira', 'v1.0-2026')
     ON CONFLICT DO NOTHING`, uAcudiente.id);

    const acudiente = await conexion.one('SELECT id FROM acudientes WHERE usuario_id = $1', uAcudiente.id);

    await conexion.run(`
      INSERT INTO estudiantes (usuario_id, acudiente_id, tipo_doc, numero_doc, nombres, apellidos, fecha_nacimiento, genero, telefono, direccion, barrio_zona, ciudad_origen, acepto_privacidad_version)
      VALUES ($1, NULL, 'CC', '1088300400', 'Mateo', 'Ospina', '2001-05-14', 'Masculino', '3125550202', 'Calle 20 # 5-10', 'Cuba', 'Pereira', 'v1.0-2026'),
             (NULL, $2, 'TI', '1088900100', 'Sofía', 'Londoño', '2014-09-22', 'Femenino', NULL, 'Cra 7 # 18-20', 'Centro', 'Pereira', 'v1.0-2026')
     ON CONFLICT DO NOTHING`, uAdulto.id, acudiente.id);

    await conexion.run("INSERT INTO salones (nombre) VALUES ('Salón 301 - Danza'), ('Salón 402 - Teatro') ON CONFLICT DO NOTHING");
    await conexion.run("INSERT INTO aceptaciones_privacidad (usuario_id,version) VALUES ($1,'v1.0-2026'),($2,'v1.0-2026') ON CONFLICT DO NOTHING", uAcudiente.id, uAdulto.id);
    await conexion.run(`INSERT INTO autorizaciones_menor (estudiante_id,acudiente_id,version)
      SELECT id,acudiente_id,'v1.0-2026' FROM estudiantes WHERE tipo_doc='TI' AND numero_doc='1088900100'
      AND acudiente_id=$1 ON CONFLICT DO NOTHING`,acudiente.id);
    const periodo = await conexion.one('SELECT id FROM periodos WHERE nombre = $1', '2026-2');
    const progDanza = await conexion.one('SELECT id FROM programas WHERE codigo = $1', 'DANZA');
    const progTeatro = await conexion.one('SELECT id FROM programas WHERE codigo = $1', 'TEATRO');

    await conexion.run(`
      INSERT INTO grupos (programa_id, periodo_id, educador_id, codigo, salon, salon_id, horario_texto, edad_minima, edad_maxima, cupos, activo)
      VALUES ($1, $2, $3, 'DAN-2026-2-INF', 'Salón 301 - Danza', (SELECT id FROM salones WHERE nombre = 'Salón 301 - Danza'), 'Martes y Jueves 15:00-17:00', 8, 15, 20, 1),
             ($4, $5, $6, 'TEA-2026-2-ADU', 'Salón 402 - Teatro', (SELECT id FROM salones WHERE nombre = 'Salón 402 - Teatro'), 'Miércoles y Viernes 18:00-20:00', 18, 60, 15, 1)
     ON CONFLICT DO NOTHING`, progDanza.id, periodo.id, uEduDanza.id, progTeatro.id, periodo.id, uEduTeatro.id);

    await conexion.run(`INSERT INTO grupos (programa_id,periodo_id,educador_id,codigo,salon,salon_id,
      horario_texto,edad_minima,edad_maxima,cupos,activo)
      SELECT $1,p.id,$2,'TEA-2026-1-ADU',s.nombre,s.id,'Viernes 18:00–20:00',18,120,15,0
      FROM periodos p CROSS JOIN salones s WHERE p.nombre = '2026-1' AND s.nombre = 'Salón 402 - Teatro'
      ON CONFLICT DO NOTHING`, progTeatro.id, uEduTeatro.id);

    await conexion.run(`INSERT INTO horarios_grupo (grupo_id,dia,inicio,fin)
      SELECT g.id, h.dia, h.inicio::time, h.fin::time
      FROM (VALUES ('DAN-2026-2-INF',2,'15:00','17:00'), ('DAN-2026-2-INF',4,'15:00','17:00'),
        ('TEA-2026-2-ADU',3,'18:00','20:00'), ('TEA-2026-2-ADU',5,'18:00','20:00')) h(codigo,dia,inicio,fin)
      JOIN grupos g ON g.codigo = h.codigo ON CONFLICT DO NOTHING`);
    await conexion.run(`INSERT INTO educadores (usuario_id,especialidad) VALUES ($1,'Danza'),($2,'Teatro')
      ON CONFLICT DO NOTHING`, uEduDanza.id, uEduTeatro.id);

  });
}

if (process.argv[1] && process.argv[1].endsWith('seed.js')) {
  const pool = crearConexion();
  try {
    await conConexion(pool, ejecutarSeed);
    console.log('Seed GEA completado.');
  } finally {
    await pool.end();
  }
}
