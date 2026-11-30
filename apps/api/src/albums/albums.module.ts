import { Module } from '@nestjs/common';
import { WorkspacesModule } from '../workspaces/workspaces.module';
import { GalleryModule } from '../gallery/gallery.module';
import { SelectionsModule } from '../selections/selections.module';
import { AlbumsController } from './albums.controller';
import { AlbumsService } from './albums.service';
import { ImportQueueService } from './import-queue.service';

@Module({
  imports: [WorkspacesModule, GalleryModule, SelectionsModule],
  controllers: [AlbumsController],
  providers: [AlbumsService, ImportQueueService],
  exports: [AlbumsService],
})
export class AlbumsModule {}
