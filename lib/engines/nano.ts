import { EngineError, parseJson, type Engine } from './common';

// Chrome's built-in Prompt API (Gemini Nano). Typed loosely on purpose: the
// surface is still moving between Chrome releases.
interface NanoSession {
  prompt(input: string, opts?: { responseConstraint?: object; signal?: AbortSignal }): Promise<string>;
  clone(opts?: { signal?: AbortSignal }): Promise<NanoSession>;
  destroy(): void;
  contextWindow?: number;
  inputQuota?: number;
}
interface NanoStatic {
  availability(opts?: object): Promise<'unavailable' | 'downloadable' | 'downloading' | 'available'>;
  create(opts?: object): Promise<NanoSession>;
}
declare global {
  // eslint-disable-next-line no-var
  var LanguageModel: NanoStatic | undefined;
}

const LANG_OPTS = {
  expectedInputs: [{ type: 'text', languages: ['en'] }],
  expectedOutputs: [{ type: 'text', languages: ['en'] }],
};

export type NanoStatus = 'unsupported' | 'unavailable' | 'downloadable' | 'downloading' | 'available';

export async function nanoStatus(): Promise<NanoStatus> {
  if (typeof globalThis.LanguageModel === 'undefined') return 'unsupported';
  try {
    return await globalThis.LanguageModel.availability(LANG_OPTS);
  } catch {
    return 'unavailable';
  }
}

export async function nanoEngine(onProgress?: (msg: string) => void): Promise<Engine> {
  const LM = globalThis.LanguageModel;
  const status = await nanoStatus();
  if (!LM || status === 'unsupported')
    throw new EngineError("This Chrome doesn't have the built-in AI model.", 'Update Chrome on a desktop computer, or use a Gemini or Claude key in Settings.');
  if (status === 'unavailable')
    throw new EngineError("This computer can't run Chrome's on-device model.", 'It needs about 22 GB free disk and a 4 GB+ GPU or 16 GB RAM. Use a Gemini or Claude key in Settings instead.');

  // One base session per system prompt; each call clones it so calls don't share history.
  const bases = new Map<string, NanoSession>();
  const baseFor = async (system: string) => {
    let s = bases.get(system);
    if (!s) {
      s = await LM.create({
        ...LANG_OPTS,
        initialPrompts: [{ role: 'system', content: system }],
        monitor(m: EventTarget) {
          m.addEventListener('downloadprogress', (e) => {
            const loaded = (e as ProgressEvent).loaded;
            onProgress?.(`Downloading on-device model… ${Math.round(loaded * 100)}%`);
          });
        },
      });
      bases.set(system, s);
    }
    return s;
  };

  // Size chunks from the real context window when Chrome reports it (~3 chars/token,
  // leaving room for the system prompt and the JSON reply).
  const probe = await baseFor('probe');
  const windowTokens = probe.contextWindow ?? probe.inputQuota ?? 6000;
  probe.destroy();
  bases.delete('probe');
  const maxChars = Math.max(2500, Math.min(24000, (windowTokens - 2200) * 3));

  return {
    id: 'nano',
    model: 'Gemini Nano (on-device)',
    maxChars,
    async complete<T>(system: string, user: string, schema: object, signal?: AbortSignal) {
      const session = await (await baseFor(system)).clone({ signal });
      try {
        const out = await session.prompt(user, { responseConstraint: schema, signal });
        return parseJson<T>(out);
      } catch (e) {
        if (e instanceof EngineError) throw e;
        const name = (e as Error)?.name;
        if (name === 'QuotaExceededError') throw new EngineError('That section was too long for the on-device model.', 'Try again; ClearTerms will use smaller pieces.');
        if (name === 'AbortError') throw e;
        throw new EngineError(`On-device model error: ${(e as Error)?.message ?? e}`);
      } finally {
        session.destroy();
      }
    },
  };
}
