const LOCAL_DEV_DESIGN_SOCIAL_WEBHOOK_SECRET = 'design-social-secret-dev-only';

type EnvLike = Record<string, string | undefined>;

export function isDesignSocialWebhookSecretConfigured(env: EnvLike = process.env): boolean {
  return Boolean(env.DESIGN_SOCIAL_WEBHOOK_SECRET?.trim());
}

export function resolveDesignSocialWebhookSecret(env: EnvLike = process.env): string {
  return env.DESIGN_SOCIAL_WEBHOOK_SECRET?.trim() || LOCAL_DEV_DESIGN_SOCIAL_WEBHOOK_SECRET;
}
