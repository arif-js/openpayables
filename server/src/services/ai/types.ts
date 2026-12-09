export interface ExtractedLineItem {
  lineNumber?: number;
  description: string;
  quantity: number;
  unitPrice: number;
  totalAmount: number;
}

export type ByokProviderPreset =
  | 'demo'
  | 'server_default'
  | 'gemini'
  | 'openai'
  | 'groq'
  | 'deepseek'
  | 'openrouter';

export interface RuntimeAiOptions {
  providerPreset?: ByokProviderPreset;
  apiKey?: string;
  model?: string;
}

export interface ImageAttachmentInput {
  mimeType: string;
  base64: string;
}

export interface InvoiceExtractionResult {
  supplierName?: string;
  invoiceNumber?: string;
  poNumber?: string;
  issueDate?: string;
  dueDate?: string;
  currency?: string;
  subtotal?: number;
  taxAmount?: number;
  totalAmount?: number;
  lineItems: ExtractedLineItem[];
  confidenceScore: number;
  confidenceNote?: string;
  rawResponse?: string;
  providerUsed?: string;
}

export interface ExtractionProvider {
  extractInvoice(
    text: string,
    fileName?: string,
    imageInput?: ImageAttachmentInput
  ): Promise<InvoiceExtractionResult>;
}
