import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

const API_BASE = process.env.E2E_API_URL ?? 'http://localhost:3001/api/v1';
const API_ORIGIN = new URL(API_BASE).origin;
const WEB_BASE = process.env.E2E_WEB_URL ?? 'http://localhost:3000';

async function apiRequest(
  path,
  { method = 'GET', token, headers = {}, body } = {},
) {
  const reqHeaders = { ...headers };
  if (token) {
    reqHeaders['Authorization'] = `Bearer ${token}`;
  }
  if (body !== undefined && !reqHeaders['Content-Type']) {
    reqHeaders['Content-Type'] = 'application/json';
  }

  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers: reqHeaders,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json')
    ? await res.json().catch(() => null)
    : await res.text().catch(() => null);

  return { status: res.status, headers: res.headers, data };
}

async function pollAlbumReady(albumId, token, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const res = await apiRequest(`/albums/${albumId}`, { token });
    assert.equal(
      res.status,
      200,
      `Expected 200 polling album, got ${res.status}`,
    );
    if (res.data.status === 'READY') {
      return res.data;
    }
    if (res.data.status === 'FAILED') {
      assert.fail(
        `Album import failed unexpectedly: ${JSON.stringify(res.data)}`,
      );
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  assert.fail(`Timed out waiting for album ${albumId} to become READY`);
}

describe('PhotoPi Release 1 E2E Workflow (AC-001 to AC-013)', () => {
  const uniqueSuffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const userAEmail = `e2e-owner-${uniqueSuffix}@photopi.test`;
  const userBEmail = `e2e-intruder-${uniqueSuffix}@photopi.test`;
  const password = 'Password123!';

  let userAToken = '';
  let userBToken = '';
  let workspaceAId = '';
  let readyAlbumId = '';
  let privateAlbumId = '';
  let privatePhotoId = '';
  let publicToken = '';

  it('registers primary user (User A) and secondary user (User B)', async () => {
    const regA = await apiRequest('/auth/register', {
      method: 'POST',
      body: {
        email: userAEmail,
        password,
        name: 'E2E Photographer',
        workspaceName: `Studio ${uniqueSuffix}`,
      },
    });
    assert.equal(
      regA.status,
      201,
      `Register A failed: ${JSON.stringify(regA.data)}`,
    );
    assert.ok(regA.data.accessToken, 'Expected accessToken for User A');
    assert.ok(regA.data.workspace?.id, 'Expected default workspace for User A');
    userAToken = regA.data.accessToken;
    workspaceAId = regA.data.workspace.id;

    const regB = await apiRequest('/auth/register', {
      method: 'POST',
      body: {
        email: userBEmail,
        password,
        name: 'E2E Other User',
      },
    });
    assert.equal(
      regB.status,
      201,
      `Register B failed: ${JSON.stringify(regB.data)}`,
    );
    userBToken = regB.data.accessToken;
  });

  it('AC-001 & AC-002: rejects album creation with missing name or invalid URL', async () => {
    const missingName = await apiRequest('/albums', {
      method: 'POST',
      token: userAToken,
      body: {
        name: '   ',
        workspaceId: workspaceAId,
        source: { provider: 'google_drive', folderUrl: 'mock://wedding-demo' },
      },
    });
    assert.equal(missingName.status, 400);

    const invalidUrl = await apiRequest('/albums', {
      method: 'POST',
      token: userAToken,
      body: {
        name: 'Invalid URL Album',
        workspaceId: workspaceAId,
        source: {
          provider: 'google_drive',
          folderUrl: 'https://example.com/not-a-drive-folder',
        },
      },
    });
    assert.equal(invalidUrl.status, 400);
  });

  it('AC-003, AC-004, AC-006, AC-008: creates album with mock://wedding-demo, enforces idempotency, and waits for READY', async () => {
    const idempotencyKey = randomUUID();

    const firstCreate = await apiRequest('/albums', {
      method: 'POST',
      token: userAToken,
      headers: { 'Idempotency-Key': idempotencyKey },
      body: {
        name: 'Wedding Demo E2E',
        workspaceId: workspaceAId,
        source: { provider: 'google_drive', folderUrl: 'mock://wedding-demo' },
      },
    });

    assert.equal(
      firstCreate.status,
      201,
      `Create album failed: ${JSON.stringify(firstCreate.data)}`,
    );
    assert.equal(firstCreate.data.status, 'IMPORTING');
    readyAlbumId = firstCreate.data.id;

    // AC-008: Repeat request with same Idempotency-Key must return the exact same album
    const duplicateCreate = await apiRequest('/albums', {
      method: 'POST',
      token: userAToken,
      headers: { 'Idempotency-Key': idempotencyKey },
      body: {
        name: 'Wedding Demo E2E',
        workspaceId: workspaceAId,
        source: { provider: 'google_drive', folderUrl: 'mock://wedding-demo' },
      },
    });
    assert.equal(duplicateCreate.status, 201);
    assert.equal(duplicateCreate.data.id, readyAlbumId);

    // Verify only 1 album exists in workspace
    const listRes = await apiRequest(`/albums?workspaceId=${workspaceAId}`, {
      token: userAToken,
    });
    assert.equal(listRes.status, 200);
    assert.equal(listRes.data.length, 1);

    // AC-004 & AC-006: Wait for worker to finish importing 12 photos (filtering out notes.txt)
    const readyAlbum = await pollAlbumReady(readyAlbumId, userAToken);
    assert.equal(readyAlbum.status, 'READY');
    assert.equal(readyAlbum.totalPhotos, 12);
  });

  it('AC-005 & AC-007: retry import does not create duplicate photos', async () => {
    const retryRes = await apiRequest(`/albums/${readyAlbumId}/import/retry`, {
      method: 'POST',
      token: userAToken,
    });
    assert.equal(retryRes.status, 201);
    assert.equal(retryRes.data.status, 'IMPORTING');

    const readyAgain = await pollAlbumReady(readyAlbumId, userAToken);
    assert.equal(readyAgain.status, 'READY');
    assert.equal(readyAgain.totalPhotos, 12);

    const photosRes = await apiRequest(
      `/albums/${readyAlbumId}/photos?limit=50`,
      {
        token: userAToken,
      },
    );
    assert.equal(photosRes.status, 200);
    assert.equal(photosRes.data.items.length, 12);
    const filenames = new Set(photosRes.data.items.map((p) => p.filename));
    assert.equal(filenames.size, 12);
    assert.equal(filenames.has('notes.txt'), false);
  });

  it('AC-009, AC-010, AC-011, AC-012: shares album, opens /gallery/[token] without login, paginates, and serves proxied images with ETag', async () => {
    const shareRes = await apiRequest(`/albums/${readyAlbumId}/share`, {
      method: 'POST',
      token: userAToken,
    });
    assert.equal(shareRes.status, 201);
    assert.ok(shareRes.data.publicToken);
    assert.ok(
      shareRes.data.publicUrl.endsWith(`/gallery/${shareRes.data.publicToken}`),
    );
    publicToken = shareRes.data.publicToken;

    // AC-012: Public API access without Authorization header
    const publicAlbumRes = await apiRequest(`/public/albums/${publicToken}`);
    assert.equal(publicAlbumRes.status, 200);
    assert.equal(publicAlbumRes.data.id, readyAlbumId);
    assert.equal(publicAlbumRes.data.totalPhotos, 12);

    // AC-012: Public Web page /gallery/[token] renders 200 OK without login redirect
    const webRes = await fetch(`${WEB_BASE}/gallery/${publicToken}`, {
      redirect: 'manual',
    });
    assert.equal(
      webRes.status,
      200,
      `Expected 200 from ${WEB_BASE}/gallery/${publicToken}, got ${webRes.status}`,
    );
    const webHtml = await webRes.text();
    assert.ok(webHtml.includes('<!DOCTYPE html>') || webHtml.includes('<html'));

    // AC-009 & AC-010: Paginated public photos (limit=5)
    const page1 = await apiRequest(
      `/public/albums/${publicToken}/photos?limit=5`,
    );
    assert.equal(page1.status, 200);
    assert.equal(page1.data.items.length, 5);
    assert.ok(page1.data.nextCursor, 'Expected nextCursor on page 1');

    const page2 = await apiRequest(
      `/public/albums/${publicToken}/photos?limit=5&cursor=${encodeURIComponent(page1.data.nextCursor)}`,
    );
    assert.equal(page2.status, 200);
    assert.equal(page2.data.items.length, 5);
    assert.ok(page2.data.nextCursor, 'Expected nextCursor on page 2');

    const page3 = await apiRequest(
      `/public/albums/${publicToken}/photos?limit=5&cursor=${encodeURIComponent(page2.data.nextCursor)}`,
    );
    assert.equal(page3.status, 200);
    assert.equal(page3.data.items.length, 2);
    assert.equal(page3.data.nextCursor, null);

    // AC-011: Image URLs go through /api/v1/images/:photoId/:variant and support ETag caching
    const firstPhoto = page1.data.items[0];
    assert.ok(firstPhoto.urls.thumbnail.includes('/api/v1/images/'));
    assert.ok(firstPhoto.urls.grid.includes('/api/v1/images/'));
    assert.ok(firstPhoto.urls.preview.includes('/api/v1/images/'));

    const thumbUrl = firstPhoto.urls.thumbnail.startsWith('http')
      ? firstPhoto.urls.thumbnail
      : `${API_ORIGIN}${firstPhoto.urls.thumbnail}`;

    const imgRes = await fetch(thumbUrl);
    assert.equal(
      imgRes.status,
      200,
      `Expected 200 fetching ${thumbUrl}, got ${imgRes.status}`,
    );
    assert.match(imgRes.headers.get('content-type') || '', /^image\//);
    const etag = imgRes.headers.get('etag');
    assert.ok(etag, 'Expected ETag header from image proxy');
    assert.ok(
      imgRes.headers.get('cache-control'),
      'Expected Cache-Control header from image proxy',
    );
    const imgBytes = await imgRes.arrayBuffer();
    assert.ok(imgBytes.byteLength > 0, 'Expected non-empty image bytes');

    // Conditional request with If-None-Match -> 304 Not Modified
    const cachedRes = await fetch(thumbUrl, {
      headers: { 'If-None-Match': etag },
    });
    assert.equal(cachedRes.status, 304);
  });

  it('AC-013: rejects unauthorized and cross-tenant access to private albums and photos', async () => {
    // Create a second album that is NOT shared (private)
    const createPrivate = await apiRequest('/albums', {
      method: 'POST',
      token: userAToken,
      headers: { 'Idempotency-Key': randomUUID() },
      body: {
        name: 'Private Shoot E2E',
        workspaceId: workspaceAId,
        source: { provider: 'google_drive', folderUrl: 'mock://wedding-demo' },
      },
    });
    assert.equal(createPrivate.status, 201);
    privateAlbumId = createPrivate.data.id;
    await pollAlbumReady(privateAlbumId, userAToken);

    const ownerPhotos = await apiRequest(
      `/albums/${privateAlbumId}/photos?limit=1`,
      {
        token: userAToken,
      },
    );
    assert.equal(ownerPhotos.status, 200);
    privatePhotoId = ownerPhotos.data.items[0].id;

    // 1. Unauthenticated access to private album endpoints -> 401
    const unauthAlbum = await apiRequest(`/albums/${privateAlbumId}`);
    assert.equal(unauthAlbum.status, 401);

    // 2. Unauthenticated access to private photo -> 401
    const unauthImage = await fetch(
      `${API_BASE}/images/${privatePhotoId}/thumbnail`,
    );
    assert.equal(unauthImage.status, 401);

    // 3. Invalid/non-existent public token -> 404
    const invalidPublic = await apiRequest(
      '/public/albums/non-existent-token-12345',
    );
    assert.equal(invalidPublic.status, 404);

    // 4. Cross-tenant (User B) trying to access User A's private album -> 403
    const intruderAlbum = await apiRequest(`/albums/${privateAlbumId}`, {
      token: userBToken,
    });
    assert.equal(intruderAlbum.status, 403);

    // 5. Cross-tenant (User B) trying to share User A's private album -> 403
    const intruderShare = await apiRequest(`/albums/${privateAlbumId}/share`, {
      method: 'POST',
      token: userBToken,
    });
    assert.equal(intruderShare.status, 403);

    // 6. Cross-tenant (User B) trying to fetch User A's private photo -> 403
    const intruderImage = await fetch(
      `${API_BASE}/images/${privatePhotoId}/thumbnail`,
      {
        headers: { Authorization: `Bearer ${userBToken}` },
      },
    );
    assert.equal(intruderImage.status, 403);

    // 7. Using User A's public token from Album 1 to access Album 2's private photo -> 403/404
    const mismatchedTokenImage = await fetch(
      `${API_BASE}/images/${privatePhotoId}/thumbnail?token=${encodeURIComponent(publicToken)}`,
    );
    assert.ok(
      mismatchedTokenImage.status === 401 ||
        mismatchedTokenImage.status === 403 ||
        mismatchedTokenImage.status === 404,
      `Expected rejection for mismatched album token, got ${mismatchedTokenImage.status}`,
    );
  });
});
