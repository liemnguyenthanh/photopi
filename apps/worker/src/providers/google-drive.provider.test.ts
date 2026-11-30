import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { AppConfig } from '@photopi/config';
import {
  decryptCredentials,
  encryptCredentials,
  type GoogleDriveOAuthCredentials,
} from '@photopi/shared';
import { GoogleDriveStorageProvider } from './google-drive.provider';
import {
  createStorageProvider,
  type IntegrationDatabaseClient,
} from './storage-provider.factory';

const testConfig: AppConfig = {
  databaseUrl: 'postgresql://localhost/test',
  redisHost: 'localhost',
  redisPort: 6379,
  jwtSecret: 'test-jwt-secret',
  jwtExpiresIn: '1h',
  apiPort: 3001,
  storageMode: 'google_drive',
  googleDriveApiKey: 'public-api-key',
  googleOAuthClientId: 'google-client-id',
  googleOAuthClientSecret: 'google-client-secret',
  integrationsEncryptionKey: 'worker-encryption-secret',
  imageCacheDir: '/tmp/photopi-worker-cache',
};

describe('GoogleDriveStorageProvider', () => {
  it('uses Bearer access token for private folders and omits apiKey', async () => {
    const requests: Array<{ url: string; auth?: string }> = [];

    const mockFetch: typeof fetch = async (input, init) => {
      const headers = (init?.headers ?? {}) as Record<string, string>;
      requests.push({ url: input.toString(), auth: headers.Authorization });
      return new Response(
        JSON.stringify({
          files: [
            {
              id: 'file-1',
              name: 'private-photo.jpg',
              mimeType: 'image/jpeg',
              size: '2048',
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    };

    const provider = new GoogleDriveStorageProvider({
      apiKey: 'public-api-key',
      getAccessToken: async () => 'ya29.private-access-token',
      fetchImpl: mockFetch,
    });

    const result = await provider.listFiles('private-folder-id');
    assert.equal(result.items.length, 1);
    assert.equal(result.items[0].filename, 'private-photo.jpg');
    assert.equal(requests[0].auth, 'Bearer ya29.private-access-token');
    assert.equal(requests[0].url.includes('key=public-api-key'), false);
  });

  it('falls back to apiKey for public folders when no OAuth access token is present', async () => {
    const requests: Array<{ url: string; auth?: string }> = [];

    const mockFetch: typeof fetch = async (input, init) => {
      const headers = (init?.headers ?? {}) as Record<string, string>;
      requests.push({ url: input.toString(), auth: headers.Authorization });
      return new Response(
        JSON.stringify({
          id: 'file-2',
          name: 'public-photo.jpg',
          mimeType: 'image/jpeg',
          size: '1024',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    };

    const provider = new GoogleDriveStorageProvider({
      apiKey: 'public-api-key',
      getAccessToken: async () => undefined,
      fetchImpl: mockFetch,
    });

    const meta = await provider.getFileMetadata('file-2');
    assert.equal(meta.filename, 'public-photo.jpg');
    assert.equal(requests[0].auth, undefined);
    assert.ok(requests[0].url.includes('key=public-api-key'));
  });

  it('retries once with forced token refresh when Google Drive returns 401', async () => {
    const tokensSeen: string[] = [];
    let callCount = 0;

    const mockFetch: typeof fetch = async (_input, init) => {
      const headers = (init?.headers ?? {}) as Record<string, string>;
      tokensSeen.push(headers.Authorization ?? '');
      callCount += 1;
      if (callCount === 1) {
        return new Response('Unauthorized', { status: 401 });
      }
      return new Response(JSON.stringify({ files: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    };

    const provider = new GoogleDriveStorageProvider({
      getAccessToken: async (forceRefresh) =>
        forceRefresh ? 'ya29.fresh-token' : 'ya29.stale-token',
      fetchImpl: mockFetch,
    });

    await provider.listFiles('folder-1');
    assert.deepEqual(tokensSeen, [
      'Bearer ya29.stale-token',
      'Bearer ya29.fresh-token',
    ]);
  });

  it('retries transient Drive rate-limit and server errors with exponential backoff', async () => {
    const retryDelays: number[] = [];
    let callCount = 0;
    const mockFetch: typeof fetch = async () => {
      callCount += 1;
      if (callCount === 1) {
        return new Response('Too many requests', {
          status: 429,
          headers: { 'Retry-After': '2' },
        });
      }
      if (callCount === 2) {
        return new Response('Service unavailable', { status: 503 });
      }
      if (callCount === 3) {
        return new Response(
          JSON.stringify({
            error: { errors: [{ reason: 'userRateLimitExceeded' }] },
          }),
          { status: 403, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify({ files: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    };

    const provider = new GoogleDriveStorageProvider({
      fetchImpl: mockFetch,
      retry: {
        sleep: async (delayMs) => {
          retryDelays.push(delayMs);
        },
        random: () => 0,
      },
    });

    const result = await provider.listFiles('folder-1');

    assert.deepEqual(result.items, []);
    assert.equal(callCount, 4);
    assert.deepEqual(retryDelays, [2000, 2000, 4000]);
  });

  it('does not retry non-rate-limit permission errors', async () => {
    let callCount = 0;
    const provider = new GoogleDriveStorageProvider({
      fetchImpl: async () => {
        callCount += 1;
        return new Response(
          JSON.stringify({
            error: { errors: [{ reason: 'insufficientFilePermissions' }] },
          }),
          { status: 403, headers: { 'Content-Type': 'application/json' } },
        );
      },
      retry: {
        sleep: async () => {},
      },
    });

    await assert.rejects(
      () => provider.listFiles('private-folder'),
      /Google Drive listFiles failed \(403\)/,
    );
    assert.equal(callCount, 1);
  });

  it('does not retry OAuth token provider errors', async () => {
    let tokenCallCount = 0;
    const provider = new GoogleDriveStorageProvider({
      getAccessToken: async () => {
        tokenCallCount += 1;
        throw new Error('OAuth credentials are invalid');
      },
      fetchImpl: async () => {
        throw new Error('Fetch should not run');
      },
      retry: {
        sleep: async () => {},
      },
    });

    await assert.rejects(
      () => provider.listFiles('private-folder'),
      /OAuth credentials are invalid/,
    );
    assert.equal(tokenCallCount, 1);
  });

  it('createStorageProvider decrypts and auto-refreshes expired workspace integration credentials', async () => {
    const expiredCreds: GoogleDriveOAuthCredentials = {
      accessToken: 'ya29.expired',
      refreshToken: '1//refresh-token',
      expiresAt: Date.now() - 5000,
    };
    let storedEncrypted = encryptCredentials(
      expiredCreds,
      testConfig.integrationsEncryptionKey!,
    );

    const prisma: IntegrationDatabaseClient = {
      integration: {
        findFirst: async () => ({
          id: 'int_1',
          credentialsReference: storedEncrypted,
          metadata: {},
        }),
        update: async ({ data }) => {
          if (data.credentialsReference) {
            storedEncrypted = data.credentialsReference;
          }
          return {};
        },
      },
    };

    const authHeaders: string[] = [];
    const mockFetch: typeof fetch = async (input, init) => {
      const url = input.toString();
      if (url.includes('oauth2.googleapis.com/token')) {
        return new Response(
          JSON.stringify({
            access_token: 'ya29.new-worker-token',
            expires_in: 3600,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }

      const headers = (init?.headers ?? {}) as Record<string, string>;
      authHeaders.push(headers.Authorization ?? '');
      return new Response(JSON.stringify({ files: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    };

    const provider = createStorageProvider(testConfig, 'private-folder-id', {
      prisma,
      workspaceId: 'ws_1',
      fetchImpl: mockFetch,
    });

    await provider.listFiles('private-folder-id');
    assert.deepEqual(authHeaders, ['Bearer ya29.new-worker-token']);

    const decrypted = decryptCredentials<GoogleDriveOAuthCredentials>(
      storedEncrypted,
      testConfig.integrationsEncryptionKey!,
    );
    assert.equal(decrypted.accessToken, 'ya29.new-worker-token');
    assert.equal(decrypted.refreshToken, '1//refresh-token');
  });
});
