import { Inject, Injectable, NestMiddleware } from '@nestjs/common';
import { FastifyReply, FastifyRequest } from 'fastify';
import { AppConfig } from '@photopi/config';
import {
  extractBearerToken,
  verifyJwtToken,
} from '../common/guards/jwt-auth.guard';
import { APP_CONFIG } from '../config/app-config.module';
import { WorkspacesService } from '../workspaces/workspaces.service';
import { BillingService } from './billing.service';

@Injectable()
export class QuotaMiddleware implements NestMiddleware {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly workspacesService: WorkspacesService,
    private readonly billingService: BillingService,
  ) {}

  async use(
    req: FastifyRequest,
    _res: FastifyReply['raw'],
    next: (err?: unknown) => void,
  ): Promise<void> {
    try {
      const token = extractBearerToken(req.headers.authorization);
      if (!token) {
        next();
        return;
      }

      let userId: string;
      try {
        userId = verifyJwtToken(token, this.config.jwtSecret).id;
      } catch {
        next();
        return;
      }

      const body = req.body as { workspaceId?: string } | undefined;
      const query = req.query as { workspaceId?: string } | undefined;
      const headerWorkspaceId = req.headers['x-workspace-id'];
      const requestedWorkspaceId =
        body?.workspaceId ??
        query?.workspaceId ??
        (typeof headerWorkspaceId === 'string' ? headerWorkspaceId : undefined);

      const workspaceId = await this.workspacesService.resolveWorkspaceId(
        userId,
        requestedWorkspaceId,
      );

      await this.billingService.assertAlbumQuota(workspaceId);
      next();
    } catch (error) {
      next(error);
    }
  }
}
