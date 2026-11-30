import {
  MiddlewareConsumer,
  Module,
  NestModule,
  RequestMethod,
} from '@nestjs/common';
import { AlbumsModule } from './albums/albums.module';
import { ApprovalModule } from './approval/approval.module';
import { AuthModule } from './auth/auth.module';
import { BillingModule } from './billing/billing.module';
import { QuotaMiddleware } from './billing/quota.middleware';
import { AppConfigModule } from './config/app-config.module';
import { CommentsModule } from './comments/comments.module';
import { GalleryModule } from './gallery/gallery.module';
import { HealthModule } from './health/health.module';
import { ImageDeliveryModule } from './image-delivery/image-delivery.module';
import { IntegrationsModule } from './integrations/integrations.module';
import { MembersModule } from './members/members.module';
import { NotificationsModule } from './notifications/notifications.module';
import { PrismaModule } from './prisma/prisma.module';
import { SelectionsModule } from './selections/selections.module';
import { WorkspacesModule } from './workspaces/workspaces.module';

@Module({
  imports: [
    AppConfigModule,
    PrismaModule,
    HealthModule,
    AuthModule,
    WorkspacesModule,
    MembersModule,
    NotificationsModule,
    BillingModule,
    IntegrationsModule,
    AlbumsModule,
    ApprovalModule,
    GalleryModule,
    ImageDeliveryModule,
    SelectionsModule,
    CommentsModule,
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer
      .apply(QuotaMiddleware)
      .forRoutes({ path: 'albums', method: RequestMethod.POST });
  }
}
