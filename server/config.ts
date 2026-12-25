import dotenv from 'dotenv';
import path from 'path';

dotenv.config();

export const config = {
  port: Number(process.env.PORT || 3000),
  nodeEnv: process.env.NODE_ENV || 'development',
  databaseUrl: process.env.DATABASE_URL?.trim() || '',
  testDatabaseUrl: process.env.TEST_DATABASE_URL?.trim() || '',
  tokenTtlDays: Math.max(1, Number(process.env.TOKEN_TTL_DAYS || 30)),
  previewTtlMinutes: 10,
  highValueThreshold: 2000,
  dataDir: path.resolve(process.cwd(), 'data'),
  pgliteDir: path.resolve(process.cwd(), '.data', 'pglite'),
  distDir: path.resolve(process.cwd(), 'dist'),
};
