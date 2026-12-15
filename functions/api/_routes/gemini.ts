import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { Hono } from 'hono';
import { z } from 'zod';
import { requireAuth, requireRole } from '../_lib/auth';
import { queryOne } from '../_lib/db';
import type { AppEnv } from '../_lib/types';

export const geminiRouter = new Hono<AppEnv>();

const FieldExtractionSchema = z.object({
  value: z.string(),
  raw: z.string(),
  confidence: z.number().min(0).max(1),
});

const PhotoBoxSchema = z.object({
  box_2d: z.tuple([z.number(), z.number(), z.number(), z.number()]),
  roleGuess: z.enum(['student', 'father', 'mother', 'guardian', 'unknown']),
  roleConfidence: z.number().min(0).max(1),
  reason: z.string(),
});

const GeminiResponseSchema = z.object({
  serialNumber: FieldExtractionSchema,
  academicSession: FieldExtractionSchema,
  formDate: FieldExtractionSchema,
  studentName: FieldExtractionSchema,
  fatherName: FieldExtractionSchema,
  motherName: FieldExtractionSchema,
  dateOfBirth: FieldExtractionSchema,
  classSection: FieldExtractionSchema,
  addressLine1: FieldExtractionSchema,
  addressLine2: FieldExtractionSchema,
  city: FieldExtractionSchema,
  pincode: FieldExtractionSchema,
  residencePhone: FieldExtractionSchema,
  fatherMobile: FieldExtractionSchema,
  motherMobile: FieldExtractionSchema,
  modeOfTransport: FieldExtractionSchema,
  bloodGroup: FieldExtractionSchema,
  photos: z.array(PhotoBoxSchema),
});

const fieldSchemaObj = {
  type: Type.OBJECT,
  properties: {
    value: { type: Type.STRING },
    raw: { type: Type.STRING },
    confidence: { type: Type.NUMBER },
  },
  required: ['value', 'raw', 'confidence'],
};

const geminiResponseGenAiSchema = {
  type: Type.OBJECT,
  properties: {
    serialNumber: fieldSchemaObj,
    academicSession: fieldSchemaObj,
    formDate: fieldSchemaObj,
    studentName: fieldSchemaObj,
    fatherName: fieldSchemaObj,
    motherName: fieldSchemaObj,
    dateOfBirth: fieldSchemaObj,
    classSection: fieldSchemaObj,
    addressLine1: fieldSchemaObj,
    addressLine2: fieldSchemaObj,
    city: fieldSchemaObj,
    pincode: fieldSchemaObj,
    residencePhone: fieldSchemaObj,
    fatherMobile: fieldSchemaObj,
    motherMobile: fieldSchemaObj,
    modeOfTransport: fieldSchemaObj,
    bloodGroup: fieldSchemaObj,
    photos: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          box_2d: { type: Type.ARRAY, items: { type: Type.NUMBER } },
          roleGuess: { type: Type.STRING },
          roleConfidence: { type: Type.NUMBER },
          reason: { type: Type.STRING },
        },
        required: ['box_2d', 'roleGuess', 'roleConfidence', 'reason'],
      },
    },
  },
  required: [
    'serialNumber', 'academicSession', 'formDate', 'studentName', 'fatherName',
    'motherName', 'dateOfBirth', 'classSection', 'addressLine1', 'addressLine2',
    'city', 'pincode', 'residencePhone', 'fatherMobile', 'motherMobile',
    'modeOfTransport', 'bloodGroup', 'photos',
  ],
};

geminiRouter.post('/extract', requireAuth, requireRole('admin'), async (c) => {
  const user = c.get('authUser')!;
  const settings = await queryOne<{ allow_ai_extraction: number }>(
    c.env.DB,
    `SELECT allow_ai_extraction FROM school_settings WHERE school_id = ? LIMIT 1`,
    user.schoolId
  );

  if (!settings?.allow_ai_extraction) {
    return c.json(
      {
        error:
          'External AI extraction is disabled in School Settings to protect student privacy. Enable it in Settings only after school approval.',
      },
      403
    );
  }

  const apiKey = c.env.GEMINI_API_KEY;
  if (!apiKey) {
    return c.json({ error: 'GEMINI_API_KEY is not configured. Manual workflow remains fully available.' }, 400);
  }

  const body = (await c.req.json().catch(() => ({}))) as { imageBase64?: string; mimeType?: string };
  if (!body.imageBase64) {
    return c.json({ error: 'imageBase64 is required.' }, 400);
  }

  const ai = new GoogleGenAI({ apiKey });
  const cleanBase64 = body.imageBase64.replace(/^data:[^;]+;base64,/, '');
  const imagePart = { inlineData: { mimeType: body.mimeType || 'image/png', data: cleanBase64 } };
  const prompt = `You are an expert document OCR and form extraction specialist analyzing a scanned handwritten school "I-Card Performa" form.
Extract every text field with value, raw, and confidence (0.0-1.0). Never invent values; leave blank with confidence 0.0 if illegible.
Detect all pasted passport/portrait photos with box_2d [ymin, xmin, ymax, xmax] normalized 0-1000, roleGuess, roleConfidence, and reason.`;

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: { parts: [imagePart, { text: prompt }] },
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: geminiResponseGenAiSchema,
      },
    });
    const parsed = GeminiResponseSchema.safeParse(JSON.parse(response.text?.trim() || '{}'));
    if (!parsed.success) {
      return c.json({ error: 'AI extraction failed schema validation.' }, 422);
    }
    return c.json(parsed.data);
  } catch (err: unknown) {
    return c.json({ error: `Gemini extraction failed: ${err instanceof Error ? err.message : String(err)}` }, 500);
  }
});
