import { Icon } from '../../components/ui/Icon';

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

export function ReportsPage({ onCreateReport, onCompare }: { onCreateReport: () => void; onCompare: () => void }) {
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
          <button className="reports-view-all" type="button" disabled title="Ainda não há relatórios para listar">
            Ver todos os relatórios<Icon name="chevron-right" size={14} />
          </button>
        </header>
        <div className="reports-empty-state">
          <span className="reports-empty-icon"><Icon name="file-report" size={19} /></span>
          <div>
            <strong>Nenhum relatório recente</strong>
            <p>Documentos e comparações aparecerão aqui quando essas funcionalidades estiverem disponíveis.</p>
          </div>
        </div>
      </section>
    </main>
  );
}
