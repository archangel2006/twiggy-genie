import dotenv from 'dotenv';
import path from 'path';

dotenv.config();

const rawPort =
  process.env.NGINX_PORT && process.env.PORT === process.env.NGINX_PORT
    ? process.env.DEFAULT_APP_PORT || '3000'
    : process.env.PORT || '3000';

export const config = {
  port: Number(rawPort),
  nodeEnv: process.env.NODE_ENV || 'development',
  databaseUrl: process.env.DATABASE_URL?.trim() || '',
  geminiApiKey: process.env.GEMINI_API_KEY?.trim() || '',
  geminiModel: process.env.GEMINI_MODEL?.trim() || 'gemini-3.5-flash-lite',
  geminiModels: (process.env.GEMINI_MODELS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  tokenTtlDays: Math.max(1, Number(process.env.TOKEN_TTL_DAYS || 30)),
  previewTtlMinutes: 10,
  highValueThreshold: 2000,
  dataDir: path.resolve(process.cwd(), 'data'),
  pgliteDir: path.resolve(process.cwd(), '.data', 'pglite'),
  distDir: path.resolve(process.cwd(), 'dist'),
};
