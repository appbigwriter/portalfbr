import { invalidateBrandKitCache, parseAndValidateBrandKitWebhook } from '@/lib/social/store-db';
import { jsonError } from '../../_shared';

export async function POST(request: Request) {
  try {
    const body = await request.text();
    const signature = request.headers.get('x-webhook-signature');
    const payload = parseAndValidateBrandKitWebhook(body, signature);
    return Response.json(await invalidateBrandKitCache(payload));
  } catch (error) {
    return jsonError(error);
  }
}
