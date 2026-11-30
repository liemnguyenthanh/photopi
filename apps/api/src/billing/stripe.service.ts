import {
  BadRequestException,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'crypto';
import { AppConfig } from '@photopi/config';
import {
  CreateCheckoutSessionResponse,
  CreatePortalSessionResponse,
} from '@photopi/contracts';
import { APP_CONFIG } from '../config/app-config.module';

export interface CreateStripeCheckoutInput {
  workspaceId: string;
  planCode: string;
  planName: string;
  priceCents: number;
  currency: string;
  interval: 'MONTHLY' | 'YEARLY';
  stripePriceId?: string | null;
  stripeCustomerId?: string | null;
}

@Injectable()
export class StripeService {
  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  isConfigured(): boolean {
    return Boolean(this.config.stripeSecretKey);
  }

  verifyWebhookSignature(
    rawBody: Buffer | string,
    signatureHeader: string | undefined,
    webhookSecret: string,
    toleranceSeconds = 300,
  ): void {
    if (!signatureHeader) {
      throw new UnauthorizedException('Missing Stripe-Signature header');
    }

    const parts = signatureHeader.split(',').map((p) => p.trim());
    let timestamp: string | undefined;
    const signatures: string[] = [];

    for (const part of parts) {
      const [key, value] = part.split('=');
      if (key === 't' && value) {
        timestamp = value;
      } else if (key === 'v1' && value) {
        signatures.push(value);
      }
    }

    if (!timestamp || signatures.length === 0) {
      throw new UnauthorizedException('Malformed Stripe-Signature header');
    }

    const timestampNum = Number(timestamp);
    if (!Number.isFinite(timestampNum)) {
      throw new UnauthorizedException('Invalid Stripe-Signature timestamp');
    }

    const nowSeconds = Math.floor(Date.now() / 1000);
    if (Math.abs(nowSeconds - timestampNum) > toleranceSeconds) {
      throw new UnauthorizedException(
        'Stripe-Signature timestamp outside tolerance',
      );
    }

    const payload = Buffer.isBuffer(rawBody)
      ? rawBody.toString('utf8')
      : rawBody;
    const signedPayload = `${timestamp}.${payload}`;
    const expectedSig = createHmac('sha256', webhookSecret)
      .update(signedPayload, 'utf8')
      .digest('hex');
    const expectedBuf = Buffer.from(expectedSig, 'utf8');

    const matched = signatures.some((sig) => {
      const sigBuf = Buffer.from(sig, 'utf8');
      if (sigBuf.length !== expectedBuf.length) return false;
      return timingSafeEqual(sigBuf, expectedBuf);
    });

    if (!matched) {
      throw new UnauthorizedException('Invalid Stripe-Signature');
    }
  }

  async createCheckoutSession(
    input: CreateStripeCheckoutInput,
  ): Promise<CreateCheckoutSessionResponse> {
    if (!this.config.stripeSecretKey) {
      const sessionId = `mock_cs_${Date.now()}`;
      return {
        url: `${this.config.appUrl ?? 'http://localhost:3000'}/dashboard/billing?checkout=success&session_id=${sessionId}`,
        sessionId,
        mode: 'mock',
      };
    }

    const params = new URLSearchParams();
    params.set('mode', 'subscription');
    params.set(
      'success_url',
      this.config.stripeSuccessUrl ??
        `${this.config.appUrl ?? 'http://localhost:3000'}/dashboard/billing?checkout=success`,
    );
    params.set(
      'cancel_url',
      this.config.stripeCancelUrl ??
        `${this.config.appUrl ?? 'http://localhost:3000'}/dashboard/billing?checkout=canceled`,
    );
    params.set('client_reference_id', input.workspaceId);
    params.set('metadata[workspaceId]', input.workspaceId);
    params.set('metadata[planCode]', input.planCode);
    params.set('subscription_data[metadata][workspaceId]', input.workspaceId);
    params.set('subscription_data[metadata][planCode]', input.planCode);

    if (input.stripeCustomerId) {
      params.set('customer', input.stripeCustomerId);
    }

    if (input.stripePriceId) {
      params.set('line_items[0][price]', input.stripePriceId);
      params.set('line_items[0][quantity]', '1');
    } else {
      params.set('line_items[0][price_data][currency]', input.currency);
      params.set(
        'line_items[0][price_data][unit_amount]',
        String(input.priceCents),
      );
      params.set(
        'line_items[0][price_data][recurring][interval]',
        input.interval === 'YEARLY' ? 'year' : 'month',
      );
      params.set(
        'line_items[0][price_data][product_data][name]',
        `PhotoPi ${input.planName}`,
      );
      params.set('line_items[0][quantity]', '1');
    }

    const response = await fetch(
      'https://api.stripe.com/v1/checkout/sessions',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.config.stripeSecretKey}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: params.toString(),
      },
    );

    const data = (await response.json()) as {
      id?: string;
      url?: string;
      error?: { message?: string };
    };

    if (!response.ok || !data.url || !data.id) {
      throw new BadRequestException(
        data.error?.message || 'Failed to create Stripe checkout session',
      );
    }

    return {
      url: data.url,
      sessionId: data.id,
      mode: 'stripe',
    };
  }

  async createPortalSession(
    stripeCustomerId?: string | null,
  ): Promise<CreatePortalSessionResponse> {
    const returnUrl = `${this.config.appUrl ?? 'http://localhost:3000'}/dashboard/billing`;

    if (!this.config.stripeSecretKey || !stripeCustomerId) {
      return {
        url: returnUrl,
        mode: 'mock',
      };
    }

    const params = new URLSearchParams();
    params.set('customer', stripeCustomerId);
    params.set('return_url', returnUrl);

    const response = await fetch(
      'https://api.stripe.com/v1/billing_portal/sessions',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.config.stripeSecretKey}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: params.toString(),
      },
    );

    const data = (await response.json()) as {
      url?: string;
      error?: { message?: string };
    };

    if (!response.ok || !data.url) {
      throw new BadRequestException(
        data.error?.message || 'Failed to create Stripe billing portal session',
      );
    }

    return {
      url: data.url,
      mode: 'stripe',
    };
  }
}
