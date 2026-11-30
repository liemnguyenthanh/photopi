import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { createHmac } from 'crypto';
import * as jwt from 'jsonwebtoken';
import {
  HttpException,
  HttpStatus,
  UnauthorizedException,
} from '@nestjs/common';
import { FastifyRequest, FastifyReply } from 'fastify';
import { AppConfig } from '@photopi/config';
import { PrismaService } from '../prisma/prisma.service';
import { WorkspacesService } from '../workspaces/workspaces.service';
import { BillingService } from './billing.service';
import { QuotaMiddleware } from './quota.middleware';
import { StripeService } from './stripe.service';

const baseConfig: AppConfig = {
  databaseUrl: 'postgresql://localhost/test',
  redisHost: 'localhost',
  redisPort: 6379,
  jwtSecret: 'billing-test-secret',
  jwtExpiresIn: '1h',
  apiPort: 3001,
  appUrl: 'http://localhost:3000',
  storageMode: 'mock',
  imageCacheDir: './.cache/images',
  stripeWebhookSecret: 'whsec_test_secret',
};

function signStripePayload(
  payload: string,
  secret: string,
  timestamp?: number,
): string {
  const ts = timestamp ?? Math.floor(Date.now() / 1000);
  const sig = createHmac('sha256', secret)
    .update(`${ts}.${payload}`, 'utf8')
    .digest('hex');
  return `t=${ts},v1=${sig}`;
}

describe('Release 4: Billing & Monetization', () => {
  describe('StripeService.verifyWebhookSignature', () => {
    const stripeService = new StripeService(baseConfig);

    it('accepts a valid Stripe-Signature header', () => {
      const payload = JSON.stringify({ id: 'evt_1', type: 'invoice.paid' });
      const header = signStripePayload(payload, 'whsec_test_secret');
      assert.doesNotThrow(() => {
        stripeService.verifyWebhookSignature(
          payload,
          header,
          'whsec_test_secret',
        );
      });
    });

    it('rejects missing, invalid, or expired signatures', () => {
      const payload = JSON.stringify({ id: 'evt_1' });
      assert.throws(
        () =>
          stripeService.verifyWebhookSignature(
            payload,
            undefined,
            'whsec_test_secret',
          ),
        UnauthorizedException,
      );
      assert.throws(
        () =>
          stripeService.verifyWebhookSignature(
            payload,
            't=1700000000,v1=deadbeef',
            'whsec_test_secret',
          ),
        UnauthorizedException,
      );
      const oldTs = Math.floor(Date.now() / 1000) - 600;
      const expiredHeader = signStripePayload(
        payload,
        'whsec_test_secret',
        oldTs,
      );
      assert.throws(
        () =>
          stripeService.verifyWebhookSignature(
            payload,
            expiredHeader,
            'whsec_test_secret',
          ),
        UnauthorizedException,
      );
    });
  });

  describe('BillingService.assertAlbumQuota', () => {
    function makeBillingService(opts: {
      albumsCount: number;
      photosCount: number;
      maxAlbums: number;
      maxTotalPhotos: number;
      status?: string;
    }) {
      const plan = {
        id: 'plan_free',
        code: 'free',
        name: 'Free',
        description: null,
        priceCents: 0,
        currency: 'usd',
        interval: 'MONTHLY',
        maxAlbums: opts.maxAlbums,
        maxPhotosPerAlbum: 100,
        maxTotalPhotos: opts.maxTotalPhotos,
        stripePriceId: null,
        features: [],
        isActive: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      const mockPrisma = {
        plan: {
          upsert: async () => plan,
          findUnique: async () => plan,
        },
        subscription: {
          findUnique: async () => ({
            id: 'sub_1',
            workspaceId: 'ws_1',
            planId: plan.id,
            status: opts.status ?? 'ACTIVE',
            stripeCustomerId: null,
            stripeSubscriptionId: null,
            currentPeriodStart: new Date(),
            currentPeriodEnd: new Date(),
            cancelAtPeriodEnd: false,
            createdAt: new Date(),
            updatedAt: new Date(),
            plan,
          }),
        },
        album: {
          count: async () => opts.albumsCount,
        },
        photo: {
          aggregate: async () => ({
            _count: { _all: opts.photosCount },
            _sum: { fileSize: 1024 },
          }),
        },
        usage: {
          upsert: async () => ({
            id: 'usg_1',
            workspaceId: 'ws_1',
            periodStart: new Date(),
            periodEnd: new Date(),
            albumsCount: opts.albumsCount,
            photosCount: opts.photosCount,
            storageBytes: BigInt(1024),
            createdAt: new Date(),
            updatedAt: new Date(),
          }),
        },
      } as unknown as PrismaService;

      const mockWorkspaces = {
        assertMembership: async () => undefined,
      } as unknown as WorkspacesService;

      return new BillingService(
        mockPrisma,
        mockWorkspaces,
        new StripeService(baseConfig),
        baseConfig,
      );
    }

    it('allows album creation when under quota', async () => {
      const service = makeBillingService({
        albumsCount: 2,
        photosCount: 50,
        maxAlbums: 3,
        maxTotalPhotos: 300,
      });
      await assert.doesNotReject(() => service.assertAlbumQuota('ws_1'));
    });

    it('throws 402 Payment Required when album quota is reached', async () => {
      const service = makeBillingService({
        albumsCount: 3,
        photosCount: 50,
        maxAlbums: 3,
        maxTotalPhotos: 300,
      });
      await assert.rejects(
        () => service.assertAlbumQuota('ws_1'),
        (err: unknown) => {
          assert.ok(err instanceof HttpException);
          assert.equal(err.getStatus(), HttpStatus.PAYMENT_REQUIRED);
          return true;
        },
      );
    });

    it('throws 402 Payment Required when total photo quota is reached', async () => {
      const service = makeBillingService({
        albumsCount: 1,
        photosCount: 300,
        maxAlbums: 3,
        maxTotalPhotos: 300,
      });
      await assert.rejects(
        () => service.assertAlbumQuota('ws_1'),
        (err: unknown) => {
          assert.ok(err instanceof HttpException);
          assert.equal(err.getStatus(), HttpStatus.PAYMENT_REQUIRED);
          return true;
        },
      );
    });

    it('throws 402 Payment Required when subscription is PAST_DUE', async () => {
      const service = makeBillingService({
        albumsCount: 0,
        photosCount: 0,
        maxAlbums: 3,
        maxTotalPhotos: 300,
        status: 'PAST_DUE',
      });
      await assert.rejects(
        () => service.assertAlbumQuota('ws_1'),
        (err: unknown) => {
          assert.ok(err instanceof HttpException);
          assert.equal(err.getStatus(), HttpStatus.PAYMENT_REQUIRED);
          return true;
        },
      );
    });
  });

  describe('BillingService.handleStripeWebhook', () => {
    it('processes checkout.session.completed and deduplicates repeated events', async () => {
      const seenEvents = new Set<string>();
      const upsertedSubs: Array<Record<string, unknown>> = [];
      const createdRecords: Array<Record<string, unknown>> = [];

      const proPlan = {
        id: 'plan_pro',
        code: 'pro',
        name: 'Pro',
        priceCents: 1900,
        currency: 'usd',
      };

      const mockPrisma = {
        plan: {
          upsert: async () => proPlan,
          findUnique: async (args: { where: { code?: string } }) =>
            args.where.code === 'pro' ? proPlan : null,
        },
        billingRecord: {
          findUnique: async (args: { where: { stripeEventId?: string } }) =>
            args.where.stripeEventId && seenEvents.has(args.where.stripeEventId)
              ? { id: 'rec_1' }
              : null,
          create: async (args: { data: Record<string, unknown> }) => {
            if (typeof args.data.stripeEventId === 'string') {
              seenEvents.add(args.data.stripeEventId);
            }
            createdRecords.push(args.data);
            return { id: 'rec_1', ...args.data };
          },
        },
        subscription: {
          upsert: async (args: {
            create: Record<string, unknown>;
            update: Record<string, unknown>;
          }) => {
            upsertedSubs.push(args.update);
            return { id: 'sub_1', ...args.create };
          },
        },
      } as unknown as PrismaService;

      const service = new BillingService(
        mockPrisma,
        {} as WorkspacesService,
        new StripeService(baseConfig),
        baseConfig,
      );

      const eventPayload = JSON.stringify({
        id: 'evt_checkout_1',
        type: 'checkout.session.completed',
        data: {
          object: {
            customer: 'cus_123',
            subscription: 'sub_stripe_123',
            amount_total: 1900,
            currency: 'usd',
            metadata: {
              workspaceId: 'ws_1',
              planCode: 'pro',
            },
          },
        },
      });
      const sig = signStripePayload(eventPayload, 'whsec_test_secret');

      const first = await service.handleStripeWebhook(eventPayload, sig);
      assert.deepEqual(first, { received: true });
      assert.equal(upsertedSubs.length, 1);
      assert.equal(createdRecords.length, 1);
      assert.equal(createdRecords[0].amountCents, 1900);

      const duplicate = await service.handleStripeWebhook(eventPayload, sig);
      assert.deepEqual(duplicate, { received: true, duplicate: true });
      assert.equal(createdRecords.length, 1);
    });
  });

  describe('QuotaMiddleware', () => {
    it('passes quota check when under limit and forwards 402 error when exceeded', async () => {
      const token = jwt.sign(
        { sub: 'user_1', email: 'a@b.com', name: 'Alice' },
        baseConfig.jwtSecret,
      );

      let shouldFail = false;
      const mockWorkspaces = {
        resolveWorkspaceId: async (_userId: string, wsId?: string) =>
          wsId ?? 'ws_1',
      } as unknown as WorkspacesService;
      const mockBilling = {
        assertAlbumQuota: async () => {
          if (shouldFail) {
            throw new HttpException(
              'Quota exceeded',
              HttpStatus.PAYMENT_REQUIRED,
            );
          }
        },
      } as unknown as BillingService;

      const middleware = new QuotaMiddleware(
        baseConfig,
        mockWorkspaces,
        mockBilling,
      );

      const req = {
        headers: { authorization: `Bearer ${token}` },
        body: { workspaceId: 'ws_1' },
        query: {},
      } as unknown as FastifyRequest;

      const runMiddleware = async (): Promise<unknown> => {
        let captured: unknown = null;
        await middleware.use(req, {} as FastifyReply['raw'], (err) => {
          captured = err ?? null;
        });
        return captured;
      };

      assert.equal(await runMiddleware(), null);

      shouldFail = true;
      const err = await runMiddleware();
      if (!(err instanceof HttpException)) {
        assert.fail('Expected nextErr to be an HttpException');
      }
      assert.equal(err.getStatus(), HttpStatus.PAYMENT_REQUIRED);
    });
  });
});
