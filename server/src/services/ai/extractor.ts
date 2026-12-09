import {
  ByokProviderPreset,
  ExtractionProvider,
  ImageAttachmentInput,
  InvoiceExtractionResult,
  RuntimeAiOptions,
} from './types';
import { HostedLlmAdapter } from './adapters/HostedLlmAdapter';
import { OllamaAdapter } from './adapters/OllamaAdapter';
import { MockExtractionAdapter } from './adapters/MockExtractionAdapter';
import { config } from '../../config';

export interface ProviderPresetMeta {
  id: Exclude<ByokProviderPreset, 'demo' | 'server_default'>;
  label: string;
  baseUrl: string;
  defaultModel: string;
}

/**
 * SSRF-safe allowlist of cloud OpenAI-compatible AI endpoints for user-supplied keys (BYOK).
 * Arbitrary client-supplied URLs are intentionally not accepted over public HTTP headers.
 */
export const AI_PROVIDER_PRESETS: Record<
  Exclude<ByokProviderPreset, 'demo' | 'server_default'>,
  ProviderPresetMeta
> = {
  gemini: {
    id: 'gemini',
    label: 'Google Gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    defaultModel: 'gemini-2.0-flash',
  },
  openai: {
    id: 'openai',
    label: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4o-mini',
  },
  groq: {
    id: 'groq',
    label: 'Groq',
    baseUrl: 'https://api.groq.com/openai/v1',
    defaultModel: 'llama-3.3-70b-versatile',
  },
  deepseek: {
    id: 'deepseek',
    label: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com',
    defaultModel: 'deepseek-chat',
  },
  openrouter: {
    id: 'openrouter',
    label: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    defaultModel: 'google/gemini-2.0-flash-001',
  },
};

export class InvoiceExtractionService {
  private resolveProvider(runtimeOpts?: RuntimeAiOptions): ExtractionProvider {
    const preset = runtimeOpts?.providerPreset;
    const runtimeKey = runtimeOpts?.apiKey?.trim();

    if (preset === 'demo') {
      return new MockExtractionAdapter();
    }

    if (
      preset &&
      preset !== 'server_default' &&
      Object.prototype.hasOwnProperty.call(AI_PROVIDER_PRESETS, preset) &&
      runtimeKey
    ) {
      const meta = AI_PROVIDER_PRESETS[preset];
      return new HostedLlmAdapter({
        apiKey: runtimeKey,
        baseUrl: meta.baseUrl,
        model: runtimeOpts?.model?.trim() || meta.defaultModel,
        providerLabel: meta.id,
      });
    }

    // Fall back to server environment configuration
    if (config.ai.provider === 'hosted' && config.ai.apiKey) {
      return new HostedLlmAdapter({ providerLabel: 'server-hosted' });
    }
    if (config.ai.provider === 'ollama') {
      return new OllamaAdapter();
    }

    return new MockExtractionAdapter();
  }

  async extract(
    text: string,
    fileName?: string,
    runtimeOpts?: RuntimeAiOptions,
    imageInput?: ImageAttachmentInput
  ): Promise<InvoiceExtractionResult> {
    const provider = this.resolveProvider(runtimeOpts);

    try {
      const res = await provider.extractInvoice(text, fileName, imageInput);
      return {
        ...res,
        providerUsed: res.providerUsed || 'demo',
      };
    } catch (err: any) {
      console.warn(`[Extraction] Primary adapter failed. Falling back to heuristic demo extractor.`);
      const fallback = new MockExtractionAdapter();
      const result = await fallback.extractInvoice(text, fileName);
      return {
        ...result,
        confidenceScore: 0.65,
        confidenceNote: `Fallback demo parser (${err.message})`,
        providerUsed: 'demo-fallback',
      };
    }
  }
}

export const invoiceExtractor = new InvoiceExtractionService();
