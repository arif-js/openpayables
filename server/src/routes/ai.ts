import { Router, Response } from 'express';
import { z } from 'zod';
import { authenticate } from '../middleware/auth';
import { rateLimit } from '../middleware/security';
import { AuthenticatedRequest } from '../types';
import { config } from '../config';
import { AI_PROVIDER_PRESETS } from '../services/ai/extractor';
import { HostedLlmAdapter } from '../services/ai/adapters/HostedLlmAdapter';
import { ByokProviderPreset } from '../services/ai/types';

const router = Router();

const testAiSchema = z.object({
  providerPreset: z.enum(['gemini', 'openai', 'groq', 'deepseek', 'openrouter']),
  apiKey: z.string().min(8, 'API key is required to test connection'),
  model: z.string().optional(),
});

// GET /api/ai/status — Returns non-sensitive server AI capability metadata
router.get('/status', authenticate, (_req: AuthenticatedRequest, res: Response) => {
  const serverKeyConfigured = Boolean(config.ai.apiKey);
  const effectiveServerMode =
    config.ai.provider === 'hosted' && serverKeyConfigured
      ? 'hosted'
      : config.ai.provider === 'ollama'
      ? 'ollama'
      : 'demo';

  res.json({
    demoMode: config.isDemoMode,
    effectiveServerMode,
    serverKeyConfigured,
    serverModel:
      effectiveServerMode === 'ollama'
        ? config.ai.ollamaModel
        : effectiveServerMode === 'hosted'
        ? config.ai.model
        : 'heuristic-demo',
    presets: Object.values(AI_PROVIDER_PRESETS).map((p) => ({
      id: p.id,
      label: p.label,
      defaultModel: p.defaultModel,
    })),
  });
});

// POST /api/ai/test — Verifies a user-supplied BYOK key in-memory without persisting it
router.post(
  '/test',
  authenticate,
  rateLimit({ windowMs: 60_000, max: 10, message: 'Too many key test attempts. Please wait a minute.' }),
  async (req: AuthenticatedRequest, res: Response) => {
    const parsed = testAiSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(422).json({
        message: parsed.error.errors[0]?.message || 'Invalid AI configuration.',
      });
      return;
    }

    const { providerPreset, apiKey, model } = parsed.data;
    const presetMeta = AI_PROVIDER_PRESETS[providerPreset as Exclude<ByokProviderPreset, 'demo' | 'server_default'>];

    const adapter = new HostedLlmAdapter({
      apiKey,
      baseUrl: presetMeta.baseUrl,
      model: model?.trim() || presetMeta.defaultModel,
      providerLabel: presetMeta.id,
    });

    const sampleProbe = [
      'INVOICE',
      'Apex Office Solutions',
      'Invoice #: INV-TEST-100',
      'PO #: PO-2026-001',
      'Date: 2026-11-01',
      '1x Ergonomic Chair @ $300.00 = $300.00',
      'Subtotal: $300.00',
      'Tax: $30.00',
      'Total Amount Due: $330.00',
    ].join('\n');

    const start = Date.now();
    try {
      const extraction = await adapter.extractInvoice(sampleProbe);
      res.json({
        ok: true,
        providerUsed: extraction.providerUsed,
        extractedInvoiceNumber: extraction.invoiceNumber,
        extractedTotal: extraction.totalAmount,
        latencyMs: Date.now() - start,
      });
    } catch (err: any) {
      res.status(422).json({
        ok: false,
        message: err.message || 'Failed to verify API key with provider.',
      });
    }
  }
);

export default router;
