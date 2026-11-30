import type { AppConfig } from '@photopi/config';
import type { StorageProvider } from '@photopi/contracts';
import type { Prisma } from '@photopi/database';
import {
  decryptCredentials,
  encryptCredentials,
  type GoogleDriveOAuthCredentials,
  isOAuthTokenExpiring,
  refreshGoogleOAuthToken,
  resolveIntegrationsEncryptionSecret,
} from '@photopi/shared';
import { GoogleDriveStorageProvider } from './google-drive.provider';
import { MockStorageProvider } from './mock-storage.provider';

export interface IntegrationDatabaseClient {
  integration: {
    findFirst(args: {
      where: { workspaceId: string; provider: string; status: 'ACTIVE' };
      orderBy: { updatedAt: 'desc' };
    }): Promise<{
      id: string;
      credentialsReference: string;
      metadata: unknown;
    } | null>;
    update(args: {
      where: { id: string };
      data: {
        credentialsReference?: string;
        status?: 'ACTIVE' | 'REVOKED' | 'ERROR';
        metadata?: Prisma.InputJsonValue;
      };
    }): Promise<unknown>;
  };
}

export interface CreateStorageProviderOptions {
  prisma?: IntegrationDatabaseClient;
  workspaceId?: string;
  fetchImpl?: typeof fetch;
}

/**
 * Resolves and auto-refreshes the workspace's Google Drive OAuth2 access token
 * from the integrations table. Returns undefined when no active integration exists,
 * allowing GoogleDriveStorageProvider to fall back to GOOGLE_DRIVE_API_KEY for public folders.
 */
export function createWorkspaceGoogleDriveTokenProvider(
  prisma: IntegrationDatabaseClient,
  config: AppConfig,
  workspaceId: string,
  fetchImpl?: typeof fetch,
): (forceRefresh?: boolean) => Promise<string | undefined> {
  return async (forceRefresh = false): Promise<string | undefined> => {
    const integration = await prisma.integration.findFirst({
      where: { workspaceId, provider: 'google_drive', status: 'ACTIVE' },
      orderBy: { updatedAt: 'desc' },
    });

    if (!integration) {
      return undefined;
    }

    const secret = resolveIntegrationsEncryptionSecret(config);
    const creds = decryptCredentials<GoogleDriveOAuthCredentials>(
      integration.credentialsReference,
      secret,
    );

    if (!forceRefresh && !isOAuthTokenExpiring(creds.expiresAt)) {
      return creds.accessToken;
    }

    if (!config.googleOAuthClientId || !config.googleOAuthClientSecret) {
      throw new Error(
        'Cannot refresh Google OAuth2 token: GOOGLE_OAUTH_CLIENT_ID or GOOGLE_OAUTH_CLIENT_SECRET is missing',
      );
    }

    const existingMeta =
      integration.metadata &&
      typeof integration.metadata === 'object' &&
      !Array.isArray(integration.metadata)
        ? (integration.metadata as Record<string, unknown>)
        : {};

    try {
      const refreshed = await refreshGoogleOAuthToken({
        clientId: config.googleOAuthClientId,
        clientSecret: config.googleOAuthClientSecret,
        refreshToken: creds.refreshToken,
        fetchImpl,
      });

      const updatedCreds: GoogleDriveOAuthCredentials = {
        accessToken: refreshed.accessToken,
        refreshToken: refreshed.refreshToken ?? creds.refreshToken,
        expiresAt: refreshed.expiresAt,
        scope: refreshed.scope ?? creds.scope,
        tokenType: refreshed.tokenType ?? creds.tokenType,
      };

      const encrypted = encryptCredentials(updatedCreds, secret);

      await prisma.integration.update({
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

      return updatedCreds.accessToken;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      await prisma.integration.update({
        where: { id: integration.id },
        data: {
          status: 'ERROR',
          metadata: {
            ...existingMeta,
            lastError: message,
          } as Prisma.InputJsonValue,
        },
      });
      throw err;
    }
  };
}

/**
 * Resolves the appropriate StorageProvider based on AppConfig.storageMode
 * or an explicit `mock://` source prefix.
 */
export function createStorageProvider(
  config: AppConfig,
  sourceFolderIdOrUrl?: string,
  options: CreateStorageProviderOptions = {},
): StorageProvider {
  if (
    sourceFolderIdOrUrl?.startsWith('mock://') ||
    config.storageMode === 'mock'
  ) {
    return new MockStorageProvider();
  }

  const getAccessToken =
    options.prisma && options.workspaceId
      ? createWorkspaceGoogleDriveTokenProvider(
          options.prisma,
          config,
          options.workspaceId,
          options.fetchImpl,
        )
      : undefined;

  return new GoogleDriveStorageProvider({
    apiKey: config.googleDriveApiKey,
    getAccessToken,
    fetchImpl: options.fetchImpl,
  });
}
