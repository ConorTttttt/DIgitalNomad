/**
 * Server-side API proxy guardrails:
 * - Same-origin & client-header verification (blocks cross-site abuse of paid API proxies)
 * - Optional static bearer token gate (`API_PROXY_TOKEN`) for hosted deployments
 * - Per-client sliding-window rate limiter
 * - Daily UTC request budget circuit breaker for cost control
 */

export interface ProxyOriginCheckInput {
  origin?: string;
  host?: string;
  forwardedHost?: string;
  clientHeader?: string;
  authorization?: string;
  requiredProxyToken?: string;
  appUrl?: string;
}

export interface ProxyOriginCheckResult {
  allowed: boolean;
  status: number;
  error?: string;
}

function normalizeHost(raw?: string): string {
  if (!raw) return '';
  return raw.split(',')[0].trim().toLowerCase();
}

export function verifyProxyRequestAuth(input: ProxyOriginCheckInput): ProxyOriginCheckResult {
  // 1. If the operator configured an explicit API_PROXY_TOKEN, require a matching Bearer token
  const requiredToken = (input.requiredProxyToken || '').trim();
  if (requiredToken.length > 0) {
    const auth = (input.authorization || '').trim();
    const expected = `Bearer ${requiredToken}`;
    if (auth !== expected) {
      return {
        allowed: false,
        status: 401,
        error: 'Authorised proxy token required for this endpoint.',
      };
    }
  }

  // 2. Require explicit NomadHQ client header so plain cross-site form/navigation calls cannot hit the proxy
  if ((input.clientHeader || '').trim().toLowerCase() !== 'web') {
    return {
      allowed: false,
      status: 403,
      error: 'Missing or invalid NomadHQ client request header.',
    };
  }

  // 3. When an Origin header is present (browser requests), enforce same-origin host match
  const rawOrigin = (input.origin || '').trim();
  if (rawOrigin) {
    let originHost = '';
    try {
      originHost = new URL(rawOrigin).host.toLowerCase();
    } catch {
      return {
        allowed: false,
        status: 403,
        error: 'Malformed request Origin header.',
      };
    }

    const allowedHosts = new Set<string>();
    const hostHeader = normalizeHost(input.host);
    const forwardedHost = normalizeHost(input.forwardedHost);
    if (hostHeader) allowedHosts.add(hostHeader);
    if (forwardedHost) allowedHosts.add(forwardedHost);
    if (input.appUrl) {
      try {
        allowedHosts.add(new URL(input.appUrl).host.toLowerCase());
      } catch {
        // Ignore malformed APP_URL
      }
    }

    if (allowedHosts.size > 0 && !allowedHosts.has(originHost)) {
      return {
        allowed: false,
        status: 403,
        error: 'Cross-origin requests to NomadHQ API proxies are not permitted.',
      };
    }
  }

  return { allowed: true, status: 200 };
}

export interface RateLimitDecision {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

/**
 * Pure in-memory sliding-window rate limiter keyed by client IP + route bucket.
 */
export class SlidingWindowRateLimiter {
  private readonly buckets = new Map<string, number[]>();

  constructor(
    private readonly maxRequests: number,
    private readonly windowMs: number
  ) {}

  check(key: string, nowMs = Date.now()): RateLimitDecision {
    const cutoff = nowMs - this.windowMs;
    const existing = this.buckets.get(key) || [];
    const recent = existing.filter((ts) => ts > cutoff);

    if (recent.length >= this.maxRequests) {
      this.buckets.set(key, recent);
      const oldestInWindow = recent[0];
      const retryAfterMs = Math.max(1000, oldestInWindow + this.windowMs - nowMs);
      return {
        allowed: false,
        remaining: 0,
        retryAfterSeconds: Math.ceil(retryAfterMs / 1000),
      };
    }

    recent.push(nowMs);
    this.buckets.set(key, recent);

    // Opportunistic pruning if many distinct keys accumulate
    if (this.buckets.size > 500) {
      for (const [k, timestamps] of this.buckets.entries()) {
        if (timestamps.every((ts) => ts <= cutoff)) {
          this.buckets.delete(k);
        }
      }
    }

    return {
      allowed: true,
      remaining: Math.max(0, this.maxRequests - recent.length),
      retryAfterSeconds: 0,
    };
  }
}

export interface DailyBudgetDecision {
  allowed: boolean;
  used: number;
  limit: number;
  dayKey: string;
}

/**
 * Server-wide UTC daily request budget cap to protect against runaway API spend.
 */
export class DailyRequestBudget {
  private currentDayKey = '';
  private usedCount = 0;

  constructor(private readonly dailyLimit: number) {}

  consume(nowMs = Date.now()): DailyBudgetDecision {
    const dayKey = new Date(nowMs).toISOString().slice(0, 10);
    if (dayKey !== this.currentDayKey) {
      this.currentDayKey = dayKey;
      this.usedCount = 0;
    }

    if (this.dailyLimit <= 0) {
      return { allowed: false, used: this.usedCount, limit: 0, dayKey };
    }

    if (this.usedCount >= this.dailyLimit) {
      return {
        allowed: false,
        used: this.usedCount,
        limit: this.dailyLimit,
        dayKey,
      };
    }

    this.usedCount += 1;
    return {
      allowed: true,
      used: this.usedCount,
      limit: this.dailyLimit,
      dayKey,
    };
  }

  getStatus(nowMs = Date.now()): DailyBudgetDecision {
    const dayKey = new Date(nowMs).toISOString().slice(0, 10);
    const used = dayKey === this.currentDayKey ? this.usedCount : 0;
    return {
      allowed: used < this.dailyLimit,
      used,
      limit: this.dailyLimit,
      dayKey,
    };
  }
}
