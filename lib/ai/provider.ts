import { createOpenAI } from '@ai-sdk/openai';
import { generateText, NoObjectGeneratedError, tool } from 'ai';
import type { z } from 'zod';

export class AIConfigurationError extends Error {
  constructor(message = 'AI_API_KEY is not configured. Add the server-side AI provider settings.') {
    super(message);
    this.name = 'AIConfigurationError';
  }
}

export class AITimeoutError extends Error {
  constructor(message = 'The model did not finish within the request budget.') {
    super(message);
    this.name = 'AITimeoutError';
  }
}

function readPositiveInt(value: string | undefined, fallback: number) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback;
}

// One stage must fit inside a single serverless invocation (60s on Vercel Hobby),
// so the output budget and the abort deadline are deliberately coupled.
const DEFAULT_MAX_OUTPUT_TOKENS = readPositiveInt(process.env.AI_MAX_OUTPUT_TOKENS, 8_000);
const DEFAULT_TIMEOUT_MS = readPositiveInt(process.env.AI_REQUEST_TIMEOUT_MS, 55_000);

export function getModel() {
  const apiKey = process.env.AI_API_KEY;
  if (!apiKey) throw new AIConfigurationError();
  const provider = createOpenAI({
    apiKey,
    baseURL: process.env.AI_BASE_URL || undefined,
  });
  // Chat Completions keeps compatibility with OpenAI-compatible gateways.
  return provider.chat(process.env.AI_MODEL || 'gpt-4o-mini');
}

export async function generateStructured<T extends z.ZodTypeAny>(options: {
  schema: T;
  system: string;
  prompt: string;
  temperature?: number;
  maxOutputTokens?: number;
  timeoutMs?: number;
}) {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const result = await generateText({
      model: getModel(),
      tools: {
        submit_result: tool({
          description: 'Submit the complete structured result for this stage.',
          inputSchema: options.schema,
          strict: true,
        }),
      },
      toolChoice: { type: 'tool', toolName: 'submit_result' },
      providerOptions: { openai: { parallelToolCalls: false } },
      system: options.system,
      prompt: options.prompt,
      temperature: options.temperature ?? 0.2,
      maxOutputTokens: options.maxOutputTokens ?? DEFAULT_MAX_OUTPUT_TOKENS,
      abortSignal: controller.signal,
      maxRetries: 0,
    });
    const toolCall = result.toolCalls[0];
    if (!toolCall || toolCall.dynamic || toolCall.toolName !== 'submit_result') {
      throw new NoObjectGeneratedError({
        message: 'No object generated: the provider did not return valid structured tool arguments.',
        text: result.text,
        response: result.response,
        usage: result.usage,
        finishReason: result.finishReason,
        cause: toolCall?.error instanceof Error ? toolCall.error : undefined,
      });
    }
    return { object: toolCall.input as z.infer<T>, usage: result.usage };
  } catch (error) {
    if (error instanceof Error && 'statusCode' in error) {
      console.error('[ai-provider] request failed', {
        statusCode: (error as { statusCode?: number }).statusCode,
        name: error.name,
        message: error.message.slice(0, 240),
        cause: error.cause instanceof Error ? error.cause.message.slice(0, 240) : undefined,
      });
    }
    if (controller.signal.aborted) {
      throw new AITimeoutError(`The model did not finish within ${Math.round(timeoutMs / 1000)}s. Retry the run to continue.`);
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}
