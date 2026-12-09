import {
  ExtractionProvider,
  ImageAttachmentInput,
  InvoiceExtractionResult,
} from '../types';
import { invoiceExtractionSchema } from '../schema';
import { config } from '../../../config';

export interface HostedLlmAdapterOptions {
  apiKey?: string;
  baseUrl?: string;
  model?: string;
  providerLabel?: string;
}

function stripJsonCodeFence(raw: string): string {
  const trimmed = raw.trim();
  const match = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return match ? match[1].trim() : trimmed;
}

function redactSecret(text: string, secret: string): string {
  if (!secret) return text;
  return text.split(secret).join('[REDACTED]').slice(0, 280);
}

export class HostedLlmAdapter implements ExtractionProvider {
  private apiKey: string;
  private baseUrl: string;
  private model: string;
  private providerLabel: string;

  constructor(opts?: HostedLlmAdapterOptions) {
    this.apiKey = (opts?.apiKey ?? config.ai.apiKey).trim();
    this.baseUrl = (opts?.baseUrl ?? config.ai.baseUrl).replace(/\/+$/, '');
    this.model = (opts?.model ?? config.ai.model).trim();
    this.providerLabel = opts?.providerLabel ?? 'hosted';
  }

  async extractInvoice(
    text: string,
    _fileName?: string,
    imageInput?: ImageAttachmentInput
  ): Promise<InvoiceExtractionResult> {
    if (!this.apiKey) {
      throw new Error('No API key configured for hosted LLM provider.');
    }

    const instructions = `You are an expert accounts payable invoice extraction engine.
Analyze the provided invoice ${imageInput ? 'image and any accompanying OCR text' : 'text'} and extract key financial fields into strict JSON.

Rules:
1. Extract the supplier/vendor name.
2. Extract the invoice number.
3. Extract any referenced Purchase Order (PO) number if present.
4. Extract issue date and due date (format YYYY-MM-DD if possible).
5. Extract currency code (3 uppercase letters, e.g. USD, EUR).
6. Extract subtotal, tax amount, and total amount as numbers.
7. Extract all line items with: description, quantity (number), unitPrice (number), totalAmount (number).
8. Provide a confidenceScore between 0.0 and 1.0 and a brief confidenceNote.
${
  !imageInput
    ? `\nInvoice OCR text:\n---\n${text}\n---\n`
    : text
    ? `\nDocument context: ${text}\n`
    : ''
}
Respond ONLY with a valid JSON object matching this schema:
{
  "supplierName": string,
  "invoiceNumber": string,
  "poNumber": string,
  "issueDate": string,
  "dueDate": string,
  "currency": string,
  "subtotal": number,
  "taxAmount": number,
  "totalAmount": number,
  "lineItems": [
    {
      "description": string,
      "quantity": number,
      "unitPrice": number,
      "totalAmount": number
    }
  ],
  "confidenceScore": number,
  "confidenceNote": string
}`;

    const userContent: any = imageInput
      ? [
          { type: 'text', text: instructions },
          {
            type: 'image_url',
            image_url: {
              url: `data:${imageInput.mimeType};base64,${imageInput.base64}`,
            },
          },
        ]
      : instructions;

    const response = await fetch(`${this.baseUrl}/chat/completions`, {
      method: 'POST',
      signal: AbortSignal.timeout(24_000),
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        model: this.model,
        messages: [
          {
            role: 'system',
            content: 'You are a precise invoice extraction system that returns only JSON.',
          },
          { role: 'user', content: userContent },
        ],
        response_format: { type: 'json_object' },
        temperature: 0.1,
      }),
    });

    if (!response.ok) {
      const errText = await response.text();
      throw new Error(
        `${this.providerLabel} API error (${response.status}): ${redactSecret(errText, this.apiKey)}`
      );
    }

    const json = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const rawContent = stripJsonCodeFence(json.choices?.[0]?.message?.content || '{}');
    const parsed = JSON.parse(rawContent);

    const validated = invoiceExtractionSchema.parse(parsed);

    return {
      ...validated,
      rawResponse: rawContent,
      providerUsed: `${this.providerLabel}:${this.model}${imageInput ? ':vision' : ''}`,
    };
  }
}
