import { Readable } from 'stream';
import sharp from 'sharp';
import { StorageFile, StorageProvider } from '@photopi/contracts';
import { extractGoogleDriveFolderId } from '@photopi/shared';

export class MockStorageProvider implements StorageProvider {
  async validateSource(input: {
    folderUrl: string;
  }): Promise<{ folderId: string }> {
    const folderId = extractGoogleDriveFolderId(input.folderUrl);
    if (!folderId) {
      throw new Error('Invalid folder URL');
    }
    return { folderId };
  }

  async listFiles(): Promise<{ items: StorageFile[]; nextCursor?: string }> {
    return { items: [] };
  }

  async getFileMetadata(fileId: string): Promise<StorageFile> {
    return {
      fileId,
      filename: `${fileId}.jpg`,
      mimeType: 'image/jpeg',
      fileSize: 0,
      width: 1600,
      height: 1067,
    };
  }

  async getFileStream(fileId: string): Promise<Readable> {
    const hash = Array.from(fileId).reduce(
      (acc, ch) => (acc * 31 + ch.charCodeAt(0)) & 0xffffff,
      0x336699,
    );
    const r = (hash >> 16) & 0xff;
    const g = (hash >> 8) & 0xff;
    const b = hash & 0xff;

    const buffer = await sharp({
      create: {
        width: 1600,
        height: 1067,
        channels: 3,
        background: { r, g, b },
      },
    })
      .jpeg({ quality: 85 })
      .toBuffer();

    return Readable.from(buffer);
  }
}

export class GoogleDriveStorageProvider implements StorageProvider {
  constructor(
    private readonly apiKey?: string,
    private readonly getAccessToken?: () => Promise<string | null | undefined>,
  ) {}

  async validateSource(input: {
    folderUrl: string;
  }): Promise<{ folderId: string }> {
    const folderId = extractGoogleDriveFolderId(input.folderUrl);
    if (!folderId) {
      throw new Error('Invalid Google Drive folder URL');
    }
    return { folderId };
  }

  async listFiles(): Promise<{ items: StorageFile[]; nextCursor?: string }> {
    return { items: [] };
  }

  private async buildAuth(url: URL): Promise<Record<string, string>> {
    const accessToken = await this.getAccessToken?.();
    if (accessToken) {
      return { Authorization: `Bearer ${accessToken}` };
    }
    if (this.apiKey) {
      url.searchParams.set('key', this.apiKey);
    }
    return {};
  }

  async getFileMetadata(fileId: string): Promise<StorageFile> {
    const url = new URL(`https://www.googleapis.com/drive/v3/files/${fileId}`);
    url.searchParams.set('fields', 'id,name,mimeType,size');
    url.searchParams.set('supportsAllDrives', 'true');
    const headers = await this.buildAuth(url);

    const res = await fetch(url, { headers });
    if (!res.ok) {
      throw new Error(`Google Drive metadata error: ${res.status}`);
    }

    const data = (await res.json()) as {
      id: string;
      name: string;
      mimeType: string;
      size?: string;
    };

    return {
      fileId: data.id,
      filename: data.name,
      mimeType: data.mimeType,
      fileSize: Number(data.size ?? 0),
    };
  }

  async getFileStream(fileId: string): Promise<Readable> {
    const url = new URL(`https://www.googleapis.com/drive/v3/files/${fileId}`);
    url.searchParams.set('alt', 'media');
    url.searchParams.set('supportsAllDrives', 'true');
    const headers = await this.buildAuth(url);

    const res = await fetch(url, { headers });
    if (!res.ok || !res.body) {
      throw new Error(`Google Drive download error: ${res.status}`);
    }

    return Readable.fromWeb(res.body as Parameters<typeof Readable.fromWeb>[0]);
  }

  /**
   * Fetch Drive's short-lived generated thumbnail through the API server.
   * The URL must not be exposed to browsers; private Drive files require the
   * same OAuth credential when fetching the thumbnail content.
   */
  async getThumbnailStream(
    fileId: string,
    cachedThumbnailLink?: string,
  ): Promise<Readable | null> {
    const metadataUrl = new URL(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`,
    );
    metadataUrl.searchParams.set('fields', 'thumbnailLink');
    metadataUrl.searchParams.set('supportsAllDrives', 'true');
    const headers = await this.buildAuth(metadataUrl);

    const fetchThumbnail = async (link: string): Promise<Response> =>
      fetch(link, { headers });

    let thumbnailLink = this.isGoogleThumbnailLink(cachedThumbnailLink)
      ? cachedThumbnailLink
      : undefined;
    let thumbnailResponse = thumbnailLink
      ? await fetchThumbnail(thumbnailLink)
      : undefined;

    // Drive thumbnail links are short-lived. Refresh once if the imported link
    // has expired, then fetch the refreshed link through this server-side proxy.
    if (!thumbnailResponse?.ok) {
      const metadataResponse = await fetch(metadataUrl, { headers });
      if (!metadataResponse.ok) {
        throw new Error(
          `Google Drive thumbnail metadata error: ${metadataResponse.status}`,
        );
      }
      const metadata = (await metadataResponse.json()) as {
        thumbnailLink?: string;
      };
      if (!metadata.thumbnailLink) return null;
      thumbnailLink = this.isGoogleThumbnailLink(metadata.thumbnailLink)
        ? metadata.thumbnailLink
        : undefined;
      if (!thumbnailLink) return null;
      thumbnailResponse = await fetchThumbnail(thumbnailLink);
    }

    if (!thumbnailResponse?.ok || !thumbnailResponse.body) {
      throw new Error(
        `Google Drive thumbnail fetch error: ${thumbnailResponse?.status ?? 'unknown'}`,
      );
    }
    return Readable.fromWeb(
      thumbnailResponse.body as Parameters<typeof Readable.fromWeb>[0],
    );
  }

  private isGoogleThumbnailLink(value?: string): value is string {
    if (!value) return false;
    try {
      const url = new URL(value);
      return (
        url.protocol === 'https:' &&
        (url.hostname === 'drive.google.com' ||
          url.hostname === 'googleusercontent.com' ||
          url.hostname.endsWith('.googleusercontent.com'))
      );
    } catch {
      return false;
    }
  }
}
