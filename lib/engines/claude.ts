import Anthropic from '@anthropic-ai/sdk';
import { betaJSONSchemaOutputFormat } from '@anthropic-ai/sdk/helpers/beta/json-schema';
import { EngineError, type Engine } from './common';

import { CLAUDE_DEFAULT } from './models';

export function claudeEngine(apiKey: string, model = CLAUDE_DEFAULT): Engine {
  // The key is the user's own, stored only in this browser's extension storage.
  const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true });

  return {
    id: 'claude',
    model,
    maxChars: 600_000,
    async complete<T>(system: string, user: string, schema: object, signal?: AbortSignal) {
      try {
        const msg = await client.beta.messages.parse(
          {
            model,
            max_tokens: 16000,
            // If a safety classifier declines, retry on a fallback model inside the same call.
            betas: ['server-side-fallback-2026-07-01'],
            fallbacks: 'default',
            system,
            messages: [{ role: 'user', content: user }],
            output_config: {
              effort: 'medium',
              format: betaJSONSchemaOutputFormat(schema as { type: 'object' }),
            },
          },
          { signal },
        );
        if (msg.stop_reason === 'refusal') throw new EngineError('Claude declined to analyze this page.');
        if (msg.stop_reason === 'max_tokens') throw new EngineError('The answer was cut off.', 'Try again.');
        if (msg.parsed_output == null) throw new EngineError('Claude returned an answer that did not match the expected format.');
        return msg.parsed_output as T;
      } catch (e) {
        if (e instanceof EngineError) throw e;
        if (e instanceof Anthropic.AuthenticationError) throw new EngineError('Claude rejected the API key.', 'Check the key in Settings.');
        if (e instanceof Anthropic.PermissionDeniedError) throw new EngineError("This API key can't use that model.", 'Pick another model in Settings.');
        if (e instanceof Anthropic.RateLimitError) throw new EngineError('Claude rate limit reached.', 'Wait a moment and retry.');
        if (e instanceof Anthropic.APIUserAbortError) throw e;
        if (e instanceof Anthropic.APIConnectionError) throw new EngineError("Couldn't reach the Claude API.", 'Check your connection.');
        if (e instanceof Anthropic.APIError) throw new EngineError(`Claude error ${e.status ?? ''}: ${e.message}`);
        throw e;
      }
    },
  };
}
