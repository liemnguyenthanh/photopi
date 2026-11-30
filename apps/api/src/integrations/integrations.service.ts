import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
  UnauthorizedException,
} from '@nestjs/common';
import * as jwt from 'jsonwebtoken';
import { AppConfig } from '@photopi/config';
import {
  GoogleDriveAuthUrlDto,
  IntegrationDto,
  IntegrationStatus,
} from '@photopi/contracts';
import { Prisma } from '@photopi/database';
import {
  decryptCredentials,
  encryptCredentials,
  GoogleDriveOAuthCredentials,
  isOAuthTokenExpiring,
  refreshGoogleOAuthToken,
  resolveIntegrationsEncryptionSecret,
} from '@photopi/shared';
import { APP_CONFIG } from '../config/app-config.module';
import { PrismaService } from '../prisma/prisma.service';
import { WorkspacesService } from '../workspaces/workspaces.service';
import {
  GoogleDriveCallbackBodyDto,
  GoogleDriveCallbackQueryDto,
} from './integrations.dto';

export const INTEGRATIONS_FETCH = Symbol('INTEGRATIONS_FETCH');

const GOOGLE_OAUTH_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_OAUTH_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GOOGLE_USERINFO_URL = 'https://www.googleapis.com/oauth2/v2/userinfo';
const GOOGLE_DRIVE_SCOPES = [
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/userinfo.email',
  'https://www.googleapis.com/auth/userinfo.profile',
].join(' ');

interface GoogleOAuthStatePayload {
  sub: string;
  workspaceId: string;
  provider: 'google_drive';
  redirectUri?: string;
}

interface GoogleTokenExchangeResponse {
  access_token?: string;
  expires_in?: number;
  refresh_token?: string;
  scope?: string;
  token_type?: string;
  error?: string;
  error_description?: string;
}

interface GoogleUserInfoResponse {
  email?: string;
  name?: string;
}

interface IntegrationMetadata {
  accountEmail?: string | null;
  accountName?: string | null;
  expiresAt?: string | null;
  scope?: string | null;
  lastError?: string | null;
}

function toIntegrationDto(row: {
  id: string;
  workspaceId: string;
  provider: string;
  status: string;
  metadata: Prisma.JsonValue | null;
  createdAt: Date;
  updatedAt: Date;
}): IntegrationDto {
  const meta =
    row.metadata &&
    typeof row.metadata === 'object' &&
    !Array.isArray(row.metadata)
      ? (row.metadata as IntegrationMetadata)
      : {};

  return {
    id: row.id,
    workspaceId: row.workspaceId,
    provider: row.provider,
    status: row.status as IntegrationStatus,
    accountEmail: meta.accountEmail ?? null,
    accountName: meta.accountName ?? null,
    expiresAt: meta.expiresAt ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

@Injectable()
export class IntegrationsService {
  private readonly fetchImpl: typeof fetch;

  constructor(
    private readonly prisma: PrismaService,
    private readonly workspacesService: WorkspacesService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Optional() @Inject(INTEGRATIONS_FETCH) fetchImpl?: typeof fetch,
  ) {
    this.fetchImpl = fetchImpl ?? fetch;
  }

  async listIntegrations(
    userId: string,
    workspaceId?: string,
  ): Promise<IntegrationDto[]> {
    const resolvedWorkspaceId = await this.workspacesService.resolveWorkspaceId(
      userId,
      workspaceId,
    );

    const rows = await this.prisma.integration.findMany({
      where: { workspaceId: resolvedWorkspaceId },
      orderBy: { createdAt: 'desc' },
    });

    return rows.map(toIntegrationDto);
  }

  async createGoogleDriveAuthUrl(
    userId: string,
    params: { workspaceId?: string; redirectUri?: string },
  ): Promise<GoogleDriveAuthUrlDto> {
    const { clientId, redirectUri: defaultRedirectUri } =
      this.assertGoogleOAuthConfigured();

    const workspaceId = await this.workspacesService.resolveWorkspaceId(
      userId,
      params.workspaceId,
    );

    const statePayload: GoogleOAuthStatePayload = {
      sub: userId,
      workspaceId,
      provider: 'google_drive',
      redirectUri: params.redirectUri?.trim() || undefined,
    };

    const state = jwt.sign(statePayload, this.config.jwtSecret, {
      expiresIn: '10m',
    });

    const url = new URL(GOOGLE_OAUTH_AUTH_URL);
    url.searchParams.set('client_id', clientId);
    url.searchParams.set('redirect_uri', defaultRedirectUri);
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('scope', GOOGLE_DRIVE_SCOPES);
    url.searchParams.set('access_type', 'offline');
    url.searchParams.set('prompt', 'consent');
    url.searchParams.set('state', state);

    return { url: url.toString(), state };
  }

  async handleGoogleDriveCallbackGet(
    query: GoogleDriveCallbackQueryDto,
  ): Promise<{ integration: IntegrationDto; redirectUri?: string }> {
    if (query.error) {
      throw new BadRequestException(`Google OAuth2 error: ${query.error}`);
    }
    if (!query.code || !query.state) {
      throw new BadRequestException('Missing code or state parameter');
    }

    let decoded: GoogleOAuthStatePayload;
    try {
      decoded = jwt.verify(
        query.state,
        this.config.jwtSecret,
      ) as GoogleOAuthStatePayload;
    } catch {
      throw new UnauthorizedException('Invalid or expired OAuth2 state token');
    }

    if (
      !decoded ||
      typeof decoded.sub !== 'string' ||
      typeof decoded.workspaceId !== 'string' ||
      decoded.provider !== 'google_drive'
    ) {
      throw new UnauthorizedException('Invalid OAuth2 state payload');
    }

    const integration = await this.connectGoogleDriveWithCode({
      userId: decoded.sub,
      workspaceId: decoded.workspaceId,
      code: query.code,
    });

    return { integration, redirectUri: decoded.redirectUri };
  }

  async handleGoogleDriveCallbackPost(
    userId: string,
    dto: GoogleDriveCallbackBodyDto,
  ): Promise<IntegrationDto> {
    const workspaceId = await this.workspacesService.resolveWorkspaceId(
      userId,
      dto.workspaceId,
    );

    return this.connectGoogleDriveWithCode({
      userId,
      workspaceId,
      code: dto.code,
      redirectUri: dto.redirectUri,
    });
  }

  async refreshIntegrationById(
    userId: string,
    integrationId: string,
  ): Promise<IntegrationDto> {
    const integration = await this.prisma.integration.findUnique({
      where: { id: integrationId },
    });
    if (!integration) {
      throw new NotFoundException('Integration not found');
    }

    await this.workspacesService.assertMembership(
      userId,
      integration.workspaceId,
    );

    const creds = decryptCredentials<GoogleDriveOAuthCredentials>(
      integration.credentialsReference,
      this.getEncryptionSecret(),
    );

    const { integration: updated } = await this.refreshIntegrationCredentials(
      integration,
      creds,
    );

    return toIntegrationDto(updated);
  }

  async revokeIntegration(
    userId: string,
    integrationId: string,
  ): Promise<IntegrationDto> {
    const integration = await this.prisma.integration.findUnique({
      where: { id: integrationId },
    });
    if (!integration) {
      throw new NotFoundException('Integration not found');
    }

    await this.workspacesService.assertMembership(
      userId,
      integration.workspaceId,
    );

    const updated = await this.prisma.integration.update({
      where: { id: integrationId },
      data: { status: 'REVOKED' },
    });

    return toIntegrationDto(updated);
  }

  /**
   * Returns a valid Google Drive OAuth2 access token for the workspace,
   * automatically refreshing it if expired or expiring within 60 seconds.
   * Returns null if no ACTIVE Google Drive integration exists for the workspace.
   */
  async getValidAccessToken(
    workspaceId: string,
    provider = 'google_drive',
  ): Promise<string | null> {
    const integration = await this.prisma.integration.findFirst({
      where: { workspaceId, provider, status: 'ACTIVE' },
      orderBy: { updatedAt: 'desc' },
    });
    if (!integration) {
      return null;
    }

    const creds = decryptCredentials<GoogleDriveOAuthCredentials>(
      integration.credentialsReference,
      this.getEncryptionSecret(),
    );

    if (!isOAuthTokenExpiring(creds.expiresAt)) {
      return creds.accessToken;
    }

    const { accessToken } = await this.refreshIntegrationCredentials(
      integration,
      creds,
    );
    return accessToken;
  }

  private async connectGoogleDriveWithCode(params: {
    userId: string;
    workspaceId: string;
    code: string;
    redirectUri?: string;
  }): Promise<IntegrationDto> {
    const {
      clientId,
      clientSecret,
      redirectUri: defaultRedirectUri,
    } = this.assertGoogleOAuthConfigured();

    await this.workspacesService.assertMembership(
      params.userId,
      params.workspaceId,
    );

    const body = new URLSearchParams({
      code: params.code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: params.redirectUri?.trim() || defaultRedirectUri,
      grant_type: 'authorization_code',
    });

    const tokenRes = await this.fetchImpl(GOOGLE_OAUTH_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });

    const tokenData = (await tokenRes.json()) as GoogleTokenExchangeResponse;
    if (!tokenRes.ok || !tokenData.access_token) {
      const detail =
        tokenData.error_description ||
        tokenData.error ||
        `HTTP ${tokenRes.status}`;
      throw new BadRequestException(
        `Failed to exchange Google OAuth2 authorization code: ${detail}`,
      );
    }

    const existing = await this.prisma.integration.findFirst({
      where: { workspaceId: params.workspaceId, provider: 'google_drive' },
      orderBy: { updatedAt: 'desc' },
    });

    let refreshToken = tokenData.refresh_token;
    if (!refreshToken && existing) {
      try {
        const previous = decryptCredentials<GoogleDriveOAuthCredentials>(
          existing.credentialsReference,
          this.getEncryptionSecret(),
        );
        refreshToken = previous.refreshToken;
      } catch {
        // Ignore if previous credentials cannot be decrypted
      }
    }

    if (!refreshToken) {
      throw new BadRequestException(
        'Google OAuth2 did not return a refresh_token; please reconnect with consent',
      );
    }

    const expiresInSec =
      typeof tokenData.expires_in === 'number' ? tokenData.expires_in : 3600;
    const expiresAt = Date.now() + expiresInSec * 1000;

    const userInfo = await this.fetchGoogleUserInfo(tokenData.access_token);

    const credentials: GoogleDriveOAuthCredentials = {
      accessToken: tokenData.access_token,
      refreshToken,
      expiresAt,
      scope: tokenData.scope,
      tokenType: tokenData.token_type,
    };

    const encrypted = encryptCredentials(
      credentials,
      this.getEncryptionSecret(),
    );

    const metadata: IntegrationMetadata = {
      accountEmail: userInfo?.email ?? null,
      accountName: userInfo?.name ?? null,
      expiresAt: new Date(expiresAt).toISOString(),
      scope: tokenData.scope ?? null,
      lastError: null,
    };

    const saved = existing
      ? await this.prisma.integration.update({
          where: { id: existing.id },
          data: {
            credentialsReference: encrypted,
            status: 'ACTIVE',
            metadata: metadata as Prisma.InputJsonValue,
          },
        })
      : await this.prisma.integration.create({
          data: {
            workspaceId: params.workspaceId,
            provider: 'google_drive',
            credentialsReference: encrypted,
            status: 'ACTIVE',
            metadata: metadata as Prisma.InputJsonValue,
          },
        });

    return toIntegrationDto(saved);
  }

  private async refreshIntegrationCredentials(
    integration: {
      id: string;
      metadata: Prisma.JsonValue | null;
    },
    creds: GoogleDriveOAuthCredentials,
  ) {
    const { clientId, clientSecret } = this.assertGoogleOAuthConfigured();
    const existingMeta =
      integration.metadata &&
      typeof integration.metadata === 'object' &&
      !Array.isArray(integration.metadata)
        ? (integration.metadata as Record<string, unknown>)
        : {};

    try {
      const refreshed = await refreshGoogleOAuthToken({
        clientId,
        clientSecret,
        refreshToken: creds.refreshToken,
        fetchImpl: this.fetchImpl,
      });

      const updatedCreds: GoogleDriveOAuthCredentials = {
        accessToken: refreshed.accessToken,
        refreshToken: refreshed.refreshToken ?? creds.refreshToken,
        expiresAt: refreshed.expiresAt,
        scope: refreshed.scope ?? creds.scope,
        tokenType: refreshed.tokenType ?? creds.tokenType,
      };

      const encrypted = encryptCredentials(
        updatedCreds,
        this.getEncryptionSecret(),
      );

      const updated = await this.prisma.integration.update({
        where: { id: integration.id },
        data: {
          credentialsReference: encrypted,
          status: 'ACTIVE',
          metadata: {
            ...existingMeta,
            expiresAt: new Date(updatedCreds.expiresAt).toISOString(),
            lastError: null,
          } as Prisma.InputJsonValue,
        },
      });

      return { integration: updated, accessToken: updatedCreds.accessToken };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      await this.prisma.integration.update({
        where: { id: integration.id },
        data: {
          status: 'ERROR',
          metadata: {
            ...existingMeta,
            lastError: message,
          } as Prisma.InputJsonValue,
        },
      });
      throw new BadRequestException(message);
    }
  }

  private async fetchGoogleUserInfo(
    accessToken: string,
  ): Promise<GoogleUserInfoResponse | null> {
    try {
      const res = await this.fetchImpl(GOOGLE_USERINFO_URL, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!res.ok) return null;
      return (await res.json()) as GoogleUserInfoResponse;
    } catch {
      return null;
    }
  }

  private assertGoogleOAuthConfigured(): {
    clientId: string;
    clientSecret: string;
    redirectUri: string;
  } {
    const clientId = this.config.googleOAuthClientId;
    const clientSecret = this.config.googleOAuthClientSecret;
    const redirectUri =
      this.config.googleOAuthRedirectUri ??
      `http://localhost:${this.config.apiPort}/api/v1/integrations/google-drive/callback`;

    if (!clientId || !clientSecret) {
      throw new BadRequestException(
        'Google OAuth2 is not configured (missing GOOGLE_OAUTH_CLIENT_ID or GOOGLE_OAUTH_CLIENT_SECRET)',
      );
    }

    return { clientId, clientSecret, redirectUri };
  }

  private getEncryptionSecret(): string {
    return resolveIntegrationsEncryptionSecret(this.config);
  }
}
