import { Module } from '@nestjs/common';
import { WorkspacesModule } from '../workspaces/workspaces.module';
import { BillingController } from './billing.controller';
import { BillingService } from './billing.service';
import { QuotaMiddleware } from './quota.middleware';
import { StripeService } from './stripe.service';

@Module({
  imports: [WorkspacesModule],
  controllers: [BillingController],
  providers: [BillingService, StripeService, QuotaMiddleware],
  exports: [BillingService, StripeService, QuotaMiddleware],
})
export class BillingModule {}
