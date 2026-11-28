import { HttpError } from '../errors.js';
import { hashPassword, generarClaveTemporal } from './passwords.js';

/**
 * Crea un usuario. Sin `clave` genera una clave temporal (se devuelve una sola vez)
 * y marca que debe cambiarla en el primer ingreso.
 * Devuelve { usuario: fila, claveTemporal?: string }.
 */
export async function crearUsuarioConClave(db, { nombre, correo, rol, telefono = null, clave = null }) {
  if (db.prepare('SELECT 1 FROM usuarios WHERE correo = ?').get(correo)) {
    throw new HttpError(409, 'CORREO_DUPLICADO', 'Ya existe un usuario con ese correo');
  }
  const temporal = clave ? null : generarClaveTemporal();
  const hash = await hashPassword(clave ?? temporal);
  const info = db
    .prepare('INSERT INTO usuarios (nombre, correo, clave_hash, rol, telefono, debe_cambiar_clave) VALUES (?,?,?,?,?,?)')
    .run(nombre, correo, hash, rol, telefono, temporal ? 1 : 0);
  const usuario = db.prepare('SELECT * FROM usuarios WHERE id = ?').get(info.lastInsertRowid);
  return temporal ? { usuario, claveTemporal: temporal } : { usuario };
}
