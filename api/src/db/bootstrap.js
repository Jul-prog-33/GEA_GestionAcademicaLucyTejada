import { z } from 'zod';
import { hashPassword } from '../services/passwords.js';
import { crearConexion, conConexion, db } from './index.js';
import { correoValido, textoCorto, claveValida, validar } from '../validators.js';
import { registrarAuditoria } from '../services/auditoria.js';

let clave = '';
process.stdin.setEncoding('utf8');
for await (const fragmento of process.stdin) {
  clave += fragmento;
  if (clave.length > 100) throw new Error('Invalid password input');
}
const cuenta = validar(z.object({ correo: correoValido, nombres: textoCorto, apellidos: textoCorto, clave: claveValida }), {
  correo: process.env.BOOTSTRAP_CORREO, nombres: process.env.BOOTSTRAP_NOMBRES,
  apellidos: process.env.BOOTSTRAP_APELLIDOS, clave: clave.replace(/\r?\n$/, '')
});
const password = await hashPassword(cuenta.clave);
const pool = crearConexion();
try {
  await conConexion(pool, () => db.transaction(async () => {
    await db.run('SELECT pg_advisory_xact_lock(731043)');
    await db.run('SELECT pg_advisory_xact_lock(731040)');
    const recuperar=process.argv.includes('--recuperar');
    if (!recuperar && await db.one("SELECT id FROM usuarios WHERE rol = 'ti' LIMIT 1")) throw new Error('A TI account already exists');
    const usuario = await db.one(
      "INSERT INTO usuarios (correo,password_hash,nombres,apellidos,rol,verificado_en,debe_cambiar_clave) VALUES ($1,$2,$3,$4,'ti',now(),1) RETURNING id",
      cuenta.correo, password, cuenta.nombres, cuenta.apellidos
    );
    await registrarAuditoria({ usuarioId: usuario.id, rol: 'ti', accion: recuperar ? 'RECUPERACION_OPERATIVA_TI' : 'CUENTA_INICIAL_TI', recurso: 'usuario', recursoId: usuario.id });
  }));
  console.log(JSON.stringify({ event: 'bootstrap_completed' }));
} finally {
  await pool.end();
}
