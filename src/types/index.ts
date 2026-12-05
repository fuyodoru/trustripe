export type ActorType = 'human_session' | 'authorized_agent' | 'unverified_actor';
export type Decision = 'ALLOW' | 'STEP_UP' | 'BLOCK';
export interface BankingContext {
  source: 'obp-mcp' | 'obp-rest' | 'fixture'; currency: string; balanceMinor: number | null;
  averageTransactionMinor: number | null; spendingLast24hMinor: number | null;
  recentTransactionCount: number; knownMerchants: string[]; lastUpdated: string;
}
export interface RiskAssessment {
  score: number; factors: {code: string; description: string; impact: number; source: string}[];
  financialWarning?: string;
}
export type BillingInterval = 'month';
export interface Cart { merchantId: string; category: string; currency: string; amountMinor: number; subscription: boolean; billingInterval?: BillingInterval; items: {productId: string; name: string; quantity: number; unitMinor: number}[]; fees?: {label:string;amountMinor:number}[] }
export interface MandateClaims {
  iss: string; sub: string; aud: string; agentId: string; jti: string; iat: number; exp: number;
  maxTransactionMinor: number; maxTotalMinor: number; currency: string; allowedCategories: string[];
  allowedMerchantIds: string[]; allowSubscriptions: boolean; maxPurchases: number; minRemainingMinor: number;
}
export interface Telemetry { automated?: boolean; locationAnomaly?: boolean; recentAttempts?: number }
export interface TimelineEvent {at: string; title: string; detail: string}
export interface CheckoutDecision {
  transactionId: string; actorType: ActorType; verifiedAgentId?: string; authorityValid: boolean; authorityViolations: string[];
  risk: RiskAssessment | null; decision: Decision; reasons: string[];
  paymentIntentId?: string; paymentStatus?: string;
}
export interface Transaction extends CheckoutDecision {
  customerId: string; requestId: string; requestHash: string; cart: Cart; banking: BankingContext | null;
  bankingStatus: string; mandateId?: string; mandateChecks: string[]; timeline: TimelineEvent[];
  paymentMode: 'stripe-test' | 'simulation' | 'not-created'; captureMethod?: 'manual' | 'automatic';
  createdAt: string;
}
export interface PaymentResult { id?: string; status: string; clientSecret?: string; mode: 'stripe-test' | 'simulation'; offSession?: boolean }
export interface Session {customerId: string; sessionId: string}
export interface MandateRecord {id: string; customerId: string; agentId: string; claims: MandateClaims; token: string; revoked: number; spentMinor: number; reservedMinor: number; purchases: number; reservedPurchases: number}
