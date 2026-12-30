import { useState } from 'react';
import { Icon } from '../../components/ui/Icon';
import { getTenantStorageItem } from '../../lib/tenantStorage';

type SavedComparison = { id: string; name: string; kind: string; a: { start: string; end: string }; b: { start: string; end: string }; savedAt: string };
const formatDate = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString('pt-BR', { timeZone: 'UTC' });

const reportCards = [
  {
    title: 'Emitir relatórios',
    description: 'Gere documentos financeiros completos ou personalizados, escolhendo períodos, informações e categorias.',
    examples: ['Relatório anual', 'Receitas e despesas', 'Despesas por categoria'],
    action: 'Criar relatório',
    icon: 'file-report' as const,
    emphasis: true,
  },
  {
    title: 'Comparar períodos',
    description: 'Compare meses, anos ou períodos personalizados e descubra como suas finanças evoluíram.',
    examples: ['Mês x mês', 'Ano x ano', 'Período personalizado'],
    action: 'Nova comparação',
    icon: 'compare' as const,
    emphasis: false,
  },
  {
    title: 'Compartilhar relatórios',
    description: 'Compartilhe documentos e análises financeiras por links privados, com controle de acesso.',
    examples: ['Links privados', 'Controle de acesso', 'Histórico de compartilhamentos'],
    action: 'Gerenciar compartilhamentos',
    icon: 'share' as const,
    emphasis: false,
  },
];

export function ReportsPage({ onCreateReport, onCompare, onViewAll, onOpenComparison }: { onCreateReport: () => void; onCompare: () => void; onViewAll: () => void; onOpenComparison: (id: string) => void }) {
  const [saved] = useState<SavedComparison[]>(() => { try { return JSON.parse(getTenantStorageItem('fllatech-report-comparisons') ?? '[]') as SavedComparison[]; } catch { return []; } });
  return (
    <main className="page-content reports-page">
      <section className="reports-entry-grid" aria-label="Áreas de relatórios">
        {reportCards.map((card) => (
          <article className="reports-entry-card panel" key={card.title}>
            <span className="reports-entry-icon"><Icon name={card.icon} size={18} /></span>
            <h2>{card.title}</h2>
            <p>{card.description}</p>
            <ul>
              {card.examples.map((example) => <li key={example}>{example}</li>)}
            </ul>
            <div className="reports-entry-action">
              <button
                className={card.emphasis ? 'primary-button' : 'secondary-button'}
                type="button"
                onClick={card.emphasis ? onCreateReport : card.title === 'Comparar períodos' ? onCompare : undefined}
                disabled={card.title === 'Compartilhar relatórios'}
                aria-label={card.title === 'Compartilhar relatórios' ? `${card.action}. Indisponível nesta etapa.` : card.action}
                title={card.title === 'Compartilhar relatórios' ? 'Disponível em uma próxima etapa' : undefined}
              >
                {card.action}<Icon name="chevron-right" size={15} />
              </button>
              {card.title === 'Compartilhar relatórios' && <small>Disponível em uma próxima etapa</small>}
            </div>
          </article>
        ))}
      </section>

      <section className="reports-recent panel" aria-labelledby="reports-recent-title">
        <header>
          <h2 id="reports-recent-title">Relatórios recentes</h2>
          <button className="reports-view-all" type="button" onClick={onViewAll}>
            Ver todos os relatórios<Icon name="chevron-right" size={14} />
          </button>
        </header>
        {saved.length===0&&<div className="reports-empty-state">
          <span className="reports-empty-icon"><Icon name="file-report" size={19} /></span>
          <div>
            <strong>Nenhum relatório recente</strong>
            <p>Documentos e comparações aparecerão aqui quando essas funcionalidades estiverem disponíveis.</p>
          </div>
        </div>}
        {saved.map(item=><article className="reports-comparison-history reports-comparison-history-clickable" key={item.id} role="button" tabIndex={0} aria-label={`Abrir comparação ${item.name}`} onClick={()=>onOpenComparison(item.id)} onKeyDown={event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();onOpenComparison(item.id)}}}><span className="reports-entry-icon"><Icon name="compare" size={17}/></span><div className="reports-comparison-copy"><strong>{item.name}</strong><p>{item.kind} <span>{formatDate(item.a.start)}{item.a.start!==item.a.end?` – ${formatDate(item.a.end)}`:''}</span><b>×</b><span>{formatDate(item.b.start)}{item.b.start!==item.b.end?` – ${formatDate(item.b.end)}`:''}</span></p><small>Salva em {new Date(item.savedAt).toLocaleString('pt-BR')}</small></div><span className="reports-comparison-badge">Visualizar <Icon name="chevron-right" size={12}/></span></article>)}
      </section>
    </main>
  );
}
