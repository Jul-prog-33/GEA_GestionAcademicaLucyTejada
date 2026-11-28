import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SCHEMA_PATH = path.join(__dirname, 'schema.sql');

export function crearConexion(dbPath = process.env.DB_PATH || path.join(__dirname, '../../gea.sqlite')) {
  const db = new DatabaseSync(dbPath);

  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA busy_timeout = 5000;');

  // Compatibilidad con la API de better-sqlite3 usada en los servicios y repositorios
  db.pragma = (str) => db.exec(`PRAGMA ${str};`);

  db.transaction = (fn) => {
    const ejecutar = (modo = 'DEFERRED') => {
      db.exec(`BEGIN ${modo}`);
      try {
        const res = fn();
        db.exec('COMMIT');
        return res;
      } catch (err) {
        if (db.isTransaction) {
          db.exec('ROLLBACK');
        }
        throw err;
      }
    };

    const wrapper = () => ejecutar('DEFERRED');
    wrapper.immediate = () => ejecutar('IMMEDIATE');
    wrapper.deferred = () => ejecutar('DEFERRED');
    wrapper.exclusive = () => ejecutar('EXCLUSIVE');
    return wrapper;
  };

  const schema = fs.readFileSync(SCHEMA_PATH, 'utf8');
  db.exec(schema);

  return db;
}

export const db = crearConexion();