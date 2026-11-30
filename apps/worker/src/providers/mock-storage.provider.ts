import { createHash } from 'crypto';
import { Readable } from 'stream';
import sharp from 'sharp';
import type { StorageFile, StorageProvider } from '@photopi/contracts';
import { extractGoogleDriveFolderId } from '@photopi/shared';

const PAGE_SIZE = 6;
const PHOTO_COUNT = 12;

const SAMPLE_DIMENSIONS: Array<{ width: number; height: number }> = [
  { width: 4000, height: 3000 },
  { width: 3000, height: 4000 },
  { width: 3840, height: 2560 },
  { width: 4200, height: 2800 },
  { width: 3200, height: 4000 },
  { width: 4096, height: 2730 },
];

const GRADIENT_PALETTES: Array<[string, string, string]> = [
  ['#FF9A9E', '#FAD0C4', '#FBC2EB'],
  ['#A18CD1', '#FBC2EB', '#8FD3F4'],
  ['#84FAB0', '#8FD3F4', '#A6C0FE'],
  ['#FCCB90', '#D57EEB', '#F093FB'],
  ['#E0C3FC', '#8EC5FC', '#A1C4FD'],
  ['#F6D365', '#FDA085', '#FF9A9E'],
  ['#30CFD0', '#330867', '#667EEA'],
  ['#5EE7DF', '#B490CA', '#764BA2'],
  ['#D299C2', '#FEF9D7', '#FBC2EB'],
  ['#48C6EF', '#6F86D6', '#89F7FE'],
  ['#FEADA6', '#F5EFEF', '#FFECD2'],
  ['#43E97B', '#38F9D7', '#00F2FE'],
];

function buildDeterministicFiles(sourceId: string): StorageFile[] {
  const files: StorageFile[] = [];

  for (let i = 1; i <= PHOTO_COUNT; i++) {
    const padded = String(i).padStart(4, '0');
    const dims = SAMPLE_DIMENSIONS[(i - 1) % SAMPLE_DIMENSIONS.length];
    const fileId = `mock-${sourceId}-img-${padded}`;
    const checksum = createHash('md5').update(fileId).digest('hex');

    files.push({
      fileId,
      filename: `IMG_${padded}.jpg`,
      mimeType: 'image/jpeg',
      fileSize: 2_200_000 + i * 185_000,
      width: dims.width,
      height: dims.height,
      checksum,
      metadata: {
        source: 'mock',
        folderId: sourceId,
        index: i,
      },
    });
  }

  // Non-image file included to verify mime-type filtering during import
  files.push({
    fileId: `mock-${sourceId}-notes`,
    filename: 'notes.txt',
    mimeType: 'text/plain',
    fileSize: 1_024,
    checksum: createHash('md5').update(`mock-${sourceId}-notes`).digest('hex'),
    metadata: {
      source: 'mock',
      folderId: sourceId,
    },
  });

  return files;
}

/**
 * Deterministic local storage provider for development and automated testing.
 * Generates sample photo metadata and on-the-fly JPEG streams using sharp.
 */
export class MockStorageProvider implements StorageProvider {
  async validateSource(input: {
    folderUrl: string;
  }): Promise<{ folderId: string }> {
    const trimmed = input.folderUrl.trim();
    if (!trimmed) {
      throw new Error('Folder URL or ID is required');
    }

    if (trimmed.startsWith('mock://')) {
      const folderId = extractGoogleDriveFolderId(trimmed);
      if (!folderId) {
        throw new Error(`Invalid mock folder URL: ${input.folderUrl}`);
      }
      return { folderId };
    }

    const extracted = extractGoogleDriveFolderId(trimmed);
    if (extracted) {
      return { folderId: extracted };
    }

    if (/^[a-zA-Z0-9_-]{3,}$/.test(trimmed)) {
      return { folderId: trimmed };
    }

    throw new Error(`Invalid folder URL or ID: ${input.folderUrl}`);
  }

  async listFiles(
    sourceId: string,
    cursor?: string,
  ): Promise<{ items: StorageFile[]; nextCursor?: string }> {
    const allFiles = buildDeterministicFiles(sourceId);
    const offset = cursor ? Number.parseInt(cursor, 10) : 0;

    if (Number.isNaN(offset) || offset < 0) {
      throw new Error(`Invalid pagination cursor: ${cursor}`);
    }

    const items = allFiles.slice(offset, offset + PAGE_SIZE);
    const nextOffset = offset + PAGE_SIZE;
    const nextCursor =
      nextOffset < allFiles.length ? String(nextOffset) : undefined;

    return { items, nextCursor };
  }

  async getFileMetadata(fileId: string): Promise<StorageFile> {
    const match = fileId.match(/^mock-(.+)-img-(\d{4})$/);
    if (match) {
      const [, sourceId] = match;
      const file = buildDeterministicFiles(sourceId).find(
        (item) => item.fileId === fileId,
      );
      if (file) {
        return file;
      }
    }

    const notesMatch = fileId.match(/^mock-(.+)-notes$/);
    if (notesMatch) {
      const [, sourceId] = notesMatch;
      const file = buildDeterministicFiles(sourceId).find(
        (item) => item.fileId === fileId,
      );
      if (file) {
        return file;
      }
    }

    throw new Error(`Mock file not found: ${fileId}`);
  }

  async getFileStream(fileId: string): Promise<Readable> {
    const hash = createHash('sha256').update(fileId).digest();
    const paletteIndex = hash[0] % GRADIENT_PALETTES.length;
    const [c1, c2, c3] = GRADIENT_PALETTES[paletteIndex];
    const angle = (hash[1] % 4) * 45;
    const label = fileId.slice(-12).replace(/[<>&"']/g, '');

    const svg = `
      <svg width="1200" height="800" viewBox="0 0 1200 800" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="bg" gradientTransform="rotate(${angle} 0.5 0.5)">
            <stop offset="0%" stop-color="${c1}" />
            <stop offset="50%" stop-color="${c2}" />
            <stop offset="100%" stop-color="${c3}" />
          </linearGradient>
        </defs>
        <rect width="1200" height="800" fill="url(#bg)" />
        <circle cx="920" cy="220" r="140" fill="rgba(255,255,255,0.18)" />
        <circle cx="280" cy="580" r="200" fill="rgba(255,255,255,0.12)" />
        <text x="600" y="420" font-family="sans-serif" font-size="36" font-weight="600"
              fill="rgba(255,255,255,0.85)" text-anchor="middle">${label}</text>
      </svg>
    `;

    const jpegBuffer = await sharp(Buffer.from(svg))
      .jpeg({ quality: 88 })
      .toBuffer();
    return Readable.from(jpegBuffer);
  }
}
