import { getDesignArvaAgents, getDesignModuleSnapshot, previewBrandKitWebhook } from '@/lib/design/store-db';
import { contextOrResponse, jsonError } from '../_shared';

export async function GET(request: Request) {
  const context = contextOrResponse(request);
  if (context instanceof Response) return context;

  try {
    const snapshot = await getDesignModuleSnapshot(context);
    const webhookPreviews = Object.fromEntries(
      await Promise.all(
        snapshot.brand_kits.map(async (brandKit) => [brandKit.id ?? '', await previewBrandKitWebhook(context, brandKit.id ?? '')]),),
    );

    return Response.json({
      snapshot,
      available_agents: await getDesignArvaAgents(),
      webhook_previews: webhookPreviews,
    });
  } catch (error) {
    return jsonError(error);
  }
}
