import { getClickPageContext } from '@/lib/click/context';
import { getDeal, listAudit, listDeals, listMessages, listTasks } from '@/lib/click/store';
import { DealDetailReadOnly } from './DealDetailReadOnly';
import '../../click.css';

export const dynamic = 'force-dynamic';

export default async function ClickDealPage({ params }: { params: Promise<{ id: string }> }) {
  const context = await getClickPageContext();
  const { id } = await params;
  const [dealResult, deals] = await Promise.all([getDeal(context, id), listDeals(context)]);
  const deal = dealResult ?? deals[0];

  if (!deal) {
    return (
      <main className="click-shell fbr-shared-theme">
        <p>Deal not found</p>
      </main>
    );
  }

  const [history, messages, tasks] = await Promise.all([
    listAudit(context, deal.id),
    listMessages(context, deal.id),
    listTasks(context, deal.id),
  ]);

  return (
    <main className="click-shell fbr-shared-theme">
      <DealDetailReadOnly
        deal={deal}
        history={history}
        messages={messages ?? []}
        tasks={tasks ?? []}
      />
    </main>
  );
}
