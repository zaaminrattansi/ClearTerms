import type { EngineId } from '../types';

export interface Engine {
  id: EngineId;
  model: string;
  /** Largest document slice (in characters) one call should receive. */
  maxChars: number;
  complete<T>(system: string, user: string, schema: object, signal?: AbortSignal): Promise<T>;
}

export class EngineError extends Error {
  constructor(
    message: string,
    /** Something the user can do about it, shown under the error. */
    public hint?: string,
  ) {
    super(message);
  }
}

/** Parse JSON a model returned, tolerating a stray code fence. */
export function parseJson<T>(text: string): T {
  const cleaned = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start >= 0 && end > start) return JSON.parse(cleaned.slice(start, end + 1)) as T;
    throw new EngineError('The model returned something that was not valid JSON.', 'Try again; small models occasionally do this.');
  }
}
