import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { Readable } from 'stream';
import { MockStorageProvider } from './mock-storage.provider';

async function readStreamToBuffer(stream: Readable): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

describe('MockStorageProvider', () => {
  const provider = new MockStorageProvider();

  it('validates mock:// URLs and folder IDs', async () => {
    assert.deepEqual(
      await provider.validateSource({ folderUrl: 'mock://wedding-2026' }),
      {
        folderId: 'wedding-2026',
      },
    );
    assert.deepEqual(
      await provider.validateSource({ folderUrl: 'local_folder_01' }),
      {
        folderId: 'local_folder_01',
      },
    );
    await assert.rejects(() => provider.validateSource({ folderUrl: '' }));
  });

  it('paginates 12 deterministic photos plus 1 non-image file', async () => {
    const page1 = await provider.listFiles('demo-album');
    assert.equal(page1.items.length, 6);
    assert.equal(page1.nextCursor, '6');
    assert.equal(page1.items[0].filename, 'IMG_0001.jpg');

    const page2 = await provider.listFiles('demo-album', page1.nextCursor);
    assert.equal(page2.items.length, 6);
    assert.equal(page2.nextCursor, '12');
    assert.equal(page2.items[5].filename, 'IMG_0012.jpg');

    const page3 = await provider.listFiles('demo-album', page2.nextCursor);
    assert.equal(page3.items.length, 1);
    assert.equal(page3.nextCursor, undefined);
    assert.equal(page3.items[0].filename, 'notes.txt');
    assert.equal(page3.items[0].mimeType, 'text/plain');
  });

  it('generates valid, distinct JPEG streams per fileId using sharp', async () => {
    const buf1 = await readStreamToBuffer(
      await provider.getFileStream('mock-demo-img-0001'),
    );
    const buf2 = await readStreamToBuffer(
      await provider.getFileStream('mock-demo-img-0002'),
    );

    // JPEG SOI marker: 0xFF 0xD8 0xFF
    assert.equal(buf1[0], 0xff);
    assert.equal(buf1[1], 0xd8);
    assert.equal(buf1[2], 0xff);

    assert.equal(buf2[0], 0xff);
    assert.equal(buf2[1], 0xd8);
    assert.equal(buf2[2], 0xff);

    assert.notEqual(buf1.equals(buf2), true);
  });
});
