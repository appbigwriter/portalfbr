import { getSession } from '@fbr/auth';
import { contextFromHeaders, type MktRequestContext } from './store-db';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isValidUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_RE.test(value);
}

const DEV_USER_ID = '33333333-3333-4333-8333-333333333333';
const DEV_COMPANY_ID = '11111111-1111-4111-8111-111111111111';

export async function getMktPageContext(
  moduleSource = 'mkt',
): Promise<MktRequestContext> {
  const session = await getSession().catch(() => null);

  if (session) {
    return {
      moduleSource,
      userId: isValidUuid(session.userId) ? session.userId : DEV_USER_ID,
      companyId: isValidUuid(session.empresaId) ? session.empresaId : DEV_COMPANY_ID,
    };
  }

  return {
    moduleSource,
    userId: DEV_USER_ID,
    companyId: DEV_COMPANY_ID,
  };
}

export async function getMktRequestContext(
  request: Request,
  moduleSource = 'mkt',
): Promise<MktRequestContext | Response> {
  const session = await getSession().catch(() => null);

  if (session) {
    return {
      moduleSource: request.headers.get('x-module-source') ?? moduleSource,
      userId: isValidUuid(session.userId) ? session.userId : DEV_USER_ID,
      companyId: isValidUuid(session.empresaId) ? session.empresaId : DEV_COMPANY_ID,
    };
  }

  return contextFromHeaders(request.headers);
}
