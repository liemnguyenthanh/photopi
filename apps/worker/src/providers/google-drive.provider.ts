import { Readable } from 'stream';
import type { ReadableStream as WebReadableStream } from 'stream/web';
import type { StorageFile, StorageProvider } from '@photopi/contracts';
import { extractGoogleDriveFolderId } from '@photopi/shared';

const DRIVE_FILES_BASE_URL = 'https://www.googleapis.com/drive/v3/files';

interface GoogleDriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  md5Checksum?: string;
  thumbnailLink?: string;
  imageMediaMetadata?: {
    width?: number;
    height?: number;
  };
}

interface GoogleDriveListResponse {
  nextPageToken?: string;
  files?: GoogleDriveFileItem[];
}

export interface GoogleDriveStorageProviderOptions {
  apiKey?: string;
  accessToken?: string;
  getAccessToken?: (
    forceRefresh?: boolean,
  ) => Promise<string | null | undefined>;
  fetchImpl?: typeof fetch;
  retry?: {
    maxRetries?: number;
    baseDelayMs?: number;
    maxDelayMs?: number;
    sleep?: (delayMs: number) => Promise<void>;
    random?: () => number;
  };
}

interface GoogleDriveErrorResponse {
  error?: {
    errors?: Array<{ reason?: string }>;
  };
}

const RETRYABLE_DRIVE_ERROR_REASONS = new Set([
  'rateLimitExceeded',
  'userRateLimitExceeded',
]);

class GoogleDriveFetchError extends Error {
  constructor(readonly originalError: unknown) {
    super(
      originalError instanceof Error
        ? originalError.message
        : String(originalError),
    );
    this.name = 'GoogleDriveFetchError';
  }
}

async function isRetryableResponse(response: Response): Promise<boolean> {
  if (response.status === 429 || response.status >= 500) {
    return true;
  }
  if (response.status !== 403) {
    return false;
  }

  try {
    const body = (await response.clone().json()) as GoogleDriveErrorResponse;
    return (
      body.error?.errors?.some((error) =>
        RETRYABLE_DRIVE_ERROR_REASONS.has(error.reason ?? ''),
      ) ?? false
    );
  } catch {
    return false;
  }
}

function parseRetryAfterMs(response?: Response): number | undefined {
  const retryAfter = response?.headers.get('Retry-After');
  if (!retryAfter) {
    return undefined;
  }

  const seconds = Number(retryAfter);
  if (Number.isFinite(seconds)) {
    return Math.max(0, seconds * 1000);
  }

  const dateMs = Date.parse(retryAfter);
  return Number.isNaN(dateMs) ? undefined : Math.max(0, dateMs - Date.now());
}

function mapDriveFileToStorageFile(file: GoogleDriveFileItem): StorageFile {
  return {
    fileId: file.id,
    filename: file.name,
    mimeType: file.mimeType,
    fileSize: file.size ? Number.parseInt(file.size, 10) : 0,
    width: file.imageMediaMetadata?.width,
    height: file.imageMediaMetadata?.height,
    checksum: file.md5Checksum,
    metadata: {
      source: 'google_drive',
      imageMediaMetadata: file.imageMediaMetadata ?? null,
      thumbnailLink: file.thumbnailLink ?? null,
    },
  };
}

/**
 * StorageProvider implementation backed by Google Drive API v3.
 * Supports both private folders (via OAuth2 Bearer access token) and
 * public folders (via GOOGLE_DRIVE_API_KEY), cursor pagination, and media streaming.
 */
export class GoogleDriveStorageProvider implements StorageProvider {
  private readonly apiKey?: string;
  private readonly accessToken?: string;
  private readonly getAccessToken?: (
    forceRefresh?: boolean,
  ) => Promise<string | null | undefined>;
  private readonly fetchImpl: typeof fetch;
  private readonly maxRetries: number;
  private readonly baseRetryDelayMs: number;
  private readonly maxRetryDelayMs: number;
  private readonly sleep: (delayMs: number) => Promise<void>;
  private readonly random: () => number;

  constructor(options: GoogleDriveStorageProviderOptions = {}) {
    this.apiKey = options.apiKey;
    this.accessToken = options.accessToken;
    this.getAccessToken = options.getAccessToken;
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.maxRetries = Math.max(0, options.retry?.maxRetries ?? 5);
    this.baseRetryDelayMs = Math.max(0, options.retry?.baseDelayMs ?? 1000);
    this.maxRetryDelayMs = Math.max(
      this.baseRetryDelayMs,
      options.retry?.maxDelayMs ?? 64_000,
    );
    this.sleep =
      options.retry?.sleep ??
      ((delayMs) => new Promise((resolve) => setTimeout(resolve, delayMs)));
    this.random = options.retry?.random ?? Math.random;
  }

  async validateSource(input: {
    folderUrl: string;
  }): Promise<{ folderId: string }> {
    const trimmed = input.folderUrl.trim();
    const extracted = extractGoogleDriveFolderId(trimmed);
    if (extracted) {
      return { folderId: extracted };
    }

    if (/^[a-zA-Z0-9_-]{10,}$/.test(trimmed)) {
      return { folderId: trimmed };
    }

    throw new Error(
      `Invalid Google Drive folder URL or ID: ${input.folderUrl}`,
    );
  }

  async listFiles(
    sourceId: string,
    cursor?: string,
  ): Promise<{ items: StorageFile[]; nextCursor?: string }> {
    const response = await this.fetchWithAuth(() => {
      const url = new URL(DRIVE_FILES_BASE_URL);
      url.searchParams.set('q', `'${sourceId}' in parents and trashed = false`);
      url.searchParams.set(
        'fields',
        'nextPageToken, files(id, name, mimeType, size, md5Checksum, thumbnailLink, imageMediaMetadata(width, height))',
      );
      url.searchParams.set('pageSize', '100');
      url.searchParams.set('supportsAllDrives', 'true');
      url.searchParams.set('includeItemsFromAllDrives', 'true');

      if (cursor) {
        url.searchParams.set('pageToken', cursor);
      }
      return url;
    });

    if (!response.ok) {
      const body = await response.text();
      throw new Error(
        `Google Drive listFiles failed (${response.status}): ${body}`,
      );
    }

    const data = (await response.json()) as GoogleDriveListResponse;
    const items = (data.files ?? []).map(mapDriveFileToStorageFile);

    return {
      items,
      nextCursor: data.nextPageToken || undefined,
    };
  }

  async getFileMetadata(fileId: string): Promise<StorageFile> {
    const response = await this.fetchWithAuth(() => {
      const url = new URL(
        `${DRIVE_FILES_BASE_URL}/${encodeURIComponent(fileId)}`,
      );
      url.searchParams.set(
        'fields',
        'id, name, mimeType, size, md5Checksum, imageMediaMetadata(width, height)',
      );
      url.searchParams.set('supportsAllDrives', 'true');
      return url;
    });

    if (!response.ok) {
      const body = await response.text();
      throw new Error(
        `Google Drive getFileMetadata failed (${response.status}): ${body}`,
      );
    }

    const file = (await response.json()) as GoogleDriveFileItem;
    return mapDriveFileToStorageFile(file);
  }

  async getFileStream(fileId: string): Promise<Readable> {
    const response = await this.fetchWithAuth(() => {
      const url = new URL(
        `${DRIVE_FILES_BASE_URL}/${encodeURIComponent(fileId)}`,
      );
      url.searchParams.set('alt', 'media');
      url.searchParams.set('supportsAllDrives', 'true');
      return url;
    });

    if (!response.ok) {
      const body = await response.text();
      throw new Error(
        `Google Drive getFileStream failed (${response.status}): ${body}`,
      );
    }

    if (!response.body) {
      const buffer = Buffer.from(await response.arrayBuffer());
      return Readable.from(buffer);
    }

    return Readable.fromWeb(response.body as unknown as WebReadableStream);
  }

  private async fetchWithAuth(buildUrl: () => URL): Promise<Response> {
    let retryCount = 0;
    let forceRefresh = false;
    let tokenRefreshed = false;

    while (true) {
      let response: Response;
      try {
        const shouldForceRefresh = forceRefresh;
        forceRefresh = false;
        response = await this.executeRequest(buildUrl(), shouldForceRefresh);
      } catch (error) {
        if (!(error instanceof GoogleDriveFetchError)) {
          throw error;
        }
        if (retryCount >= this.maxRetries) {
          throw error.originalError;
        }
        retryCount += 1;
        await this.waitBeforeRetry(retryCount);
        continue;
      }

      if (response.status === 401 && this.getAccessToken && !tokenRefreshed) {
        tokenRefreshed = true;
        forceRefresh = true;
        continue;
      }

      if (
        !(await isRetryableResponse(response)) ||
        retryCount >= this.maxRetries
      ) {
        return response;
      }

      retryCount += 1;
      await this.waitBeforeRetry(retryCount, response);
    }
  }

  private async waitBeforeRetry(
    retryCount: number,
    response?: Response,
  ): Promise<void> {
    const exponentialDelay = Math.min(
      this.baseRetryDelayMs * 2 ** (retryCount - 1),
      this.maxRetryDelayMs,
    );
    const jitter = Math.floor(Math.max(0, Math.min(1, this.random())) * 1000);
    const backoffDelay = Math.min(
      exponentialDelay + jitter,
      this.maxRetryDelayMs,
    );
    const retryAfterDelay = parseRetryAfterMs(response);
    await this.sleep(Math.max(backoffDelay, retryAfterDelay ?? 0));
  }

  private async executeRequest(
    url: URL,
    forceRefresh: boolean,
  ): Promise<Response> {
    const headers: Record<string, string> = {};
    const token = this.getAccessToken
      ? await this.getAccessToken(forceRefresh)
      : this.accessToken;

    if (token) {
      headers.Authorization = `Bearer ${token}`;
    } else if (this.apiKey) {
      url.searchParams.set('key', this.apiKey);
    }

    try {
      return await this.fetchImpl(url.toString(), { headers });
    } catch (error) {
      throw new GoogleDriveFetchError(error);
    }
  }
}
