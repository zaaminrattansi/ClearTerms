import { EngineError, parseJson, type Engine } from './common';

import { GEMINI_DEFAULT } from './models';

interface GeminiResponse {
  candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[];
  promptFeedback?: { blockReason?: string };
  error?: { message?: string; status?: string };
}

export function geminiEngine(apiKey: string, model = GEMINI_DEFAULT): Engine {
  return {
    id: 'gemini',
    model,
    maxChars: 600_000,
    async complete<T>(system: string, user: string, schema: object, signal?: AbortSignal) {
      let res: Response;
      try {
        res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
          method: 'POST',
          signal,
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: system }] },
            contents: [{ role: 'user', parts: [{ text: user }] }],
            generationConfig: { responseMimeType: 'application/json', responseJsonSchema: schema },
          }),
        });
      } catch (e) {
        if ((e as Error).name === 'AbortError') throw e;
        throw new EngineError("Couldn't reach the Gemini API.", 'Check your connection.');
      }
      const data = (await res.json().catch(() => ({}))) as GeminiResponse;
      if (!res.ok) {
        const msg = data.error?.message ?? `HTTP ${res.status}`;
        if (res.status === 400 && /api key/i.test(msg)) throw new EngineError('Gemini rejected the API key.', 'Check the key in Settings.');
        if (res.status === 429) throw new EngineError('Gemini rate limit reached.', 'Free-tier keys have per-minute limits; wait a moment and retry.');
        throw new EngineError(`Gemini error: ${msg}`);
      }
      if (data.promptFeedback?.blockReason) throw new EngineError(`Gemini declined this page (${data.promptFeedback.blockReason}).`);
      const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
      if (!text) throw new EngineError('Gemini returned an empty answer.');
      return parseJson<T>(text);
    },
  };
}
