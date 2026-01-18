export interface TransactionContext {
  amount: number;
  currency?: string;
  merchantId?: string;
  ipAddress?: string;
  deviceId?: string;
}

export interface UserContext {
  age?: number | null;
  region?: string | null;
}

export interface EvaluationContext {
  transaction: TransactionContext;
  user: UserContext;
  metadata?: Record<string, any>;
  timestamp: string;
}
