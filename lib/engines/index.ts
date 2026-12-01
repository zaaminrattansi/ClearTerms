import type { Settings } from '../storage';
import { nanoEngine } from './nano';
import { geminiEngine } from './gemini';
import { EngineError, type Engine } from './common';

export { EngineError, parseJson, type Engine } from './common';

export async function getEngine(settings: Settings, onProgress?: (msg: string) => void): Promise<Engine> {
  switch (settings.engine) {
    case 'nano':
      return nanoEngine(onProgress);
    case 'gemini':
      if (!settings.geminiKey) throw new EngineError('No Gemini API key yet.', 'Add one in Settings, or switch to On-device.');
      return geminiEngine(settings.geminiKey, settings.geminiModel);
    case 'claude':
      if (!settings.claudeKey) throw new EngineError('No Claude API key yet.', 'Add one in Settings, or switch to On-device.');
      // Loaded on demand: the Anthropic SDK is most of the bundle.
      return (await import('./claude')).claudeEngine(settings.claudeKey, settings.claudeModel);
  }
}
