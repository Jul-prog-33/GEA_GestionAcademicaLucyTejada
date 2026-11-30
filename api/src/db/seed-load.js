import { crearConexion, conConexion, db } from './index.js';
import { hashPassword } from '../services/passwords.js';

if (process.env.NODE_ENV === 'production') throw new Error('Load data must never be added in production');
const password = await hashPassword('CargaAcademica123!');
const connection = crearConexion();
try {
  await conConexion(connection, () => db.transaction(async () => {
    const grupo = await db.one("SELECT * FROM grupos WHERE codigo = 'TEA-2026-2-ADU'");
    const politica = await db.one('SELECT version FROM politicas_privacidad WHERE vigente = 1');
    if (!grupo || !politica) throw new Error('Run the demo seed first');
    const carga = await db.one(`INSERT INTO grupos (programa_id,periodo_id,educador_id,codigo,salon,salon_id,
      horario_texto,edad_minima,edad_maxima,cupos,activo)
      VALUES ($1,$2,$3,'CARGA-GEA',$4,$5,'Lunes 10:00–11:00',18,90,250,1)
      ON CONFLICT (codigo) DO UPDATE SET codigo = excluded.codigo RETURNING id`,
      grupo.programa_id, grupo.periodo_id, grupo.educador_id, grupo.salon, grupo.salon_id);
    await db.run("INSERT INTO horarios_grupo (grupo_id,dia,inicio,fin) VALUES ($1,1,'10:00','11:00') ON CONFLICT DO NOTHING", carga.id);
    await db.run(`INSERT INTO usuarios (correo,password_hash,rol,nombres,apellidos,verificado_en)
      SELECT 'carga-' || n || '@ejemplo.test',$1,'estudiante','Estudiante','Prueba ' || n,now()
      FROM generate_series(1,200) n ON CONFLICT DO NOTHING`, password);
    await db.run(`INSERT INTO estudiantes (usuario_id,tipo_doc,numero_doc,nombres,apellidos,fecha_nacimiento,
      genero,telefono,direccion,barrio_zona,ciudad_origen,acepto_privacidad_version)
      SELECT id,'CC','CARGA-' || split_part(correo,'@',1),nombres,apellidos,'1995-01-01',
        'Prefiere no decir','3005550100','Calle Ficticia','Centro','Pereira',$1
      FROM usuarios WHERE correo ~ '^carga-[0-9]+@ejemplo[.]test$' ON CONFLICT DO NOTHING`, politica.version);
    await db.run(`INSERT INTO aceptaciones_privacidad (usuario_id,version)
      SELECT id,$1 FROM usuarios WHERE correo ~ '^carga-[0-9]+@ejemplo[.]test$' ON CONFLICT DO NOTHING`, politica.version);
    await db.run(`INSERT INTO matriculas (estudiante_id,grupo_id,periodo_id,solicitante_usuario_id,tipo_solicitante)
      SELECT id,$1,$2,usuario_id,'adulto' FROM estudiantes WHERE numero_doc LIKE 'CARGA-carga-%' ON CONFLICT DO NOTHING`,
      carga.id, grupo.periodo_id);
    await db.run(`INSERT INTO evaluaciones (matricula_id,estudiante_id,grupo_id,periodo_id,educador_id,nivel,puntaje)
      SELECT id,estudiante_id,grupo_id,periodo_id,$1,'Intermedio',2 FROM matriculas
      WHERE grupo_id = $2 ON CONFLICT DO NOTHING`, grupo.educador_id,carga.id);
  }));
  console.log(JSON.stringify({ event: 'load_seed_completed', users: 200 }));
} finally {
  await connection.end();
}
