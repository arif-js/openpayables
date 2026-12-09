import {
  ExtractionProvider,
  ImageAttachmentInput,
  InvoiceExtractionResult,
} from '../types';
import { invoiceExtractionSchema } from '../schema';
import { config } from '../../../config';

function stripJsonCodeFence(raw: string): string {
  const trimmed = raw.trim();
  const match = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return match ? match[1].trim() : trimmed;
}

export class OllamaAdapter implements ExtractionProvider {
  private baseUrl: string;
  private model: string;

  constructor() {
    this.baseUrl = config.ai.ollamaBaseUrl;
    this.model = config.ai.ollamaModel;
  }

  async extractInvoice(
    text: string,
    _fileName?: string,
    imageInput?: ImageAttachmentInput
  ): Promise<InvoiceExtractionResult> {
    const prompt = `Extract structured invoice details into a JSON object:
${imageInput ? 'Analyze the attached scanned invoice image.' : `Invoice text:\n${text}`}

Format JSON:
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
  "lineItems": [{ "description": string, "quantity": number, "unitPrice": number, "totalAmount": number }],
  "confidenceScore": number,
  "confidenceNote": string
}`;

    const payload: Record<string, any> = {
      model: this.model,
      prompt,
      format: 'json',
      stream: false,
      options: { temperature: 0.1 },
    };

    if (imageInput) {
      payload.images = [imageInput.base64];
    }

    const response = await fetch(`${this.baseUrl}/api/generate`, {
      method: 'POST',
      signal: AbortSignal.timeout(90_000),
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      throw new Error(`Ollama connection error (${response.status}): ${response.statusText}`);
    }

    const data = (await response.json()) as { response?: string };
    const rawContent = stripJsonCodeFence(data.response || '{}');
    const parsed = JSON.parse(rawContent);

    const validated = invoiceExtractionSchema.parse(parsed);

    return {
      ...validated,
      rawResponse: rawContent,
      providerUsed: `ollama:${this.model}${imageInput ? ':vision' : ''}`,
    };
  }
}
