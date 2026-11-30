import { Module } from '@nestjs/common';
import { GalleryModule } from '../gallery/gallery.module';
import { CommentsController } from './comments.controller';
import { CommentService } from './comments.service';

@Module({
  imports: [GalleryModule],
  controllers: [CommentsController],
  providers: [CommentService],
  exports: [CommentService],
})
export class CommentsModule {}
