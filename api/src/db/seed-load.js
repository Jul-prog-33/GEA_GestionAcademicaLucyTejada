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
    await db.run(`UPDATE periodos SET fecha_inicio=least(fecha_inicio,current_date),fecha_fin=greatest(fecha_fin,current_date),
      matricula_inicio=least(matricula_inicio,current_date),matricula_fin=greatest(matricula_fin,current_date)
      WHERE id=$1 AND estado='active'`,grupo.periodo_id);
    await db.run(`INSERT INTO grupos (programa_id,periodo_id,educador_id,codigo,salon,salon_id,horario_texto,edad_minima,edad_maxima,cupos)
      VALUES ($1,$2,$3,'CARGA-CUPO',$4,$5,'Martes 08:00–09:00',18,90,10) ON CONFLICT DO NOTHING`,
      grupo.programa_id,grupo.periodo_id,grupo.educador_id,grupo.salon,grupo.salon_id);
    await db.run("INSERT INTO horarios_grupo (grupo_id,dia,inicio,fin) SELECT id,2,'08:00','09:00' FROM grupos WHERE codigo='CARGA-CUPO' ON CONFLICT DO NOTHING");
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
      SELECT id,$1,$2,usuario_id,'adulto' FROM estudiantes WHERE numero_doc LIKE 'CARGA-carga-%' AND substring(numero_doc from '[0-9]+$')::int<=180 ON CONFLICT DO NOTHING`,
      carga.id, grupo.periodo_id);
    await db.run(`INSERT INTO evaluaciones (matricula_id,estudiante_id,grupo_id,periodo_id,educador_id,nivel,puntaje)
      SELECT id,estudiante_id,grupo_id,periodo_id,$1,'Intermedio',2 FROM matriculas
      WHERE grupo_id = $2 ON CONFLICT DO NOTHING`, grupo.educador_id,carga.id);
    await db.run(`INSERT INTO migracion_lotes (id,periodo_origen,procedencia,huella,usuario_id)
      SELECT 'CARGA-HIST','2026-1','Fixture de carga','fixture-carga',id FROM usuarios WHERE correo='ti@lucytejada.gov.co'
      ON CONFLICT DO NOTHING`);
    await db.run(`INSERT INTO migracion_staging (lote_id,fila_numero,periodo_origen,procedencia,datos_crudos_json,estado)
      SELECT 'CARGA-HIST',n,'2026-1','Fixture de carga',
      json_build_object('tipo_doc','CC','numero_doc','HIST-'||n,'grupo_codigo','TEA-2026-1-ADU','estado','finalizada')::text,
      'conciliado' FROM generate_series(1,800) n ON CONFLICT DO NOTHING`);
    await db.run(`INSERT INTO historico_identidades (tipo_doc,numero_doc)
      SELECT 'CC','HIST-'||n FROM generate_series(1,800) n ON CONFLICT DO NOTHING`);
    await db.run(`INSERT INTO historico_academico (lote_id,staging_id,identidad_id,grupo_id,periodo_id,estado,genero,
      barrio_zona,ciudad_origen,nivel,presentes,ausentes)
      SELECT s.lote_id,s.id,i.id,g.id,g.periodo_id,
      CASE WHEN s.fila_numero%10=0 THEN 'retirada' ELSE 'finalizada' END,
      CASE WHEN s.fila_numero%2=0 THEN 'Femenino' ELSE 'Masculino' END,
      CASE WHEN s.fila_numero%3=0 THEN 'Centro' ELSE 'Cuba' END,
      CASE WHEN s.fila_numero%5=0 THEN 'Dosquebradas' ELSE 'Pereira' END,
      CASE s.fila_numero%4 WHEN 1 THEN 'Bajo' WHEN 2 THEN 'Intermedio' WHEN 3 THEN 'Alto' END,12,2
      FROM migracion_staging s JOIN historico_identidades i ON i.tipo_doc='CC' AND i.numero_doc='HIST-'||s.fila_numero
      CROSS JOIN grupos g WHERE s.lote_id='CARGA-HIST' AND g.codigo='TEA-2026-1-ADU' ON CONFLICT DO NOTHING`);
  }));
  console.log(JSON.stringify({ event: 'load_seed_completed', users: 200 }));
} finally {
  await connection.end();
}
