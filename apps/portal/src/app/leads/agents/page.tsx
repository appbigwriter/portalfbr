import { getLeadsPageContext } from '@/lib/leads/context';
import { listAgentsDb, listAgentLogsDb } from '@/lib/leads/store-db';
import { LeadsAgents } from '../_components/LeadsAgents';
import '../leads.css';

export const dynamic = 'force-dynamic';

export default async function LeadsAgentsPage() {
  const context = await getLeadsPageContext();
  const agents = await listAgentsDb(context);
  const agentLogs = await listAgentLogsDb(context, 50);

  return <LeadsAgents agents={agents} agentLogs={agentLogs} companyId={context.companyId} />;
}
