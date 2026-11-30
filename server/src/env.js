// Reads server/.env when that file exists, so settings such as the MySQL password stay out
// of the code. A value already set in the environment wins over the file.
import { fileURLToPath } from 'node:url';

try {
  process.loadEnvFile(fileURLToPath(new URL('../.env', import.meta.url)));
} catch (err) {
  if (err.code !== 'ENOENT') throw err;
}
