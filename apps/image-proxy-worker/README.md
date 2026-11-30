# PhotoPi image proxy

This Worker exposes the PhotoPi API image endpoint on a Cloudflare-backed image
hostname. It only accepts allowlisted image variants and forwards them to a
fixed `API_ORIGIN`, so callers cannot use it as an arbitrary proxy. Workers
Cache is enabled in `wrangler.toml`; public responses are served from Cloudflare
edge after the first miss without invoking the Worker or API again.

## Production route

The production route is prepared on the existing web hostname:

- `https://photovl.ghiendrama.xyz/api/v1/images*` → this Worker
- `API_ORIGIN=https://apiphotopi.ghiendrama.xyz`
- `NEXT_PUBLIC_IMAGE_PROXY_URL=https://photovl.ghiendrama.xyz`

Only image URLs are intercepted, leaving the web application's other routes
unchanged. The `ghiendrama.xyz` zone must be active in the Cloudflare account
used by Wrangler.

## Deploy

From this directory, run `npx wrangler deploy`. Then set
`NEXT_PUBLIC_IMAGE_PROXY_URL=https://photovl.ghiendrama.xyz` in the production
web environment and rebuild/restart the web app.

Unset `NEXT_PUBLIC_IMAGE_PROXY_URL` for direct API delivery, including local
development. The Worker forwards query strings and auth headers unchanged and
relies on the API's `Cache-Control` policy. Public, unpassworded album images
are cacheable for 30 days; private and password-protected images are marked
`private` by the API and bypass shared edge caching. The complete URL, including
album token and image version, remains in the Cloudflare cache key. After
deployment, check `CF-Cache-Status`: the first request should be `MISS`, and a
repeat request to the same URL should be `HIT`.
