// Picks the data store. The MySQL store is the default. "--sample" on the command line
// (npm run start:sample) or STORE=memory runs on generated sample data held in memory,
// with no database.
import { createMemoryStore } from './memory.js';

export const usingSampleData = () => process.env.STORE === 'memory' || process.argv.includes('--sample');

export async function createStore() {
  if (usingSampleData()) return createMemoryStore();
  const { createMysqlStore } = await import('./mysql.js');
  return createMysqlStore();
}
