import { getClickPageContext } from '@/lib/click/context';
import { getKpis, listAgents, listAudit, listDealDocuments, listDeals, listMessages, listTasks } from '@/lib/click/store';
import { ClickWorkspace } from './_components/ClickWorkspace';
import './click.css';

export const dynamic = 'force-dynamic';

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
  const documentResults = await Promise.all(deals.map((deal) => listDealDocuments(context, deal.id)));
  const messages = messageResults.flatMap((result) => result ?? []);
  const tasks = taskResults.flatMap((result) => result ?? []);
  const documentsByDeal = Object.fromEntries(
    deals.map((deal, index) => [deal.id, documentResults[index] ?? []]),
  );

  return (
    <ClickWorkspace
      companyId={context.workspaceId}
      initialAgents={agents}
      initialDeals={deals}
      initialDocumentsByDeal={documentsByDeal}
      initialHistory={history}
      initialKpis={kpis}
      initialMessages={messages}
      initialTasks={tasks}
      isAdmin={context.role === 'admin'}
    />
  );
}
