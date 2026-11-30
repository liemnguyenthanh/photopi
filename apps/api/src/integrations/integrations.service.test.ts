import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import * as jwt from 'jsonwebtoken';
import { AppConfig } from '@photopi/config';
import {
  decryptCredentials,
  encryptCredentials,
  GoogleDriveOAuthCredentials,
} from '@photopi/shared';
import { PrismaService } from '../prisma/prisma.service';
import { WorkspacesService } from '../workspaces/workspaces.service';
import { IntegrationsService } from './integrations.service';

const baseConfig: AppConfig = {
  databaseUrl: 'postgresql://localhost/test',
  redisHost: 'localhost',
  redisPort: 6379,
  jwtSecret: 'test-jwt-secret',
  jwtExpiresIn: '1h',
  apiPort: 3001,
  storageMode: 'google_drive',
  googleOAuthClientId: 'google-client-id',
  googleOAuthClientSecret: 'google-client-secret',
  googleOAuthRedirectUri:
    'http://localhost:3001/api/v1/integrations/google-drive/callback',
  integrationsEncryptionKey: 'super-secret-integrations-key-32bytes',
  imageCacheDir: '/tmp/photopi-test-cache',
};

describe('IntegrationsService (INT-001)', () => {
  const mockWorkspaces = {
    resolveWorkspaceId: async (_userId: string, requested?: string) =>
      requested ?? 'ws_1',
    assertMembership: async () => undefined,
  } as unknown as WorkspacesService;

  it('generates Google OAuth2 auth URL with offline access, consent prompt, and signed state', async () => {
    const prisma = {} as unknown as PrismaService;
    const service = new IntegrationsService(prisma, mockWorkspaces, baseConfig);

    const result = await service.createGoogleDriveAuthUrl('user_1', {
      workspaceId: 'ws_1',
      redirectUri: 'http://localhost:3000/settings/integrations',
    });

    const parsed = new URL(result.url);
    assert.equal(parsed.origin, 'https://accounts.google.com');
    assert.equal(parsed.searchParams.get('client_id'), 'google-client-id');
    assert.equal(parsed.searchParams.get('access_type'), 'offline');
    assert.equal(parsed.searchParams.get('prompt'), 'consent');
    assert.ok(
      parsed.searchParams
        .get('scope')
        ?.includes('https://www.googleapis.com/auth/drive.readonly'),
    );

    const decoded = jwt.verify(result.state, baseConfig.jwtSecret) as {
      sub: string;
      workspaceId: string;
      provider: string;
      redirectUri?: string;
    };
    assert.equal(decoded.sub, 'user_1');
    assert.equal(decoded.workspaceId, 'ws_1');
    assert.equal(decoded.provider, 'google_drive');
    assert.equal(
      decoded.redirectUri,
      'http://localhost:3000/settings/integrations',
    );
  });

  it('handles OAuth2 callback, encrypts credentialsReference, and stores integration', async () => {
    let savedRow: Record<string, unknown> | null = null;
    const now = new Date();

    const prisma = {
      integration: {
        findFirst: async () => null,
        create: async ({ data }: { data: Record<string, unknown> }) => {
          savedRow = {
            id: 'int_1',
            ...data,
            createdAt: now,
            updatedAt: now,
          };
          return savedRow;
        },
      },
    } as unknown as PrismaService;

    const mockFetch: typeof fetch = async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('oauth2.googleapis.com/token')) {
        return new Response(
          JSON.stringify({
            access_token: 'ya29.initial-access-token',
            refresh_token: '1//initial-refresh-token',
            expires_in: 3600,
            scope: 'https://www.googleapis.com/auth/drive.readonly',
            token_type: 'Bearer',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.includes('googleapis.com/oauth2/v2/userinfo')) {
        return new Response(
          JSON.stringify({
            email: 'photographer@example.com',
            name: 'Studio Photographer',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      throw new Error(`Unexpected fetch URL: ${url}`);
    };

    const service = new IntegrationsService(
      prisma,
      mockWorkspaces,
      baseConfig,
      mockFetch,
    );

    const { state } = await service.createGoogleDriveAuthUrl('user_1', {
      workspaceId: 'ws_1',
    });

    const { integration } = await service.handleGoogleDriveCallbackGet({
      code: 'auth-code-123',
      state,
    });

    assert.equal(integration.id, 'int_1');
    assert.equal(integration.workspaceId, 'ws_1');
    assert.equal(integration.provider, 'google_drive');
    assert.equal(integration.status, 'ACTIVE');
    assert.equal(integration.accountEmail, 'photographer@example.com');
    assert.equal(integration.accountName, 'Studio Photographer');
    assert.ok(savedRow);

    const encryptedRef = (savedRow as { credentialsReference: string })
      .credentialsReference;
    assert.ok(encryptedRef.startsWith('v1:'));
    assert.equal(encryptedRef.includes('ya29.initial-access-token'), false);
    assert.equal(encryptedRef.includes('1//initial-refresh-token'), false);

    const decrypted = decryptCredentials<GoogleDriveOAuthCredentials>(
      encryptedRef,
      baseConfig.integrationsEncryptionKey!,
    );
    assert.equal(decrypted.accessToken, 'ya29.initial-access-token');
    assert.equal(decrypted.refreshToken, '1//initial-refresh-token');
  });

  it('automatically refreshes expired access token and updates encrypted credentials', async () => {
    const expiredCreds: GoogleDriveOAuthCredentials = {
      accessToken: 'ya29.expired-token',
      refreshToken: '1//valid-refresh-token',
      expiresAt: Date.now() - 10_000,
    };
    const encryptedExpired = encryptCredentials(
      expiredCreds,
      baseConfig.integrationsEncryptionKey!,
    );

    let updatedCredsRef = '';
    const now = new Date();
    const prisma = {
      integration: {
        findFirst: async () => ({
          id: 'int_1',
          workspaceId: 'ws_1',
          provider: 'google_drive',
          credentialsReference: encryptedExpired,
          status: 'ACTIVE',
          metadata: { accountEmail: 'photographer@example.com' },
          createdAt: now,
          updatedAt: now,
        }),
        update: async ({
          data,
        }: {
          data: { credentialsReference: string; status: string };
        }) => {
          updatedCredsRef = data.credentialsReference;
          return {
            id: 'int_1',
            workspaceId: 'ws_1',
            provider: 'google_drive',
            credentialsReference: data.credentialsReference,
            status: data.status,
            metadata: {},
            createdAt: now,
            updatedAt: now,
          };
        },
      },
    } as unknown as PrismaService;

    const mockFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          access_token: 'ya29.refreshed-token',
          expires_in: 3600,
          token_type: 'Bearer',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );

    const service = new IntegrationsService(
      prisma,
      mockWorkspaces,
      baseConfig,
      mockFetch,
    );

    const token = await service.getValidAccessToken('ws_1');
    assert.equal(token, 'ya29.refreshed-token');

    const decrypted = decryptCredentials<GoogleDriveOAuthCredentials>(
      updatedCredsRef,
      baseConfig.integrationsEncryptionKey!,
    );
    assert.equal(decrypted.accessToken, 'ya29.refreshed-token');
    assert.equal(decrypted.refreshToken, '1//valid-refresh-token');
    assert.ok(decrypted.expiresAt > Date.now());
  });
});
