import {
  BadRequestException,
  Controller,
  Get,
  Headers,
  Param,
  Query,
  Res,
} from '@nestjs/common';
import { FastifyReply } from 'fastify';
import { ImageDeliveryService } from './image-delivery.service';

@Controller('images')
export class ImageDeliveryController {
  constructor(private readonly imageDeliveryService: ImageDeliveryService) {}

  /** Compact URL form: /api/v1/images?id=<photoId>&w=1600&rj=1&v=<version>. */
  @Get()
  async serveCompactImage(
    @Query('id') photoId: string | undefined,
    @Query('w') width: string | undefined,
    @Headers('authorization') authHeader: string | undefined,
    @Headers('if-none-match') ifNoneMatch: string | undefined,
    @Headers('x-album-unlock-token') headerUnlockToken: string | undefined,
    @Query('token') publicToken: string | undefined,
    @Query('unlockToken') queryUnlockToken: string | undefined,
    @Query('auth') authQuery: string | undefined,
    @Res() reply: FastifyReply,
  ): Promise<void> {
    if (!photoId) throw new BadRequestException('Image id is required');

    const variantByWidth: Record<string, string> = {
      '300': 'thumbnail',
      '600': 'grid',
      '1600': 'preview',
    };
    const variant = width ? variantByWidth[width] : undefined;
    if (!variant) {
      throw new BadRequestException('Image width must be 300, 600, or 1600');
    }

    await this.writeImage(
      {
        photoId,
        variant,
        authHeader:
          authHeader || (authQuery ? `Bearer ${authQuery}` : undefined),
        publicToken,
        unlockToken: queryUnlockToken || headerUnlockToken,
      },
      ifNoneMatch,
      reply,
    );
  }

  @Get(':photoId/:variant')
  async serveImage(
    @Param('photoId') photoId: string,
    @Param('variant') variant: string,
    @Headers('authorization') authHeader: string | undefined,
    @Headers('if-none-match') ifNoneMatch: string | undefined,
    @Headers('x-album-unlock-token') headerUnlockToken: string | undefined,
    @Query('token') publicToken: string | undefined,
    @Query('unlockToken') queryUnlockToken: string | undefined,
    @Query('auth') authQuery: string | undefined,
    @Res() reply: FastifyReply,
  ): Promise<void> {
    await this.writeImage(
      {
        photoId,
        variant,
        authHeader:
          authHeader || (authQuery ? `Bearer ${authQuery}` : undefined),
        publicToken,
        unlockToken: queryUnlockToken || headerUnlockToken,
      },
      ifNoneMatch,
      reply,
    );
  }

  private async writeImage(
    params: {
      photoId: string;
      variant: string;
      authHeader?: string;
      publicToken?: string;
      unlockToken?: string;
    },
    ifNoneMatch: string | undefined,
    reply: FastifyReply,
  ): Promise<void> {
    const result = await this.imageDeliveryService.getImage(params);
    if (ifNoneMatch && ifNoneMatch === result.etag) {
      void reply
        .status(304)
        .header('ETag', result.etag)
        .header('Cache-Control', result.cacheControl)
        .header('Cross-Origin-Resource-Policy', 'cross-origin')
        .send();
      return;
    }

    void reply
      .status(200)
      .header('Content-Type', result.contentType)
      .header('Cache-Control', result.cacheControl)
      .header('ETag', result.etag)
      .header('Cross-Origin-Resource-Policy', 'cross-origin')
      .send(result.buffer);
  }
}
