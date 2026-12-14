import { Router } from 'express';
import type { Request, Response } from 'express';
import { GoogleGenAI, Type, ThinkingLevel } from '@google/genai';
import { z } from 'zod';
import { AuthenticatedRequest, requireAuth, requireRole } from '../auth';
import { db } from '../db';

export const geminiRouter = Router();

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

export const GeminiResponseSchema = z.object({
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

function getPrompt(retryFeedback?: string): string {
  let prompt = `You are an expert document OCR and form extraction specialist analyzing a scanned handwritten school "I-Card Performa" form.
Extract every text field with value, raw, and confidence (0.0-1.0). Never invent values; leave blank with confidence 0.0 if illegible.
Detect all pasted passport/portrait photos with box_2d [ymin, xmin, ymax, xmax] normalized 0-1000, roleGuess, roleConfidence, and reason.`;
  if (retryFeedback) {
    prompt += `\n\nPREVIOUS ATTEMPT FAILED VALIDATION:\n${retryFeedback}`;
  }
  return prompt;
}

geminiRouter.post('/extract', requireAuth, requireRole('admin'), async (req: AuthenticatedRequest, res: Response) => {
  const user = req.authUser!;
  const settings = db
    .prepare(`SELECT allow_ai_extraction FROM school_settings WHERE school_id = ? LIMIT 1`)
    .get(user.schoolId) as { allow_ai_extraction: number } | undefined;

  if (!settings?.allow_ai_extraction) {
    res.status(403).json({
      error: 'External AI extraction is disabled in School Settings to protect student privacy. Enable it in Settings only after school approval.',
    });
    return;
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    res.status(400).json({ error: 'GEMINI_API_KEY is not configured. Manual workflow remains fully available.' });
    return;
  }

  const { imageBase64, mimeType } = req.body as { imageBase64?: string; mimeType?: string };
  if (!imageBase64) {
    res.status(400).json({ error: 'imageBase64 is required.' });
    return;
  }

  const ai = new GoogleGenAI({ apiKey });
  const cleanBase64 = imageBase64.replace(/^data:[^;]+;base64,/, '');
  const imagePart = { inlineData: { mimeType: mimeType || 'image/png', data: cleanBase64 } };

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: { parts: [imagePart, { text: getPrompt() }] },
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: geminiResponseGenAiSchema,
      },
    });
    const parsed = GeminiResponseSchema.safeParse(JSON.parse(response.text?.trim() || '{}'));
    if (!parsed.success) {
      res.status(422).json({ error: 'AI extraction failed schema validation.' });
      return;
    }
    res.json(parsed.data);
  } catch (err: unknown) {
    res.status(500).json({ error: `Gemini extraction failed: ${err instanceof Error ? err.message : String(err)}` });
  }
});
