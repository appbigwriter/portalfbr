import { getClickPageContext } from '@/lib/click/context';
import { listAudit } from '@/lib/click/store';
import { AuditShell } from './AuditShell';
import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Audit Log | FBR-Click' };
export const dynamic = 'force-dynamic';

export default async function AuditPage() {
  const context = await getClickPageContext();
  return <AuditShell history={await listAudit(context)} />;
}
