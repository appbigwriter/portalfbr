import {
  ingestDesignCreativeApproved,
  validateSalesDesignWebhookSignature,
} from '@/lib/sales/store';
import { jsonError, jsonSuccess } from '../../../_shared';

export async function POST(request: Request) {
  try {
    const secret = process.env.DESIGN_SALES_WEBHOOK_SECRET || process.env.FBR_SALES_WEBHOOK_SECRET;
    if (!secret) {
      return Response.json(
        { success: false, error: { code: 'WEBHOOK_SECRET_NOT_CONFIGURED', message: 'Sales FBR-Design webhook secret is not configured.' } },
        { status: 503 },
      );
    }

    if (request.headers.get('x-module-source') !== 'fbr-design') {
      return Response.json(
        { success: false, error: { code: 'INVALID_MODULE_SOURCE', message: 'X-Module-Source must be fbr-design.' } },
        { status: 422 },
      );
    }

    const body = await request.text();
    validateSalesDesignWebhookSignature(body, request.headers.get('x-webhook-signature'), secret);

    const result = await ingestDesignCreativeApproved(JSON.parse(body));
    return jsonSuccess(result.approval, { status: result.created ? 201 : 200 });
  } catch (error) {
    return jsonError(error);
  }
}
