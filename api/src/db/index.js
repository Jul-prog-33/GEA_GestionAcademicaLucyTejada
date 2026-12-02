import { AsyncLocalStorage } from 'node:async_hooks';
import pg from 'pg';

const { Pool, types } = pg;
types.setTypeParser(1082, (date) => date);

export function crearConexion(connectionString = process.env.DATABASE_URL) {
  if (!connectionString) throw new Error('DATABASE_URL is required');
  return new Pool({
    connectionString,
    max: 10,
    connectionTimeoutMillis: 3000,
    statement_timeout: 15000,
    idle_in_transaction_session_timeout: 15000,
    options: '-c timezone=America/Bogota'
  });
}

const context = new AsyncLocalStorage();

export function conConexion(connection, operation) {
  return context.run({ connection, transaction: false }, operation);
}

export const db = {
  query(sql, params) {
    const ctx = context.getStore();
    if (!ctx) throw new Error('Database connection context is missing');
    return ctx.connection.query(sql, params);
  },

  async one(sql, ...params) {
    return (await this.query(sql, params)).rows[0];
  },

  async all(sql, ...params) {
    return (await this.query(sql, params)).rows;
  },

  async run(sql, ...params) {
    return this.query(sql, params);
  },

  async transaction(operation) {
    const ctx = context.getStore();
    if (!ctx) throw new Error('Database connection context is missing');
    if (ctx.transaction) return operation();

    const client = await ctx.connection.connect();
    let releaseError;
    try {
      await client.query('BEGIN');
      const result = await context.run({ connection: client, transaction: true }, operation);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        releaseError = rollbackError;
        throw new AggregateError([error, rollbackError], 'Transaction rollback failed');
      }
      throw error;
    } finally {
      client.release(releaseError);
    }
  }
};
