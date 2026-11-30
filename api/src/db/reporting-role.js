import { crearConexion } from './index.js';
import { AppError } from '../errors.js';

const password = process.env.REPORTING_DB_PASSWORD;
if (!password || password.length < 12) throw new AppError(500, 'REPORTING_DB_PASSWORD must have at least 12 characters');
const connection = crearConexion();
try {
  const { rows } = await connection.query("SELECT format('ALTER ROLE gea_reporter LOGIN PASSWORD %L', $1::text) AS comando", [password]);
  await connection.query(rows[0].comando);
} finally {
  await connection.end();
}
