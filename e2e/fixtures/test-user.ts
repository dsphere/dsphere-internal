import * as dotenv from 'dotenv'
import * as path from 'path'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
dotenv.config({ path: path.resolve(__dirname, '..', '.env.e2e') })

export const testUser = {
  email: process.env.E2E_TEST_EMAIL ?? '',
  otp: process.env.E2E_TEST_OTP ?? '',
  baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:3001',
}
