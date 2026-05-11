import pkg from '@prisma/client';
const { PrismaClient } = pkg;

// Force utf8mb4 charset for MySQL connections
const url = process.env.DATABASE_URL || '';
if (url.startsWith('mysql:')) {
  // Remove any existing charset param, then add utf8mb4
  let cleanUrl = url.split('?')[0];
  cleanUrl += '?charset=utf8mb4';
  // Preserve other params
  const existingParams = url.split('?')[1];
  if (existingParams) {
    const params = existingParams.split('&').filter(p => !p.startsWith('charset='));
    if (params.length > 0) {
      cleanUrl += '&' + params.join('&');
    }
  }
  process.env.DATABASE_URL = cleanUrl;
}

const prisma = new PrismaClient();
export default prisma;
