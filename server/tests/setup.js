import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(process.cwd(), '.env.test') });

// Set test automation secret - must match across test files
process.env.AUTOMATION_API_SECRET = process.env.AUTOMATION_API_SECRET || 'dsphere-automation-secret';
