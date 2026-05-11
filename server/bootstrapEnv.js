/**
 * Load env before any other server module (routes, prisma consumers, etc.).
 * Ensures DB_* from server/.env.local are visible everywhere.
 */
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

dotenv.config({ path: path.join(__dirname, '../.env') });
const envFile = process.env.NODE_ENV === 'test' ? '.env.test' : '.env';
dotenv.config({ path: path.join(__dirname, envFile) });
// Local overrides — load whenever not in Jest/test (NODE_ENV may be unset in ad-hoc `node index.js`)
// if (process.env.NODE_ENV !== 'test') {
//   dotenv.config({ path: path.join(__dirname, '.env.local'), override: true });
// }
