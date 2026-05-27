import { getLeadsPageContext } from '@/lib/leads/context';
import { listReportsDb } from '@/lib/leads/store-db';
import { LeadsReports } from '../_components/LeadsReports';
import '../leads.css';

export const dynamic = 'force-dynamic';

export default async function LeadsReportsPage() {
  const context = await getLeadsPageContext();
  const reports = await listReportsDb(context);

  return <LeadsReports reports={reports} />;
}
