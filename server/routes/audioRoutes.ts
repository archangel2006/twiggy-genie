import { GoogleGenAI } from '@google/genai';
import express, { Router } from 'express';
import { z } from 'zod';
import { config } from '../config.ts';
import type { DbClient } from '../db/client.ts';
import {
  createRequireAuth,
  type AuthenticatedRequest,
} from '../middleware/auth.ts';
import { createRateLimiter } from '../middleware/rateLimit.ts';
import { ServiceError } from '../services/errors.ts';

const ALLOWED_AUDIO_MIME_TYPES = new Set([
  'audio/webm',
  'audio/wav',
  'audio/x-wav',
  'audio/mp3',
  'audio/mpeg',
  'audio/mp4',
  'audio/m4a',
  'audio/x-m4a',
  'audio/ogg',
  'audio/aac',
  'audio/flac',
]);

const transcribeSchema = z.object({
  audio: z.string().min(16, 'Audio recording is empty.').max(12_000_000),
  mimeType: z.string().trim().min(1).max(120).default('audio/webm'),
});

// Audio transcription requires v1beta (SDK 3.0+ defaults to v1).
let cachedAudioAi: GoogleGenAI | null = null;
let cachedApiKey = '';

function getAudioAiClient(apiKey: string): GoogleGenAI {
  if (!cachedAudioAi || cachedApiKey !== apiKey) {
    cachedAudioAi = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
    cachedApiKey = apiKey;
  }
  return cachedAudioAi;
}

function normalizeAudioMimeType(raw: string): string {
  const base = raw.split(';')[0].trim().toLowerCase();
  if (base === 'audio/m4a' || base === 'audio/x-m4a') return 'audio/mp4';
  if (base === 'audio/x-wav') return 'audio/wav';
  if (base === 'audio/mp3') return 'audio/mpeg';
  return base;
}

export function createAudioRouter(db: DbClient): Router {
  const router = Router();
  const requireAuth = createRequireAuth(db);
  const transcribeLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    max: 20,
    keyFn: (req) => {
      const authReq = req as AuthenticatedRequest;
      return `transcribe:${authReq.auth?.user.id ?? req.ip ?? 'unknown'}`;
    },
    message: 'Too many voice transcription requests. Please wait a moment.',
  });

  router.post(
    '/api/transcribe',
    express.json({ limit: '10mb' }),
    requireAuth,
    transcribeLimiter,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const parsed = transcribeSchema.safeParse(req.body ?? {});
        if (!parsed.success) {
          throw new ServiceError(
            400,
            'VALIDATION_ERROR',
            parsed.error.issues.map((i) => i.message).join('; '),
          );
        }

        const apiKey = process.env.GEMINI_API_KEY?.trim() || config.geminiApiKey || '';
        if (!apiKey) {
          throw new ServiceError(
            503,
            'GEMINI_KEY_MISSING',
            'GEMINI_API_KEY is not configured. Add it in Settings > Secrets to use voice transcription.',
          );
        }

        const rawBaseMime = parsed.data.mimeType.split(';')[0].trim().toLowerCase();
        if (!ALLOWED_AUDIO_MIME_TYPES.has(rawBaseMime)) {
          throw new ServiceError(
            400,
            'VALIDATION_ERROR',
            `Unsupported audio format (${rawBaseMime}).`,
          );
        }
        const mimeType = normalizeAudioMimeType(parsed.data.mimeType);

        // Strip data URL prefix if client included one
        const cleanBase64 = parsed.data.audio.includes(',')
          ? parsed.data.audio.split(',')[1].trim()
          : parsed.data.audio.trim();

        const audioAi = getAudioAiClient(apiKey);
        const interaction = await audioAi.interactions.create(
          {
            model: 'gemini-3.5-transcribe',
            input: [
              {
                type: 'audio',
                data: cleanBase64,
                mime_type: mimeType,
              },
              {
                type: 'text',
                text: 'Auto-detect the spoken language (English, Hindi, or Hinglish) and transcribe it accurately in Roman script (Latin letters) only. For Hindi or Hinglish speech, write natural Hinglish using English letters (for example: "ek plate paneer tikka do"). Never output Devanagari or other non-Latin scripts. Return only the spoken text with no quotes or commentary. If the audio is silent or unintelligible, return an empty string.',
              },
            ],
            store: false,
          } as Parameters<typeof audioAi.interactions.create>[0],
          {
            retries: { strategy: 'none' },
            timeout_ms: 25_000,
          } as Parameters<typeof audioAi.interactions.create>[1],
        );

        const text = (
          (interaction as { output_text?: string }).output_text ?? ''
        ).trim();

        res.json({ text, model: 'gemini-3.5-transcribe' });
      } catch (err) {
        if (err instanceof ServiceError) {
          next(err);
          return;
        }
        const e = err as { status?: number; statusCode?: number; message?: string };
        const status = Number(e?.status ?? e?.statusCode ?? 0);
        const rawMsg = String(e?.message ?? 'Voice transcription failed.');
        if (status === 429 || /RESOURCE_EXHAUSTED|too_many_requests|rate\s*limit/i.test(rawMsg)) {
          next(
            new ServiceError(
              429,
              'MODEL_RATE_LIMIT',
              'Voice transcription is rate-limited right now. Please wait a moment and try again.',
            ),
          );
          return;
        }
        if (status === 401 || status === 403 || /API_KEY_INVALID|PERMISSION_DENIED/i.test(rawMsg)) {
          next(
            new ServiceError(
              502,
              'MODEL_ERROR',
              'Gemini rejected the API key for voice transcription. Check GEMINI_API_KEY in Settings > Secrets.',
            ),
          );
          return;
        }
        next(
          new ServiceError(
            502,
            'MODEL_ERROR',
            `Voice transcription failed: ${rawMsg.replace(/AIza[0-9A-Za-z_-]+/g, '[REDACTED_KEY]').slice(0, 200)}`,
          ),
        );
      }
    },
  );

  return router;
}
