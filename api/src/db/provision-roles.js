import { crearConexion } from './index.js';

const roles = [
  ['gea_runtime', process.env.RUNTIME_DB_PASSWORD],
  ['gea_worker', process.env.WORKER_DB_PASSWORD],
  ['gea_reporter', process.env.REPORTING_DB_PASSWORD]
];
const connection = crearConexion();
try {
  for (const [role, password] of roles) {
    if (process.env.NODE_ENV === 'production' && (password?.endsWith('_demo') || process.env.DATABASE_URL.includes(':gea_local_demo@'))) {
      throw new Error('Development database passwords are prohibited in production');
    }
    if (!password || password.length < 12) throw new Error('Database role passwords must have at least 12 characters');
    const { rows } = await connection.query("SELECT format('ALTER ROLE %I LOGIN PASSWORD %L', $1::text, $2::text) AS comando", [role, password]);
    await connection.query(rows[0].comando);
  }
} finally {
  await connection.end();
}
