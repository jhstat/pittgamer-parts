// Where the MySQL database is. Each setting can be changed in the environment or in
// server/.env; the defaults fit a MySQL on this machine whose root user has no password.
import './env.js';

export function dbSettings(overrides = {}) {
  return {
    host: process.env.MYSQL_HOST || '127.0.0.1',
    port: Number(process.env.MYSQL_PORT) || 3306,
    user: process.env.MYSQL_USER || 'root',
    password: process.env.MYSQL_PASSWORD || '',
    database: process.env.MYSQL_DATABASE || 'pittgamer_parts',
    decimalNumbers: true, // DECIMAL columns arrive as numbers, not text
    timezone: 'Z', // DATETIME values are written and read as UTC
    ...overrides,
  };
}
