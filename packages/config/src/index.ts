export interface AppConfig {
  databaseUrl: string;
  redisHost: string;
  redisPort: number;
  jwtSecret: string;
  jwtExpiresIn: string;
  apiPort: number;
  appUrl?: string;
  storageMode: 'mock' | 'google_drive';
  googleDriveApiKey?: string;
  googleOAuthClientId?: string;
  googleOAuthClientSecret?: string;
  googleOAuthRedirectUri?: string;
  integrationsEncryptionKey?: string;
  imageCacheDir: string;
  stripeSecretKey?: string;
  stripeWebhookSecret?: string;
  stripeSuccessUrl?: string;
  stripeCancelUrl?: string;
}

export function loadAppConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const apiPort = Number(env.API_PORT ?? 3001);
  const appUrl = env.APP_URL ?? 'http://localhost:3000';
  return {
    databaseUrl:
      env.DATABASE_URL ??
      'postgresql://photopi:photopi_dev_password@localhost:5432/photopi?schema=public',
    redisHost: env.REDIS_HOST ?? 'localhost',
    redisPort: Number(env.REDIS_PORT ?? 6379),
    jwtSecret: env.JWT_SECRET ?? 'dev-secret-change-in-production',
    jwtExpiresIn: env.JWT_EXPIRES_IN ?? '7d',
    apiPort,
    appUrl,
    storageMode: env.STORAGE_MODE === 'google_drive' ? 'google_drive' : 'mock',
    googleDriveApiKey: env.GOOGLE_DRIVE_API_KEY || undefined,
    googleOAuthClientId: env.GOOGLE_OAUTH_CLIENT_ID || undefined,
    googleOAuthClientSecret: env.GOOGLE_OAUTH_CLIENT_SECRET || undefined,
    googleOAuthRedirectUri:
      env.GOOGLE_OAUTH_REDIRECT_URI ||
      `http://localhost:${apiPort}/api/v1/integrations/google-drive/callback`,
    integrationsEncryptionKey: env.INTEGRATIONS_ENCRYPTION_KEY || undefined,
    imageCacheDir: env.IMAGE_CACHE_DIR ?? './.cache/images',
    stripeSecretKey: env.STRIPE_SECRET_KEY || undefined,
    stripeWebhookSecret: env.STRIPE_WEBHOOK_SECRET || undefined,
    stripeSuccessUrl:
      env.STRIPE_SUCCESS_URL || `${appUrl}/dashboard/billing?checkout=success`,
    stripeCancelUrl:
      env.STRIPE_CANCEL_URL || `${appUrl}/dashboard/billing?checkout=canceled`,
  };
}
