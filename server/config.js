import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load env vars if not already loaded
// Note: In some setups, env vars are loaded at entry point.
// We include this to ensure config works standalone if imported.
const envFile = process.env.NODE_ENV === 'test' ? '.env.test' : '.env';
dotenv.config({ path: path.join(__dirname, envFile) });


// DO NOT load .env.local in any environment
// if (process.env.NODE_ENV !== 'test') {
//   dotenv.config({ path: path.join(__dirname, '.env.local'), override: true });
// }


const isProduction = process.env.NODE_ENV === 'production';

const config = {
    /** Absolute frontend origin for links in emails/notifications. Set `FRONTEND_URL` or `APP_URL`. */
    appUrl: (() => {
        const fromEnv = (process.env.FRONTEND_URL || process.env.APP_URL || '').trim().replace(/\/$/, '');
        if (fromEnv) return fromEnv;
        // In production, require explicit configuration - do not fallback to internal domain
        if (isProduction) {
            console.error('[config] ERROR: FRONTEND_URL or APP_URL must be set in production');
            return '';
        }
        return '';
    })(),
};

export default config;
