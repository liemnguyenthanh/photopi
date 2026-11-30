import { Module } from '@nestjs/common';
import { GalleryModule } from '../gallery/gallery.module';
import { WorkspacesModule } from '../workspaces/workspaces.module';
import { SelectionController } from './selections.controller';
import { SelectionService } from './selections.service';

@Module({
  imports: [GalleryModule, WorkspacesModule],
  controllers: [SelectionController],
  providers: [SelectionService],
  exports: [SelectionService],
})
export class SelectionsModule {}
