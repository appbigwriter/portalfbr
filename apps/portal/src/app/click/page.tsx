import { getClickPageContext } from '@/lib/click/context';
import { getKpis, listAgents, listAudit, listDeals, listMessages, listTasks } from '@/lib/click/store';
import { ClickWorkspace } from './_components/ClickWorkspace';
import './click.css';

export default async function ClickPage() {
  const context = await getClickPageContext();
  const [deals, agents, history, kpis] = await Promise.all([
    listDeals(context),
    listAgents(context),
    listAudit(context),
    getKpis(context),
  ]);

  const messageResults = await Promise.all(deals.map((deal) => listMessages(context, deal.id)));
  const taskResults = await Promise.all(deals.map((deal) => listTasks(context, deal.id)));
  const messages = messageResults.flat().filter(Boolean);
  const tasks = taskResults.flat().filter(Boolean);

  return (
    <ClickWorkspace
      companyId={context.workspaceId}
      initialAgents={agents}
      initialDeals={deals}
      initialHistory={history}
      initialKpis={kpis}
      initialMessages={messages}
      initialTasks={tasks}
      isAdmin={context.role === 'admin'}
    />
  );
}
