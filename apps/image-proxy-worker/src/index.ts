interface Env {
  /** API origin only, for example https://api.photopi.example. */
  API_ORIGIN: string;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const incoming = new URL(request.url);
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response('Method not allowed', {
        status: 405,
        headers: { Allow: 'GET, HEAD' },
      });
    }
    const isLegacyImagePath =
      /^\/api\/v1\/images\/[A-Za-z0-9_-]+\/(thumbnail|grid|preview|original)$/.test(
        incoming.pathname,
      );
    const compactId = incoming.searchParams.get('id');
    const compactWidth = incoming.searchParams.get('w');
    const isCompactImagePath =
      incoming.pathname === '/api/v1/images' &&
      Boolean(compactId && /^[A-Za-z0-9_-]+$/.test(compactId)) &&
      ['300', '600', '1600'].includes(compactWidth ?? '');
    if (!isLegacyImagePath && !isCompactImagePath) {
      return new Response('Not found', { status: 404 });
    }

    let origin: URL;
    try {
      origin = new URL(env.API_ORIGIN);
      if (origin.protocol !== 'https:' && origin.hostname !== 'localhost') {
        return new Response('API_ORIGIN must use HTTPS', { status: 500 });
      }
    } catch {
      return new Response('API_ORIGIN is not configured', { status: 500 });
    }

    // Only the path and query from the validated image route are forwarded.
    // This is a fixed-origin reverse proxy, never an open proxy.
    const upstream = new URL(incoming.pathname + incoming.search, origin);
    const headers = new Headers(request.headers);
    headers.delete('host');
    const upstreamRequest = new Request(upstream, {
      method: request.method,
      headers,
      redirect: 'manual',
    });
    const response = await fetch(upstreamRequest);

    // Preserve the API's cache policy and stream body/ETag through. The query
    // string (including token/unlockToken/auth) remains part of Cloudflare's URL
    // cache key, preventing one album credential from sharing another's image.
    const responseHeaders = new Headers(response.headers);
    responseHeaders.set('Access-Control-Allow-Origin', '*');
    responseHeaders.set('Cross-Origin-Resource-Policy', 'cross-origin');
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers: responseHeaders,
    });
  },
} satisfies ExportedHandler<Env>;
