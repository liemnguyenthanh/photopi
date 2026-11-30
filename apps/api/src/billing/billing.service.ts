import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { AppConfig } from '@photopi/config';
import {
  BillingInterval,
  BillingOverviewDto,
  BillingRecordDto,
  CreateCheckoutSessionResponse,
  CreatePortalSessionResponse,
  PlanDto,
  SubscriptionDto,
  SubscriptionStatus,
  UsageDto,
} from '@photopi/contracts';
import { Plan, Prisma, Subscription } from '@photopi/database';
import { APP_CONFIG } from '../config/app-config.module';
import { PrismaService } from '../prisma/prisma.service';
import { WorkspacesService } from '../workspaces/workspaces.service';
import { CreateCheckoutDto } from './billing.dto';
import { StripeService } from './stripe.service';

export interface DefaultPlanSeed {
  code: string;
  name: string;
  description: string;
  priceCents: number;
  currency: string;
  interval: BillingInterval;
  maxAlbums: number;
  maxPhotosPerAlbum: number;
  maxTotalPhotos: number;
  features: string[];
}

export const DEFAULT_PLANS: DefaultPlanSeed[] = [
  {
    code: 'free',
    name: 'Free',
    description: 'For photographers getting started with client galleries',
    priceCents: 0,
    currency: 'usd',
    interval: 'MONTHLY',
    maxAlbums: 5,
    maxPhotosPerAlbum: -1,
    maxTotalPhotos: -1,
    features: [
      'Up to 5 albums',
      'Unlimited photos',
      'Client selection & comments',
    ],
  },
  {
    code: 'pro',
    name: 'Pro',
    description: 'For active photographers running regular client shoots',
    priceCents: 1900,
    currency: 'usd',
    interval: 'MONTHLY',
    maxAlbums: -1,
    maxPhotosPerAlbum: -1,
    maxTotalPhotos: -1,
    features: [
      'Unlimited albums',
      'Unlimited photos',
      'Custom studio branding',
      'Password-protected & expiring links',
    ],
  },
  {
    code: 'studio',
    name: 'Studio',
    description: 'High-volume workflow for busy studios and teams',
    priceCents: 4900,
    currency: 'usd',
    interval: 'MONTHLY',
    maxAlbums: -1,
    maxPhotosPerAlbum: -1,
    maxTotalPhotos: -1,
    features: [
      'Unlimited albums',
      'Unlimited photos',
      'Custom studio branding',
      'Priority import processing',
    ],
  },
];

function currentMonthBounds(now = new Date()): {
  periodStart: Date;
  periodEnd: Date;
} {
  const periodStart = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0, 0),
  );
  const periodEnd = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1, 0, 0, 0, 0),
  );
  return { periodStart, periodEnd };
}

function mapStripeStatus(status?: string): SubscriptionStatus {
  switch (status) {
    case 'trialing':
      return 'TRIALING';
    case 'past_due':
    case 'unpaid':
      return 'PAST_DUE';
    case 'canceled':
      return 'CANCELED';
    case 'incomplete':
    case 'incomplete_expired':
      return 'INCOMPLETE';
    case 'active':
    default:
      return 'ACTIVE';
  }
}

@Injectable()
export class BillingService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly workspacesService: WorkspacesService,
    private readonly stripeService: StripeService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async onModuleInit(): Promise<void> {
    try {
      await this.ensureDefaultPlans();
    } catch {
      // Ignore during tests or before DB migration
    }
  }

  private toPlanDto(plan: Plan): PlanDto {
    const features = Array.isArray(plan.features)
      ? plan.features.filter((f): f is string => typeof f === 'string')
      : [];
    return {
      id: plan.id,
      code: plan.code,
      name: plan.name,
      description: plan.description ?? null,
      priceCents: plan.priceCents,
      currency: plan.currency,
      interval: plan.interval as BillingInterval,
      maxAlbums: plan.maxAlbums,
      maxPhotosPerAlbum: plan.maxPhotosPerAlbum,
      maxTotalPhotos: plan.maxTotalPhotos,
      stripePriceId: plan.stripePriceId ?? null,
      features,
      isActive: plan.isActive,
    };
  }

  private toSubscriptionDto(
    sub: Subscription & { plan: Plan },
  ): SubscriptionDto {
    return {
      id: sub.id,
      workspaceId: sub.workspaceId,
      planId: sub.planId,
      planCode: sub.plan.code,
      status: sub.status as SubscriptionStatus,
      stripeCustomerId: sub.stripeCustomerId ?? null,
      stripeSubscriptionId: sub.stripeSubscriptionId ?? null,
      currentPeriodStart: sub.currentPeriodStart?.toISOString() ?? null,
      currentPeriodEnd: sub.currentPeriodEnd?.toISOString() ?? null,
      cancelAtPeriodEnd: sub.cancelAtPeriodEnd,
    };
  }

  async ensureDefaultPlans(): Promise<Plan[]> {
    const plans: Plan[] = [];
    for (const seed of DEFAULT_PLANS) {
      const plan = await this.prisma.plan.upsert({
        where: { code: seed.code },
        create: {
          code: seed.code,
          name: seed.name,
          description: seed.description,
          priceCents: seed.priceCents,
          currency: seed.currency,
          interval: seed.interval,
          maxAlbums: seed.maxAlbums,
          maxPhotosPerAlbum: seed.maxPhotosPerAlbum,
          maxTotalPhotos: seed.maxTotalPhotos,
          features: seed.features,
          isActive: true,
        },
        update: {
          maxAlbums: seed.maxAlbums,
          maxPhotosPerAlbum: seed.maxPhotosPerAlbum,
          maxTotalPhotos: seed.maxTotalPhotos,
          features: seed.features,
        },
      });
      plans.push(plan);
    }
    return plans;
  }

  async listPlans(): Promise<PlanDto[]> {
    await this.ensureDefaultPlans();
    const plans = await this.prisma.plan.findMany({
      where: { isActive: true },
      orderBy: { priceCents: 'asc' },
    });
    return plans.map((p) => this.toPlanDto(p));
  }

  async getOrCreateWorkspaceSubscription(
    workspaceId: string,
  ): Promise<Subscription & { plan: Plan }> {
    const existing = await this.prisma.subscription.findUnique({
      where: { workspaceId },
      include: { plan: true },
    });
    if (existing) {
      return existing;
    }

    await this.ensureDefaultPlans();
    const freePlan = await this.prisma.plan.findUnique({
      where: { code: 'free' },
    });
    if (!freePlan) {
      throw new NotFoundException('Default free plan not found');
    }

    const { periodStart, periodEnd } = currentMonthBounds();
    return this.prisma.subscription.create({
      data: {
        workspaceId,
        planId: freePlan.id,
        status: 'ACTIVE',
        currentPeriodStart: periodStart,
        currentPeriodEnd: periodEnd,
      },
      include: { plan: true },
    });
  }

  async syncAndGetUsage(workspaceId: string, plan: Plan): Promise<UsageDto> {
    const { periodStart, periodEnd } = currentMonthBounds();

    const [albumsCount, photoAgg] = await Promise.all([
      this.prisma.album.count({ where: { workspaceId } }),
      this.prisma.photo.aggregate({
        where: { album: { workspaceId } },
        _count: { _all: true },
        _sum: { fileSize: true },
      }),
    ]);

    const photosCount = photoAgg._count._all;
    const storageBytes = BigInt(photoAgg._sum.fileSize ?? 0);

    const usage = await this.prisma.usage.upsert({
      where: {
        workspaceId_periodStart: {
          workspaceId,
          periodStart,
        },
      },
      create: {
        workspaceId,
        periodStart,
        periodEnd,
        albumsCount,
        photosCount,
        storageBytes,
      },
      update: {
        periodEnd,
        albumsCount,
        photosCount,
        storageBytes,
      },
    });

    return {
      workspaceId,
      periodStart: usage.periodStart.toISOString(),
      periodEnd: usage.periodEnd.toISOString(),
      albumsCount: usage.albumsCount,
      photosCount: usage.photosCount,
      storageBytes: Number(usage.storageBytes),
      maxAlbums: plan.maxAlbums,
      maxPhotosPerAlbum: plan.maxPhotosPerAlbum,
      maxTotalPhotos: plan.maxTotalPhotos,
    };
  }

  async assertAlbumQuota(workspaceId: string): Promise<void> {
    const subscription =
      await this.getOrCreateWorkspaceSubscription(workspaceId);
    const plan = subscription.plan;

    if (
      subscription.status === 'PAST_DUE' ||
      subscription.status === 'CANCELED'
    ) {
      throw new HttpException(
        {
          statusCode: HttpStatus.PAYMENT_REQUIRED,
          error: 'Payment Required',
          message: `Subscription is ${subscription.status.toLowerCase()}. Please update your billing plan to create albums.`,
          details: {
            code: 'SUBSCRIPTION_INACTIVE',
            status: subscription.status,
            planCode: plan.code,
          },
        },
        HttpStatus.PAYMENT_REQUIRED,
      );
    }

    const usage = await this.syncAndGetUsage(workspaceId, plan);

    if (plan.maxAlbums >= 0 && usage.albumsCount >= plan.maxAlbums) {
      throw new HttpException(
        {
          statusCode: HttpStatus.PAYMENT_REQUIRED,
          error: 'Payment Required',
          message: `Album quota exceeded (${usage.albumsCount}/${plan.maxAlbums} albums on ${plan.name} plan). Upgrade your plan to create more albums.`,
          details: {
            code: 'QUOTA_EXCEEDED',
            resource: 'albums',
            current: usage.albumsCount,
            limit: plan.maxAlbums,
            planCode: plan.code,
          },
        },
        HttpStatus.PAYMENT_REQUIRED,
      );
    }

    if (plan.maxTotalPhotos >= 0 && usage.photosCount >= plan.maxTotalPhotos) {
      throw new HttpException(
        {
          statusCode: HttpStatus.PAYMENT_REQUIRED,
          error: 'Payment Required',
          message: `Total photo quota exceeded (${usage.photosCount}/${plan.maxTotalPhotos} photos on ${plan.name} plan). Upgrade your plan to import more photos.`,
          details: {
            code: 'QUOTA_EXCEEDED',
            resource: 'photos',
            current: usage.photosCount,
            limit: plan.maxTotalPhotos,
            planCode: plan.code,
          },
        },
        HttpStatus.PAYMENT_REQUIRED,
      );
    }
  }

  async getBillingOverview(
    userId: string,
    workspaceId: string,
  ): Promise<BillingOverviewDto> {
    await this.workspacesService.assertMembership(userId, workspaceId);

    const availablePlans = await this.listPlans();
    const subscription =
      await this.getOrCreateWorkspaceSubscription(workspaceId);
    const usage = await this.syncAndGetUsage(workspaceId, subscription.plan);
    const records = await this.prisma.billingRecord.findMany({
      where: { workspaceId },
      orderBy: { createdAt: 'desc' },
      take: 20,
    });

    const history: BillingRecordDto[] = records.map((r) => ({
      id: r.id,
      workspaceId: r.workspaceId,
      type: r.type,
      amountCents: r.amountCents,
      currency: r.currency,
      status: r.status,
      description: r.description ?? null,
      hostedInvoiceUrl: r.hostedInvoiceUrl ?? null,
      createdAt: r.createdAt.toISOString(),
    }));

    return {
      subscription: this.toSubscriptionDto(subscription),
      plan: this.toPlanDto(subscription.plan),
      usage,
      availablePlans,
      history,
    };
  }

  async createCheckoutSession(
    userId: string,
    dto: CreateCheckoutDto,
  ): Promise<CreateCheckoutSessionResponse> {
    await this.workspacesService.assertMembership(userId, dto.workspaceId);
    await this.ensureDefaultPlans();

    const targetPlan = await this.prisma.plan.findUnique({
      where: { code: dto.planCode },
    });
    if (!targetPlan || !targetPlan.isActive) {
      throw new NotFoundException(`Plan '${dto.planCode}' not found`);
    }

    const currentSub = await this.getOrCreateWorkspaceSubscription(
      dto.workspaceId,
    );
    const { periodStart, periodEnd } = currentMonthBounds();

    // Switching to Free plan can be done directly without Stripe Checkout
    if (targetPlan.code === 'free' || targetPlan.priceCents === 0) {
      await this.prisma.subscription.update({
        where: { id: currentSub.id },
        data: {
          planId: targetPlan.id,
          status: 'ACTIVE',
          cancelAtPeriodEnd: false,
          currentPeriodStart: periodStart,
          currentPeriodEnd: periodEnd,
        },
      });

      await this.prisma.billingRecord.create({
        data: {
          workspaceId: dto.workspaceId,
          type: 'plan.changed',
          amountCents: 0,
          currency: targetPlan.currency,
          status: 'paid',
          description: `Switched to ${targetPlan.name} plan`,
        },
      });

      return {
        url: `${this.config.appUrl ?? 'http://localhost:3000'}/dashboard/billing?checkout=success`,
        sessionId: `free_switch_${Date.now()}`,
        mode: 'mock',
      };
    }

    const session = await this.stripeService.createCheckoutSession({
      workspaceId: dto.workspaceId,
      planCode: targetPlan.code,
      planName: targetPlan.name,
      priceCents: targetPlan.priceCents,
      currency: targetPlan.currency,
      interval: targetPlan.interval as 'MONTHLY' | 'YEARLY',
      stripePriceId: targetPlan.stripePriceId,
      stripeCustomerId: currentSub.stripeCustomerId,
    });

    // In mock mode (no STRIPE_SECRET_KEY), immediately apply the upgrade so dev flows work end-to-end
    if (session.mode === 'mock') {
      await this.prisma.subscription.update({
        where: { id: currentSub.id },
        data: {
          planId: targetPlan.id,
          status: 'ACTIVE',
          cancelAtPeriodEnd: false,
          currentPeriodStart: periodStart,
          currentPeriodEnd: periodEnd,
        },
      });

      await this.prisma.billingRecord.create({
        data: {
          workspaceId: dto.workspaceId,
          type: 'checkout.session.completed',
          amountCents: targetPlan.priceCents,
          currency: targetPlan.currency,
          status: 'paid',
          description: `Upgraded to ${targetPlan.name} plan (mock checkout)`,
        },
      });
    }

    return session;
  }

  async createPortalSession(
    userId: string,
    workspaceId: string,
  ): Promise<CreatePortalSessionResponse> {
    await this.workspacesService.assertMembership(userId, workspaceId);
    const sub = await this.getOrCreateWorkspaceSubscription(workspaceId);
    return this.stripeService.createPortalSession(sub.stripeCustomerId);
  }

  async cancelSubscription(
    userId: string,
    workspaceId: string,
  ): Promise<SubscriptionDto> {
    await this.workspacesService.assertMembership(userId, workspaceId);
    const sub = await this.getOrCreateWorkspaceSubscription(workspaceId);

    const updated = await this.prisma.subscription.update({
      where: { id: sub.id },
      data: { cancelAtPeriodEnd: true },
      include: { plan: true },
    });

    await this.prisma.billingRecord.create({
      data: {
        workspaceId,
        type: 'subscription.cancel_scheduled',
        amountCents: 0,
        currency: sub.plan.currency,
        status: 'scheduled',
        description: `Cancellation scheduled for end of period (${sub.plan.name} plan)`,
      },
    });

    return this.toSubscriptionDto(updated);
  }

  async handleStripeWebhook(
    rawBody: Buffer | string,
    signatureHeader?: string,
  ): Promise<{ received: boolean; duplicate?: boolean }> {
    if (this.config.stripeWebhookSecret) {
      this.stripeService.verifyWebhookSignature(
        rawBody,
        signatureHeader,
        this.config.stripeWebhookSecret,
      );
    }

    const payloadText = Buffer.isBuffer(rawBody)
      ? rawBody.toString('utf8')
      : rawBody;
    let event: {
      id?: string;
      type?: string;
      data?: { object?: Record<string, unknown> };
    };

    try {
      event = JSON.parse(payloadText);
    } catch {
      throw new BadRequestException('Invalid webhook JSON payload');
    }

    if (!event?.id || !event?.type || !event?.data?.object) {
      throw new BadRequestException('Malformed Stripe webhook event');
    }

    const existingEvent = await this.prisma.billingRecord.findUnique({
      where: { stripeEventId: event.id },
    });
    if (existingEvent) {
      return { received: true, duplicate: true };
    }

    const obj = event.data.object;
    await this.ensureDefaultPlans();

    try {
      switch (event.type) {
        case 'checkout.session.completed': {
          const metadata =
            (obj.metadata as Record<string, string> | undefined) ?? {};
          const workspaceId =
            metadata.workspaceId ||
            (typeof obj.client_reference_id === 'string'
              ? obj.client_reference_id
              : undefined);
          const planCode = metadata.planCode;
          const stripeCustomerId =
            typeof obj.customer === 'string' ? obj.customer : undefined;
          const stripeSubscriptionId =
            typeof obj.subscription === 'string' ? obj.subscription : undefined;

          if (workspaceId && planCode) {
            const plan = await this.prisma.plan.findUnique({
              where: { code: planCode },
            });
            if (plan) {
              const { periodStart, periodEnd } = currentMonthBounds();
              await this.prisma.subscription.upsert({
                where: { workspaceId },
                create: {
                  workspaceId,
                  planId: plan.id,
                  status: 'ACTIVE',
                  stripeCustomerId: stripeCustomerId ?? null,
                  stripeSubscriptionId: stripeSubscriptionId ?? null,
                  currentPeriodStart: periodStart,
                  currentPeriodEnd: periodEnd,
                  cancelAtPeriodEnd: false,
                },
                update: {
                  planId: plan.id,
                  status: 'ACTIVE',
                  stripeCustomerId: stripeCustomerId ?? undefined,
                  stripeSubscriptionId: stripeSubscriptionId ?? undefined,
                  cancelAtPeriodEnd: false,
                },
              });

              const amountTotal =
                typeof obj.amount_total === 'number'
                  ? obj.amount_total
                  : plan.priceCents;
              const currency =
                typeof obj.currency === 'string' ? obj.currency : plan.currency;

              await this.prisma.billingRecord.create({
                data: {
                  workspaceId,
                  stripeEventId: event.id,
                  type: event.type,
                  amountCents: amountTotal,
                  currency,
                  status: 'paid',
                  description: `Subscribed to ${plan.name} plan`,
                },
              });
            }
          }
          break;
        }

        case 'customer.subscription.updated': {
          const stripeSubId = typeof obj.id === 'string' ? obj.id : undefined;
          const stripeCustomerId =
            typeof obj.customer === 'string' ? obj.customer : undefined;
          const metadata =
            (obj.metadata as Record<string, string> | undefined) ?? {};
          const sub =
            (stripeSubId
              ? await this.prisma.subscription.findUnique({
                  where: { stripeSubscriptionId: stripeSubId },
                })
              : null) ??
            (stripeCustomerId
              ? await this.prisma.subscription.findUnique({
                  where: { stripeCustomerId },
                })
              : null) ??
            (metadata.workspaceId
              ? await this.prisma.subscription.findUnique({
                  where: { workspaceId: metadata.workspaceId },
                })
              : null);

          if (sub) {
            const items = obj.items as
              { data?: Array<{ price?: { id?: string } }> } | undefined;
            const stripePriceId = items?.data?.[0]?.price?.id;
            const matchedPlan = stripePriceId
              ? await this.prisma.plan.findUnique({ where: { stripePriceId } })
              : metadata.planCode
                ? await this.prisma.plan.findUnique({
                    where: { code: metadata.planCode },
                  })
                : null;

            const periodStart =
              typeof obj.current_period_start === 'number'
                ? new Date(obj.current_period_start * 1000)
                : undefined;
            const periodEnd =
              typeof obj.current_period_end === 'number'
                ? new Date(obj.current_period_end * 1000)
                : undefined;

            await this.prisma.subscription.update({
              where: { id: sub.id },
              data: {
                planId: matchedPlan?.id ?? undefined,
                status: mapStripeStatus(
                  typeof obj.status === 'string' ? obj.status : undefined,
                ),
                cancelAtPeriodEnd: Boolean(obj.cancel_at_period_end),
                currentPeriodStart: periodStart,
                currentPeriodEnd: periodEnd,
              },
            });

            await this.prisma.billingRecord.create({
              data: {
                workspaceId: sub.workspaceId,
                stripeEventId: event.id,
                type: event.type,
                amountCents: 0,
                currency: 'usd',
                status: typeof obj.status === 'string' ? obj.status : 'updated',
                description: `Subscription updated (${typeof obj.status === 'string' ? obj.status : 'active'})`,
              },
            });
          }
          break;
        }

        case 'customer.subscription.deleted': {
          const stripeSubId = typeof obj.id === 'string' ? obj.id : undefined;
          const stripeCustomerId =
            typeof obj.customer === 'string' ? obj.customer : undefined;
          const sub =
            (stripeSubId
              ? await this.prisma.subscription.findUnique({
                  where: { stripeSubscriptionId: stripeSubId },
                })
              : null) ??
            (stripeCustomerId
              ? await this.prisma.subscription.findUnique({
                  where: { stripeCustomerId },
                })
              : null);

          if (sub) {
            const freePlan = await this.prisma.plan.findUnique({
              where: { code: 'free' },
            });
            await this.prisma.subscription.update({
              where: { id: sub.id },
              data: {
                planId: freePlan?.id ?? sub.planId,
                status: freePlan ? 'ACTIVE' : 'CANCELED',
                cancelAtPeriodEnd: false,
                stripeSubscriptionId: null,
              },
            });

            await this.prisma.billingRecord.create({
              data: {
                workspaceId: sub.workspaceId,
                stripeEventId: event.id,
                type: event.type,
                amountCents: 0,
                currency: 'usd',
                status: 'canceled',
                description: 'Subscription canceled and reverted to Free plan',
              },
            });
          }
          break;
        }

        case 'invoice.paid':
        case 'invoice.payment_failed': {
          const stripeCustomerId =
            typeof obj.customer === 'string' ? obj.customer : undefined;
          const sub = stripeCustomerId
            ? await this.prisma.subscription.findUnique({
                where: { stripeCustomerId },
              })
            : null;

          if (sub) {
            if (event.type === 'invoice.payment_failed') {
              await this.prisma.subscription.update({
                where: { id: sub.id },
                data: { status: 'PAST_DUE' },
              });
            }

            const amountPaid =
              typeof obj.amount_paid === 'number'
                ? obj.amount_paid
                : typeof obj.amount_due === 'number'
                  ? obj.amount_due
                  : 0;
            const currency =
              typeof obj.currency === 'string' ? obj.currency : 'usd';
            const invoiceId = typeof obj.id === 'string' ? obj.id : undefined;
            const hostedInvoiceUrl =
              typeof obj.hosted_invoice_url === 'string'
                ? obj.hosted_invoice_url
                : undefined;

            await this.prisma.billingRecord.create({
              data: {
                workspaceId: sub.workspaceId,
                stripeEventId: event.id,
                stripeInvoiceId: invoiceId ?? null,
                type: event.type,
                amountCents: amountPaid,
                currency,
                status: event.type === 'invoice.paid' ? 'paid' : 'failed',
                description:
                  event.type === 'invoice.paid'
                    ? 'Subscription invoice paid'
                    : 'Subscription invoice payment failed',
                hostedInvoiceUrl: hostedInvoiceUrl ?? null,
              },
            });
          }
          break;
        }

        default:
          break;
      }
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        return { received: true, duplicate: true };
      }
      throw error;
    }

    return { received: true };
  }
}
