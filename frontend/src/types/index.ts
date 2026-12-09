export type UserRole = 'admin' | 'approver' | 'member';

export interface OrganizationSettings {
  tolerance_amount?: number;
  tolerance_percentage?: number;
}

export interface Organization {
  id: string;
  name: string;
  currency: string;
  settings: OrganizationSettings;
  created_at?: string;
  updated_at?: string;
}

export interface User {
  id: string;
  organization_id: string;
  name: string;
  email: string;
  role: UserRole;
  organization?: Organization;
  created_at?: string;
}

export interface AuthResponse {
  message: string;
  user: User;
  token: string;
}

export interface Supplier {
  id: string;
  name: string;
  email?: string | null;
  taxId?: string | null;
  bankDetails?: string | null;
  address?: string | null;
  createdAt?: string;
  _count?: {
    purchaseOrders?: number;
    invoices?: number;
  };
}

export interface PurchaseOrderLine {
  id: string;
  lineNumber: number;
  description: string;
  quantity: number;
  unitPrice: number;
  totalAmount: number;
}

export interface GoodsReceiptLine {
  id: string;
  purchaseOrderLineId: string;
  quantityReceived: number;
  notes?: string | null;
}

export interface GoodsReceipt {
  id: string;
  receiptNumber: string;
  receivedDate: string;
  notes?: string | null;
  lines: GoodsReceiptLine[];
}

export interface PurchaseOrder {
  id: string;
  supplierId: string;
  poNumber: string;
  status: string;
  issueDate: string;
  currency: string;
  subtotal: number;
  taxAmount: number;
  totalAmount: number;
  notes?: string | null;
  supplier?: Supplier;
  lines: PurchaseOrderLine[];
  goodsReceipts?: GoodsReceipt[];
}

export interface InvoiceLine {
  id: string;
  lineNumber: number;
  description: string;
  quantity: number;
  unitPrice: number;
  totalAmount: number;
  purchaseOrderLineId?: string | null;
}

export interface ApprovalStep {
  id: string;
  assignedRole: string;
  status: 'pending' | 'approved' | 'rejected' | 'sent_back';
  comment?: string | null;
  stepOrder: number;
  actionedAt?: string | null;
  actionedByUser?: {
    id: string;
    name: string;
    role: string;
  } | null;
}

export interface ExtractionRunSummary {
  id: string;
  provider: string;
  confidenceScore?: number | null;
  latencyMs?: number | null;
  createdAt?: string;
}

export interface Invoice {
  id: string;
  organizationId: string;
  supplierId?: string | null;
  purchaseOrderId?: string | null;
  invoiceNumber?: string | null;
  status: 'processing' | 'needs_manual_entry' | 'pending_approval' | 'approved' | 'rejected';
  matchStatus: 'unmatched' | 'matched_2way' | 'matched_3way' | 'mismatched';
  matchReasons?: string | null;
  isDuplicate: boolean;
  duplicateOfInvoiceId?: string | null;
  issueDate?: string | null;
  dueDate?: string | null;
  currency: string;
  subtotal?: number | null;
  taxAmount?: number | null;
  totalAmount?: number | null;
  rawText?: string | null;
  filePath?: string | null;
  fileName?: string | null;
  createdAt: string;
  supplier?: Supplier | null;
  purchaseOrder?: PurchaseOrder | null;
  lines: InvoiceLine[];
  approvalSteps?: ApprovalStep[];
  extractionRuns?: ExtractionRunSummary[];
}

export interface ServerAiStatus {
  demoMode: boolean;
  effectiveServerMode: 'demo' | 'hosted' | 'ollama';
  serverKeyConfigured: boolean;
  serverModel: string;
  presets: Array<{
    id: string;
    label: string;
    defaultModel: string;
  }>;
}

export interface TeamMember {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  createdAt: string;
}

export interface ApprovalRuleItem {
  id: string;
  organizationId: string;
  name: string;
  minAmount: number;
  maxAmount: number | null;
  requiredRole: 'approver' | 'admin';
  stepOrder: number;
  isActive: boolean;
}

export interface DashboardMetrics {
  pendingCount: number;
  pendingAmount: number;
  approvedCount: number;
  approvedAmount: number;
  mismatchedCount: number;
  rejectedCount: number;
  totalInvoices: number;
  suppliersCount: number;
  poCount: number;
}
