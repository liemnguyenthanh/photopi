import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from 'crypto';

/**
 * Extracts a Google Drive folder ID from standard Drive folder URLs or raw folder IDs.
 * Supports:
 * - https://drive.google.com/drive/folders/<ID>
 * - https://drive.google.com/drive/u/0/folders/<ID>?usp=sharing
 * - https://drive.google.com/open?id=<ID>
 * - mock://<ID> (for local dev/testing)
 */
export function extractGoogleDriveFolderId(folderUrl: string): string | null {
  const trimmed = folderUrl.trim();
  if (!trimmed) return null;

  if (trimmed.startsWith('mock://')) {
    const id = trimmed.slice('mock://'.length).trim();
    return /^[a-zA-Z0-9_-]{3,}$/.test(id) ? id : null;
  }

  try {
    const url = new URL(trimmed);
    if (!url.hostname.includes('drive.google.com')) {
      return null;
    }

    const folderMatch = url.pathname.match(/\/folders\/([a-zA-Z0-9_-]+)/);
    if (folderMatch?.[1]) {
      return folderMatch[1];
    }

    const idParam = url.searchParams.get('id');
    if (idParam && /^[a-zA-Z0-9_-]{10,}$/.test(idParam)) {
      return idParam;
    }

    return null;
  } catch {
    return null;
  }
}

export function hashPublicToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function generatePublicToken(): string {
  return randomBytes(24).toString('base64url');
}

export function slugify(input: string): string {
  return (
    input
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9\s-]/g, '')
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '') || 'item'
  );
}

export function isSupportedImageMimeType(mimeType: string): boolean {
  return mimeType.startsWith('image/') && !mimeType.includes('svg');
}

export interface GoogleDriveOAuthCredentials {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  scope?: string;
  tokenType?: string;
}

const ENCRYPTION_PREFIX = 'v1';

function deriveEncryptionKey(secret: string): Buffer {
  if (!secret) {
    throw new Error('Encryption secret must not be empty');
  }
  return createHash('sha256').update(secret).digest();
}

export function resolveIntegrationsEncryptionSecret(config: {
  integrationsEncryptionKey?: string;
  jwtSecret: string;
}): string {
  return config.integrationsEncryptionKey || config.jwtSecret;
}

/**
 * Encrypts a JSON-serializable credentials payload using AES-256-GCM.
 */
export function encryptCredentials(payload: unknown, secret: string): string {
  const key = deriveEncryptionKey(secret);
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const plaintext = Buffer.from(JSON.stringify(payload), 'utf8');
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return [
    ENCRYPTION_PREFIX,
    iv.toString('base64url'),
    authTag.toString('base64url'),
    ciphertext.toString('base64url'),
  ].join(':');
}

/**
 * Decrypts a credentials string produced by encryptCredentials.
 */
export function decryptCredentials<T = unknown>(
  encrypted: string,
  secret: string,
): T {
  const parts = encrypted.split(':');
  if (parts.length !== 4 || parts[0] !== ENCRYPTION_PREFIX) {
    throw new Error('Invalid encrypted credentials format');
  }

  const [, ivB64, tagB64, dataB64] = parts;
  const key = deriveEncryptionKey(secret);
  const iv = Buffer.from(ivB64, 'base64url');
  const authTag = Buffer.from(tagB64, 'base64url');
  const ciphertext = Buffer.from(dataB64, 'base64url');

  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(authTag);
  const plaintext = Buffer.concat([
    decipher.update(ciphertext),
    decipher.final(),
  ]);
  return JSON.parse(plaintext.toString('utf8')) as T;
}

export function isOAuthTokenExpiring(
  expiresAt: number,
  bufferMs = 60_000,
): boolean {
  return Date.now() + bufferMs >= expiresAt;
}

export interface RefreshGoogleOAuthTokenParams {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  fetchImpl?: typeof fetch;
}

export interface RefreshedGoogleOAuthToken {
  accessToken: string;
  expiresAt: number;
  refreshToken?: string;
  scope?: string;
  tokenType?: string;
}

interface GoogleTokenResponse {
  access_token?: string;
  expires_in?: number;
  refresh_token?: string;
  scope?: string;
  token_type?: string;
  error?: string;
  error_description?: string;
}

/**
 * Exchanges a Google OAuth2 refresh_token for a fresh access_token.
 */
export async function refreshGoogleOAuthToken(
  params: RefreshGoogleOAuthTokenParams,
): Promise<RefreshedGoogleOAuthToken> {
  const fetchFn = params.fetchImpl ?? fetch;
  const body = new URLSearchParams({
    client_id: params.clientId,
    client_secret: params.clientSecret,
    refresh_token: params.refreshToken,
    grant_type: 'refresh_token',
  });

  const response = await fetchFn('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });

  const data = (await response.json()) as GoogleTokenResponse;
  if (!response.ok || !data.access_token) {
    const detail =
      data.error_description || data.error || `HTTP ${response.status}`;
    throw new Error(`Failed to refresh Google OAuth2 token: ${detail}`);
  }

  const expiresInSec =
    typeof data.expires_in === 'number' ? data.expires_in : 3600;
  return {
    accessToken: data.access_token,
    expiresAt: Date.now() + expiresInSec * 1000,
    refreshToken: data.refresh_token,
    scope: data.scope,
    tokenType: data.token_type,
  };
}
