import { getLeadsPageContext } from '@/lib/leads/context';
import { getDashboardKpisDb, listSystemPipelineStagesDb } from '@/lib/leads/store-db';
import { LeadsShell } from './_components/LeadsShell';
import './leads.css';

export const dynamic = 'force-dynamic';

export default async function LeadsPage() {
  const context = await getLeadsPageContext();
  const kpis = await getDashboardKpisDb(context);
  const stages = listSystemPipelineStagesDb();

  return <LeadsShell kpis={kpis} stages={stages} />;
}
