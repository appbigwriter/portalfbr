'use client';

import { useState } from 'react';
import type { ClickDeal, ClickStage } from '@/lib/click/types';
import { clickStages } from '@/lib/click/types';
import { DealCard } from './DealCard';
import { 
  DndContext, 
  DragOverlay, 
  closestCorners, 
  KeyboardSensor, 
  PointerSensor, 
  useSensor, 
  useSensors,
  DragStartEvent,
  DragEndEvent,
  defaultDropAnimationSideEffects
} from '@dnd-kit/core';
import { useDroppable, useDraggable } from '@dnd-kit/core';
import { sortableKeyboardCoordinates } from '@dnd-kit/sortable';

const labels: Record<ClickStage, string> = {
  contato_inicial: 'Contato Inicial',
  descoberta: 'Descoberta',
  proposta: 'Proposta',
  negociacao: 'Negociacao',
  fechamento: 'Fechamento',
};

function DraggableCard({ deal, onOpen }: { deal: ClickDeal; onOpen: (deal: ClickDeal) => void }) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: deal.id,
    data: deal,
  });
  
  const style = transform ? {
    transform: `translate3d(${transform.x}px, ${transform.y}px, 0)`,
    opacity: isDragging ? 0.4 : 1,
  } : undefined;

  return (
    <div ref={setNodeRef} style={style} {...attributes} {...listeners} className="cursor-grab active:cursor-grabbing pb-2">
      <DealCard deal={deal} onOpen={onOpen} />
    </div>
  );
}

function DroppableColumn({ 
  stage, 
  deals, 
  onOpen 
}: { 
  stage: ClickStage; 
  deals: ClickDeal[]; 
  onOpen: (deal: ClickDeal) => void 
}) {
  const { isOver, setNodeRef } = useDroppable({
    id: stage,
  });

  return (
    <div
      ref={setNodeRef}
      className={`click-pipeline__column flex flex-col gap-4 p-4 rounded-xl border transition-colors ${
        isOver ? 'bg-[var(--fbr-gray-800)] border-[var(--fbr-accent-blue)]' : 'bg-[var(--fbr-gray-900)] border-[var(--fbr-gray-800)]'
      }`}
      style={{ minWidth: '320px', minHeight: '70vh' }}
    >
      <header className="flex justify-between items-center mb-2">
        <h3 className="font-semibold text-white">{labels[stage]}</h3>
        <span className="bg-[var(--fbr-gray-800)] text-[var(--fbr-gray-300)] px-2 py-0.5 rounded text-sm">
          {deals.length}
        </span>
      </header>
      <div className="flex-1 flex flex-col">
        {deals.map((deal) => (
          <DraggableCard key={deal.id} deal={deal} onOpen={onOpen} />
        ))}
      </div>
    </div>
  );
}

export function PipelineBoard({
  deals,
  onMove,
  onOpen,
}: {
  deals: ClickDeal[];
  onMove: (dealId: string, stage: ClickStage) => Promise<void> | void;
  onOpen: (deal: ClickDeal) => void;
}) {
  const [activeDeal, setActiveDeal] = useState<ClickDeal | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  function handleDragStart(event: DragStartEvent) {
    const { active } = event;
    const deal = deals.find(d => d.id === active.id);
    if (deal) setActiveDeal(deal);
  }

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    setActiveDeal(null);
    
    if (over && over.id) {
      const dealId = String(active.id);
      const newStage = String(over.id) as ClickStage;
      
      const deal = deals.find(d => d.id === dealId);
      if (deal && deal.stage !== newStage) {
        onMove(dealId, newStage);
      }
    }
  }

  return (
    <DndContext 
      sensors={sensors} 
      collisionDetection={closestCorners} 
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
    >
      <section className="click-pipeline flex gap-6 overflow-x-auto pb-4" aria-label="Pipeline Click">
        {clickStages.map((stage) => {
          const stageDeals = deals.filter((deal) => deal.stage === stage);
          return (
            <DroppableColumn key={stage} stage={stage} deals={stageDeals} onOpen={onOpen} />
          );
        })}
      </section>

      <DragOverlay dropAnimation={{ sideEffects: defaultDropAnimationSideEffects({ styles: { active: { opacity: '0.4' } } }) }}>
        {activeDeal ? (
          <div className="opacity-80 rotate-2">
            <DealCard deal={activeDeal} onOpen={onOpen} />
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}
