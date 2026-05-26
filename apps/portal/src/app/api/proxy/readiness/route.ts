import { buildIntegrationReadinessReport } from '@/lib/integration-readiness';
import { withSecurityHeaders } from '@/lib/mkt/security';

export async function GET(request: Request) {
  const userId = request.headers.get('x-user-id');
  const companyId = request.headers.get('x-company-id') ?? request.headers.get('x-workspace-id');

  if (!userId || !companyId) {
    return withSecurityHeaders(
      Response.json({ code: 'UNAUTHORIZED_CONTEXT', message: 'X-User-Id and company/workspace headers are required.' }, { status: 401 }),
    );
  }

  const mode = new URL(request.url).searchParams.get('mode');
  const conformantMode = mode === 'conformant' ? true : mode === 'local' ? false : undefined;
  const reportOptions = conformantMode === undefined ? {} : { conformantMode };
  return withSecurityHeaders(Response.json(buildIntegrationReadinessReport(process.env, reportOptions)));
}
