import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  BillingOverviewDto,
  CreateCheckoutSessionResponse,
  CreatePortalSessionResponse,
  PlanDto,
  SubscriptionDto,
} from '@photopi/contracts';
import { FastifyRequest } from 'fastify';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import {
  AuthenticatedUser,
  JwtAuthGuard,
} from '../common/guards/jwt-auth.guard';
import { CreateCheckoutDto, WorkspaceBillingDto } from './billing.dto';
import { BillingService } from './billing.service';

@Controller('billing')
export class BillingController {
  constructor(private readonly billingService: BillingService) {}

  @Get('plans')
  listPlans(): Promise<PlanDto[]> {
    return this.billingService.listPlans();
  }

  @UseGuards(JwtAuthGuard)
  @Get('overview')
  getOverview(
    @CurrentUser() user: AuthenticatedUser,
    @Query('workspaceId') workspaceId?: string,
  ): Promise<BillingOverviewDto> {
    if (!workspaceId) {
      throw new BadRequestException('workspaceId query parameter is required');
    }
    return this.billingService.getBillingOverview(user.id, workspaceId);
  }

  @UseGuards(JwtAuthGuard)
  @Post('checkout')
  createCheckout(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateCheckoutDto,
  ): Promise<CreateCheckoutSessionResponse> {
    return this.billingService.createCheckoutSession(user.id, dto);
  }

  @UseGuards(JwtAuthGuard)
  @Post('portal')
  createPortal(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: WorkspaceBillingDto,
  ): Promise<CreatePortalSessionResponse> {
    return this.billingService.createPortalSession(user.id, dto.workspaceId);
  }

  @UseGuards(JwtAuthGuard)
  @Post('cancel')
  cancelSubscription(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: WorkspaceBillingDto,
  ): Promise<SubscriptionDto> {
    return this.billingService.cancelSubscription(user.id, dto.workspaceId);
  }

  @Post('webhook')
  @HttpCode(HttpStatus.OK)
  handleWebhook(
    @Req() req: FastifyRequest & { rawBody?: Buffer },
    @Headers('stripe-signature') signature?: string,
  ): Promise<{ received: boolean; duplicate?: boolean }> {
    const rawBody =
      req.rawBody ??
      (typeof req.body === 'string'
        ? req.body
        : JSON.stringify(req.body ?? {}));
    return this.billingService.handleStripeWebhook(rawBody, signature);
  }
}
