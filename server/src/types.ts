import { Request } from 'express';

export type UserRole = 'admin' | 'approver' | 'member';

export interface AuthUser {
  id: string;
  organizationId: string;
  name: string;
  email: string;
  role: UserRole;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthUser;
}
