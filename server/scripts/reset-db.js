// "npm run db:reset": rebuilds the project database and loads the sample data.
// It erases whatever is in the project's tables.
import { rebuildDatabase } from '../src/load.js';

try {
  const { database, counts } = await rebuildDatabase();
  console.log(`Database "${database}" rebuilt:`);
  for (const [table, rows] of Object.entries(counts)) console.log(`  ${table.padEnd(20)} ${String(rows).padStart(4)} rows`);
  console.log('\nSample sign-ins: jlee / demo1234 (customer), dwhitfield / demo1234 (salesperson), admin / admin1234 (administrator).');
} catch (err) {
  console.error(`Could not rebuild the database: ${err.message}`);
  process.exit(1);
}
