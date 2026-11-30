import { Module } from '@nestjs/common';
import { IntegrationsModule } from '../integrations/integrations.module';
import { WorkspacesModule } from '../workspaces/workspaces.module';
import { ImageDeliveryController } from './image-delivery.controller';
import { ImageDeliveryService } from './image-delivery.service';

@Module({
  imports: [WorkspacesModule, IntegrationsModule],
  controllers: [ImageDeliveryController],
  providers: [ImageDeliveryService],
})
export class ImageDeliveryModule {}
