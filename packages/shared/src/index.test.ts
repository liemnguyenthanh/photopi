import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  decryptCredentials,
  encryptCredentials,
  extractGoogleDriveFolderId,
  hashPublicToken,
  isOAuthTokenExpiring,
  isSupportedImageMimeType,
  slugify,
} from './index';

describe('shared helpers', () => {
  it('extracts folder ID from standard Google Drive URLs and mock URLs', () => {
    assert.equal(
      extractGoogleDriveFolderId(
        'https://drive.google.com/drive/folders/1AbCDefGhIJkLmNoPqRsTuVwXyZ',
      ),
      '1AbCDefGhIJkLmNoPqRsTuVwXyZ',
    );
    assert.equal(
      extractGoogleDriveFolderId(
        'https://drive.google.com/drive/u/0/folders/1AbCDefGhIJk?usp=sharing',
      ),
      '1AbCDefGhIJk',
    );
    assert.equal(
      extractGoogleDriveFolderId(
        'https://drive.google.com/open?id=1AbCDefGhIJkLmNo',
      ),
      '1AbCDefGhIJkLmNo',
    );
    assert.equal(
      extractGoogleDriveFolderId('mock://wedding-demo'),
      'wedding-demo',
    );
    assert.equal(
      extractGoogleDriveFolderId('https://example.com/not-drive'),
      null,
    );
  });

  it('hashes public tokens deterministically with SHA-256', () => {
    const hash1 = hashPublicToken('secret-token');
    const hash2 = hashPublicToken('secret-token');
    assert.equal(hash1, hash2);
    assert.equal(hash1.length, 64);
  });

  it('validates supported image mime types', () => {
    assert.equal(isSupportedImageMimeType('image/jpeg'), true);
    assert.equal(isSupportedImageMimeType('image/png'), true);
    assert.equal(isSupportedImageMimeType('image/webp'), true);
    assert.equal(isSupportedImageMimeType('image/svg+xml'), false);
    assert.equal(isSupportedImageMimeType('application/pdf'), false);
  });

  it('slugifies album and workspace names', () => {
    assert.equal(slugify('Wedding Album 2026!'), 'wedding-album-2026');
  });

  it('encrypts and decrypts credentials with AES-256-GCM and rejects tampering', () => {
    const payload = {
      accessToken: 'ya29.abc',
      refreshToken: '1//xyz',
      expiresAt: 1234567890,
    };
    const encrypted = encryptCredentials(payload, 'my-secret-key');
    assert.ok(encrypted.startsWith('v1:'));
    assert.deepEqual(decryptCredentials(encrypted, 'my-secret-key'), payload);

    assert.throws(() => decryptCredentials(encrypted, 'wrong-secret'));
    const tampered = encrypted.slice(0, -2) + 'aa';
    assert.throws(() => decryptCredentials(tampered, 'my-secret-key'));
  });

  it('checks OAuth token expiry with buffer', () => {
    assert.equal(isOAuthTokenExpiring(Date.now() + 120_000, 60_000), false);
    assert.equal(isOAuthTokenExpiring(Date.now() + 30_000, 60_000), true);
  });
});
