// updated-gemini-client.ts
import dotenv from 'dotenv';
import fs from 'fs/promises';
import { GoogleGenAI, Part, Type } from "@google/genai";

dotenv.config();

let geminiApiKey: string | null = null;
let language = (process.env.LANGUAGE || process.env.APP_LANGUAGE || "Python").replace(/(^["']|["']$)/g, "");
const GEMINI_MODEL = 'gemini-2.5-flash';


interface Config {
  apiKey: string;
  language?: string;
}

let ai: GoogleGenAI | null = null;

/** Mask a key for safe logging */
function maskKey(k?: string) {
  if (!k) return 'undefined';
  if (k.length <= 10) return k[0] + '...' + k.slice(-1);
  return `${k.slice(0, 6)}...${k.slice(-4)}`;
}

/** Heuristic: detect likely generative (Gemini) key. AIzaSy keys ARE valid for Generative API. */
function isLikelyGenerativeKey(key: string | undefined) {
  if (!key) return false;
  const k = key.trim();
  // API keys for Generative Language API commonly start with 'AIzaSy' or 'AI'
  // Minimum length check: typical keys are 35+ characters
  if (/^AI[A-Za-z0-9_\-]{30,}$/.test(k)) return true;
  return false;
}

/** Single safe initializer. Prevents re-init with a different key. */
function updateConfig(config: Config) {
  if (!config?.apiKey) {
    throw new Error('Gemini API key is required in updateConfig()');
  }

  const raw = config.apiKey.trim();
  if (!isLikelyGenerativeKey(raw)) {
    console.error('Provided API key does not look like a Generative AI (Gemini) key:', maskKey(raw));
    throw new Error('Invalid Gemini API key format. Obtain a Generative AI key from AI Studio and place it in GEMINI_API_KEY.');
  }

  // Prevent accidental double initialize with different keys
  if (geminiApiKey && geminiApiKey !== raw) {
    console.error('Attempted to re-initialize Gemini with a different API key. Current:', maskKey(geminiApiKey), 'New:', maskKey(raw));
    throw new Error('Gemini already initialized with a different API key. Avoid re-initializing.');
  }

  if (!ai) {
    geminiApiKey = raw;
    language = (config.language || language) || 'Python';
    console.log(`Initializing Gemini with API key length: ${geminiApiKey.length}, preview: ${maskKey(geminiApiKey)}, language: ${language}`);
    ai = new GoogleGenAI({ apiKey: geminiApiKey });
    console.log('GoogleGenAI client initialized successfully');
  } else {
    // Already initialized with same key — safe to continue
    console.log('Gemini already initialized (same key). Continuing.');
  }
}

/** Auto-init from environment if available */
if (process.env.GEMINI_API_KEY) {
  try {
    const key = process.env.GEMINI_API_KEY.trim();
    console.log(`Loading GEMINI_API_KEY from env (length: ${key.length}, preview: ${maskKey(key)})`);
    updateConfig({
      apiKey: key,
      language: process.env.LANGUAGE || process.env.APP_LANGUAGE || language
    });
  } catch (err) {
    console.error('Error initializing Gemini with environment variables:', err instanceof Error ? err.message : err);
  }
} else {
  console.warn('GEMINI_API_KEY not found in environment variables');
}

interface ProcessedSolution {
  code: string;
}

function fileToGenerativePart(base64Data: string, mimeType: string): Part {
  return {
    inlineData: {
      data: base64Data,
      mimeType
    },
  } as Part;
}

/** Robust extractor for text content returned by @google/genai SDK */
function extractResponseText(response: any): string | null {
  try {
    // Preferred: SDK may provide .text
    if (typeof response?.text === 'string' && response.text.trim()) return response.text;

    // candidates[].content (string)
    if (Array.isArray(response?.candidates) && response.candidates.length > 0) {
      const cand = response.candidates[0];
      if (typeof cand?.content === 'string' && cand.content.trim()) return cand.content;
      // Some SDK shapes have message.content array
      const msg = cand?.message;
      if (msg) {
        // message.content may be array of parts
        const contentParts = msg?.content;
        if (Array.isArray(contentParts) && contentParts.length) {
          // find first text-like content
          for (const p of contentParts) {
            if (typeof p?.text === 'string' && p.text.trim()) return p.text;
            if (typeof p === 'string' && p.trim()) return p;
          }
        }
        // or message.content[0].text
        if (typeof msg?.content?.[0]?.text === 'string' && msg.content[0].text.trim()) {
          return msg.content[0].text;
        }
      }
    }

    // Fallback: try stringifying a few candidate shapes
    if (response && typeof response === 'object') {
      // try to find any nested "text" property
      const findText = (obj: any): string | null => {
        if (!obj || typeof obj !== 'object') return null;
        for (const k of Object.keys(obj)) {
          const v = obj[k];
          if (typeof v === 'string' && v.trim().length > 0 && v.length < 10000) {
            if (v.trim().startsWith('{') || v.trim().startsWith('[')) continue; // avoid large json blobs
            return v;
          }
          if (typeof v === 'object') {
            const found = findText(v);
            if (found) return found;
          }
        }
        return null;
      };
      const found = findText(response);
      if (found) return found;
    }
  } catch (e) {
    // ignore and return null below
  }
  return null;
}

export async function processScreenshots(screenshots: { path: string }[]): Promise<ProcessedSolution> {
  if (!geminiApiKey || !ai) {
    throw new Error('Gemini API key not initialized. Please configure API key first.');
  }

  const systemInstruction = `You are an expert coding interview assistant. Analyze the coding questions from the screenshots (you may receive multiple questions) and provide solutions in ${language}.
  
  For EACH question:
  - If it's a Multiple Choice Question (MCQ), include the correct option as a comment at the beginning (e.g., "// Correct Option: A").
  - Provide the complete solution code.
  - If there are multiple questions/images, provide solutions for all of them.
  
  Your entire response MUST be a valid JSON object with ONLY a "code" field containing all solution codes (with comments indicating which solution is for which question if multiple questions exist).`;

  try {
    const userParts: Part[] = [{ text: "Here are coding interview questions. Please analyze all screenshots and provide solutions for each question." }];

    for (const screenshot of screenshots) {
      const mimeType = screenshot.path.toLowerCase().endsWith('.jpg') || screenshot.path.toLowerCase().endsWith('.jpeg')
        ? 'image/jpeg' : 'image/png';
      const base64Image = await fs.readFile(screenshot.path, { encoding: 'base64' });
      userParts.push(fileToGenerativePart(base64Image, mimeType));
    }

    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: [{ role: "user", parts: userParts }],
      config: {
        systemInstruction,
        temperature: 0.7,
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            code: { type: Type.STRING, description: `Complete solution code in ${language}.` }
          },
          required: ["code"]
        }
      }
    });

    if (!response) throw new Error("Empty response from Gemini API.");

    const responseText = extractResponseText(response);
    if (!responseText) {
      console.error('Gemini response shape (for debugging):', JSON.stringify(response, Object.getOwnPropertyNames(response).slice(0,50)));
      throw new Error('API response blocked, empty, or not a string. Check safety settings or input.');
    }

    const cleanedText = responseText.trim().replace(/^```json\s*/, '').replace(/\s*```$/, '');
    if (!cleanedText) throw new Error("Model returned empty content after cleaning.");

    // Try parsing; provide helpful error message on parse failure
    let parsed: ProcessedSolution;
    try {
      parsed = JSON.parse(cleanedText) as ProcessedSolution;
    } catch (e) {
      console.error('Failed to JSON.parse model output. Output snippet:', cleanedText.slice(0, 1000));
      throw new Error('Model output was not valid JSON. See log for snippet.');
    }

    return parsed;

  } catch (error: any) {
    // Log error details safely (mask keys if any appear)
    console.error('Error processing screenshots with Gemini:', error?.message ?? error);
    // Log stack for debugging but do NOT log environment or keys
    if (error?.stack) console.error(error.stack);
    throw error;
  }
}

export default {
  processScreenshots,
  updateConfig
};
