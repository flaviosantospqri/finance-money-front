import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Icon } from '../../components/ui/Icon';
import { MultiSelectField, type MultiSelectOption } from '../../components/ui/MultiSelectField';
import { generateReportFile } from '../../features/reports/generateReportFile';
import { reportsApi, type MovementDirection, type ReportBlock, type ReportFormat, type ReportOptions, type ReportType } from '../../features/reports/reportsApi';
import { getTenantStorageItem, setTenantStorageItem } from '../../lib/tenantStorage';

const reportTypes: { id: ReportType; label: string; description: string; icon: 'book' | 'arrow-down' | 'arrow-up' | 'cash' | 'trend' }[] = [
  { id: 'complete', label: 'Financeiro completo', description: 'Visão consolidada com receitas, despesas, saldos e resultado.', icon: 'book' },
  { id: 'income', label: 'Receitas', description: 'Entradas agrupadas por categoria e detalhamento de recebimentos.', icon: 'arrow-down' },
  { id: 'expense', label: 'Despesas', description: 'Saídas detalhadas por categoria, conta e centro de custo.', icon: 'arrow-up' },
  { id: 'movement', label: 'Movimentações', description: 'Extrato cronológico de entradas, saídas ou ambos os fluxos.', icon: 'cash' },
  { id: 'balance', label: 'Saldos e resultados', description: 'Saldos de abertura e fechamento, resultado e evolução no período.', icon: 'trend' },
];
const periodTypes = [{ id: 'monthly', label: 'Mensal' }, { id: 'quarterly', label: 'Trimestral' }, { id: 'semiannual', label: 'Semestral' }, { id: 'annual', label: 'Anual' }, { id: 'custom', label: 'Personalizado' }] as const;
type PeriodType = typeof periodTypes[number]['id'];
const blockLabels: Record<ReportBlock, string> = { income: 'Receitas', expense: 'Despesas', result: 'Resultado financeiro', balances: 'Saldos', details: 'Detalhamento das movimentações', categories: 'Totais agrupados por categoria', evolution: 'Evolução dos saldos' };
const defaults: Record<ReportType, ReportBlock[]> = {
  complete: ['income', 'expense', 'result', 'balances', 'details'],
  income: ['income', 'categories', 'details'],
  expense: ['expense', 'categories', 'details'],
  movement: ['details'],
  balance: ['balances', 'result', 'evolution'],
};
const formatLabels: Record<ReportFormat, string> = { pdf: 'PDF', xlsx: 'Excel', csv: 'CSV' };
const reportTypeLabels: Record<ReportType, string> = { complete: 'Financeiro completo', income: 'Receitas', expense: 'Despesas', movement: 'Movimentações', balance: 'Saldos e resultados' };
const isoDate = (year: number, month: number, day = 1) => {
  const value = new Date(0);
  value.setUTCHours(0, 0, 0, 0);
  value.setUTCFullYear(year, month - 1, day);
  return value.toISOString().slice(0, 10);
};

function periodDates(type: PeriodType, year: number, month: number, quarter: number, semester: number, customStart: string, customEnd: string) {
  if (type === 'custom') return { start: customStart, end: customEnd };
  if (type === 'monthly') return { start: isoDate(year, month), end: isoDate(year, month + 1, 0) };
  if (type === 'quarterly') { const startMonth = (quarter - 1) * 3 + 1; return { start: isoDate(year, startMonth), end: isoDate(year, startMonth + 3, 0) }; }
  if (type === 'semiannual') { const startMonth = (semester - 1) * 6 + 1; return { start: isoDate(year, startMonth), end: isoDate(year, startMonth + 6, 0) }; }
  return { start: isoDate(year, 1), end: year >= 9999 ? '9999-12-31' : isoDate(year + 1, 1, 0) };
}

export function ReportEmissionPage({ onBack }: { onBack: () => void }) {
  const current = new Date();
  const [options, setOptions] = useState<ReportOptions | null>(null);
  const [loadingOptions, setLoadingOptions] = useState(true);
  const [optionsError, setOptionsError] = useState('');
  const [reportType, setReportType] = useState<ReportType>('complete');
  const [periodType, setPeriodType] = useState<PeriodType>('annual');
  const [year, setYear] = useState(current.getFullYear());
  const [month, setMonth] = useState(current.getMonth() + 1);
  const [quarter, setQuarter] = useState(Math.floor(current.getMonth() / 3) + 1);
  const [semester, setSemester] = useState(current.getMonth() < 6 ? 1 : 2);
  const [customStart, setCustomStart] = useState(`${current.getFullYear()}-01-01`);
  const [customEnd, setCustomEnd] = useState(`${current.getFullYear()}-${String(current.getMonth() + 1).padStart(2, '0')}-${String(current.getDate()).padStart(2, '0')}`);
  const [accountIds, setAccountIds] = useState<string[] | null>(null);
  const [categoryIds, setCategoryIds] = useState<string[]>([]);
  const [subcategoryIds, setSubcategoryIds] = useState<string[]>([]);
  const [search, setSearch] = useState('');
  const [blocks, setBlocks] = useState<ReportBlock[]>(defaults.complete);
  const [movementDirection, setMovementDirection] = useState<MovementDirection>('all');
  const [format, setFormat] = useState<ReportFormat>('pdf');
  const [generating, setGenerating] = useState(false);
  const dates = periodDates(periodType, year, month, quarter, semester, customStart, customEnd);
  const invalidRange = periodType === 'custom' && (!dates.start || !dates.end || dates.start > dates.end);

  useEffect(() => {
    let cancelled = false;
    reportsApi.getOptions().then(value => { if (!cancelled) setOptions(value); })
      .catch(error => { if (!cancelled) setOptionsError(error instanceof Error ? error.message : 'Não foi possível carregar categorias e contas.'); })
      .finally(() => { if (!cancelled) setLoadingOptions(false); });
    return () => { cancelled = true; };
  }, []);

  const activeAccounts = options?.accounts ?? [];
  const topCategories = useMemo(() => (options?.categories ?? []).filter(category => !category.parentCategoryId && (reportType === 'income' ? category.nature === 'income' : reportType === 'expense' ? category.nature === 'expense' : true)), [options, reportType]);
  const allSubcategoryCount = (options?.categories ?? []).filter(category => category.parentCategoryId).length;
  const subcategories = useMemo(() => (options?.categories ?? []).filter(category => category.parentCategoryId && categoryIds.includes(category.parentCategoryId)), [options, categoryIds]);
  const subcategoryDisabled = loadingOptions || !subcategories.length;
  const subcategoryHelper = loadingOptions
    ? 'Carregando subcategorias...'
    : optionsError
      ? 'Não foi possível carregar as subcategorias.'
      : allSubcategoryCount === 0
        ? 'Ainda não existem subcategorias cadastradas.'
        : !categoryIds.length
          ? 'Selecione uma categoria principal para carregar as subcategorias.'
          : subcategories.length === 0
            ? 'As categorias selecionadas não possuem subcategorias cadastradas.'
            : undefined;
  const categoryOptions: MultiSelectOption[] = topCategories.map(category => ({ id: category.id, label: category.name, detail: category.nature === 'income' ? 'Receita' : 'Despesa' }));
  const subcategoryOptions: MultiSelectOption[] = subcategories.map(category => ({ id: category.id, label: category.name, detail: category.parentCategoryName ?? undefined }));
  const accountOptions: MultiSelectOption[] = activeAccounts.map(account => ({ id: account.id, label: account.name, detail: account.active ? account.institution ?? undefined : 'Inativa' }));
  const selectedAccountNames = accountIds?.length ? activeAccounts.filter(account => accountIds.includes(account.id)).map(account => account.name) : [];
  const selectedCategoryNames = topCategories.filter(category => categoryIds.includes(category.id)).map(category => category.name);
  const selectedSubcategoryNames = subcategories.filter(category => subcategoryIds.includes(category.id)).map(category => category.name);

  function changeType(type: ReportType) {
    setReportType(type); setBlocks(defaults[type]); setCategoryIds([]); setSubcategoryIds([]); setMovementDirection('all');
    if (type === 'balance') { setAccountIds(null); setSearch(''); }
  }
  function toggleBlock(block: ReportBlock) { setBlocks(currentBlocks => currentBlocks.includes(block) ? currentBlocks.filter(item => item !== block) : [...currentBlocks, block]); }
  function toggleCategory(id: string) {
    setCategoryIds(currentIds => {
      const next = currentIds.includes(id) ? currentIds.filter(item => item !== id) : [...currentIds, id];
      if (currentIds.includes(id)) setSubcategoryIds(selected => selected.filter(subId => (options?.categories ?? []).find(category => category.id === subId)?.parentCategoryId !== id));
      return next;
    });
  }
  function clearFilters() { setCategoryIds([]); setSubcategoryIds([]); setAccountIds(null); setSearch(''); }
  function periodLabel() {
    if (periodType === 'monthly') return new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' });
    if (periodType === 'quarterly') return `${quarter}º trimestre de ${year}`;
    if (periodType === 'semiannual') return `${semester}º semestre de ${year}`;
    if (periodType === 'annual') return `Ano ${year}`;
    return `${dates.start ? new Date(`${dates.start}T00:00:00Z`).toLocaleDateString('pt-BR', { timeZone: 'UTC' }) : '—'} a ${dates.end ? new Date(`${dates.end}T00:00:00Z`).toLocaleDateString('pt-BR', { timeZone: 'UTC' }) : '—'}`;
  }
  function toggleAccount(id: string) {
    setAccountIds(currentIds => {
      if (currentIds === null) return activeAccounts.filter(account => account.id !== id).map(account => account.id);
      return currentIds.includes(id) ? currentIds.filter(item => item !== id) : [...currentIds, id];
    });
  }

  async function generate() {
    if (generating) return;
    if (invalidRange) { toast.error('Confira o intervalo de datas. A data inicial precisa ser anterior ou igual à final.'); return; }
    if (reportType !== 'movement' && blocks.length === 0) { toast.error('Selecione pelo menos uma informação para o relatório.'); return; }
    if (loadingOptions || !options) { toast.error('Contas e categorias ainda não foram carregadas.'); return; }
    setGenerating(true);
    try {
      const result = await reportsApi.query({ startDate: dates.start, endDate: dates.end, reportType, movementDirection, accountIds: accountIds ?? undefined, categoryIds, subcategoryIds, search: search.trim() });
      if (!result.entries.length) { toast.info('Nenhum lançamento foi encontrado para os critérios selecionados. Nenhum arquivo foi gerado.'); return; }
      const filters = [
        ...(selectedCategoryNames.length ? [`Categorias: ${selectedCategoryNames.join(', ')}`] : []),
        ...(selectedSubcategoryNames.length ? [`Subcategorias: ${selectedSubcategoryNames.join(', ')}`] : []),
        ...(accountIds === null ? [] : selectedAccountNames.length ? [`Contas: ${selectedAccountNames.join(', ')}`] : ['Nenhuma conta selecionada']),
        ...(search.trim() ? [`Descrição: ${search.trim()}`] : []),
      ];
      await generateReportFile(result, { type: reportType, typeLabel: reportTypeLabels[reportType], periodLabel: periodLabel(), startDate: dates.start, endDate: dates.end, blocks, format, direction: movementDirection, filters });
      const savedReports = JSON.parse(getTenantStorageItem('fllatech-generated-reports') ?? '[]') as unknown[];
      setTenantStorageItem('fllatech-generated-reports', JSON.stringify([{ id: crypto.randomUUID(), kind: 'report', name: `${reportTypeLabels[reportType]} — ${periodLabel()}`, reportType, periodLabel: periodLabel(), startDate: dates.start, endDate: dates.end, blocks, format, direction: movementDirection, filters, result, generatedAt: new Date().toISOString() }, ...savedReports].slice(0, 100)));
      toast.success(`${formatLabels[format]} gerado com ${result.entries.length} movimentações.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível gerar o relatório. Tente novamente.');
    } finally { setGenerating(false); }
  }

  return <main className="page-content report-emission-page">
    <button className="report-back-link" type="button" onClick={onBack}><Icon name="chevron-left" size={16} />Voltar para Relatórios</button>
    <div className="report-emission-heading"><h1>Emitir relatório</h1><p>Escolha quais informações deseja reunir e gere um documento personalizado das suas finanças.</p></div>
    {optionsError && <div className="report-error-banner" role="alert"><Icon name="close" size={16} />{optionsError}<button type="button" className="secondary-button" onClick={() => { setOptionsError(''); setLoadingOptions(true); reportsApi.getOptions().then(setOptions).catch(error => setOptionsError(error instanceof Error ? error.message : 'Falha ao carregar opções.')).finally(() => setLoadingOptions(false)); }}>Tentar novamente</button></div>}
    <div className="report-emission-layout">
      <div className="report-emission-config">
        <section className="report-config-panel panel"><div className="report-section-heading"><h2>O que deseja consultar?</h2><p>Selecione o tipo principal de informação que comporá este documento.</p></div>
          <div className="report-type-grid" role="radiogroup" aria-label="Tipo de relatório">{reportTypes.map(type => <button type="button" role="radio" aria-checked={reportType === type.id} className={`report-type-card ${reportType === type.id ? 'report-option-selected' : ''} ${type.id === 'balance' ? 'report-type-wide' : ''}`} key={type.id} onClick={() => changeType(type.id)}><span className="report-type-icon"><Icon name={type.icon} size={19} /></span>{reportType === type.id && <Icon name="check" size={17} className="report-selected-check" />}<strong>{type.label}</strong><small>{type.description}</small></button>)}</div>
        </section>

        <section className="report-config-panel panel"><div className="report-section-heading"><h2>Período de referência</h2><p>Defina a granularidade e o intervalo de datas analisado.</p></div>
          <div className="report-period-tabs" role="tablist" aria-label="Formato do período">{periodTypes.map(type => <button key={type.id} type="button" role="tab" aria-selected={periodType === type.id} className={periodType === type.id ? 'report-option-selected' : ''} onClick={() => setPeriodType(type.id)}>{type.label}</button>)}</div>
          {periodType === 'custom' ? <div className="report-period-fields"><label>Data inicial<input type="date" value={customStart} onChange={event => setCustomStart(event.target.value)} /></label><label>Data final<input type="date" value={customEnd} onChange={event => setCustomEnd(event.target.value)} /></label>{invalidRange && <p className="report-validation" role="alert">A data inicial deve ser anterior ou igual à data final.</p>}</div>
            : <div className="report-period-fields"><label>Ano de referência<input type="number" inputMode="numeric" step="1" value={year} onChange={event => { const value = Number(event.target.value); if (Number.isInteger(value) && value >= 1 && value <= 9999) setYear(value); }} /></label>{periodType === 'monthly' && <label>Mês<select value={month} onChange={event => setMonth(Number(event.target.value))}>{Array.from({ length: 12 }, (_, index) => <option key={index + 1} value={index + 1}>{new Date(Date.UTC(2024, index, 1)).toLocaleDateString('pt-BR', { month: 'long', timeZone: 'UTC' })}</option>)}</select></label>}{periodType === 'quarterly' && <label>Trimestre<select value={quarter} onChange={event => setQuarter(Number(event.target.value))}>{[1, 2, 3, 4].map(value => <option key={value} value={value}>{value}º trimestre</option>)}</select></label>}{periodType === 'semiannual' && <label>Semestre<select value={semester} onChange={event => setSemester(Number(event.target.value))}><option value="1">1º semestre</option><option value="2">2º semestre</option></select></label>}</div>}
        </section>

        <section className="report-config-panel panel"><div className="report-config-header"><div className="report-section-heading"><h2>Personalizar informações</h2><p>Refine os filtros e defina o nível de detalhe do relatório.</p></div><button className="report-clear-filters" type="button" onClick={clearFilters}>Limpar filtros</button></div>
          {reportType !== 'balance' && <div className="report-filters-grid">
            <MultiSelectField label="Categoria" placeholder="Buscar categoria..." options={categoryOptions} selectedIds={categoryIds} onToggle={toggleCategory} onClear={() => { setCategoryIds([]); setSubcategoryIds([]); }} emptyText={loadingOptions ? 'Carregando categorias...' : 'Nenhuma categoria encontrada.'} selectionLabel={`(${selectedCategoryNames.length})`} />
            <MultiSelectField label="Subcategoria" placeholder={subcategoryDisabled ? 'Sem opções disponíveis' : 'Buscar subcategoria...'} options={subcategoryOptions} selectedIds={subcategoryIds} onToggle={id => setSubcategoryIds(currentIds => currentIds.includes(id) ? currentIds.filter(item => item !== id) : [...currentIds, id])} onClear={() => setSubcategoryIds([])} emptyText="Nenhuma subcategoria corresponde à busca." selectionLabel={`(${subcategoryIds.length})`} disabled={subcategoryDisabled} helperText={subcategoryHelper} />
            <label className="report-filter-text"><span>Estabelecimento / Descrição</span><div><Icon name="search" size={15} /><input type="search" placeholder="Buscar nos lançamentos..." value={search} onChange={event => setSearch(event.target.value)} /></div></label>
            <MultiSelectField label="Conta" placeholder="Buscar conta..." options={accountOptions} selectedIds={accountIds ?? []} allSelected={accountIds === null} allLabel="Todas as contas" onToggle={toggleAccount} onClear={() => setAccountIds(null)} emptyText="Nenhuma conta encontrada." selectionLabel={accountIds === null ? undefined : `(${accountIds.length})`} />
          </div>}
          {reportType === 'movement' && <div className="report-movement-options"><span>Movimentações incluídas</span><div role="radiogroup" aria-label="Direção das movimentações">{([{ id: 'all', label: 'Entradas e saídas' }, { id: 'income', label: 'Somente entradas' }, { id: 'expense', label: 'Somente saídas' }] as const).map(item => <button key={item.id} role="radio" aria-checked={movementDirection === item.id} type="button" className={movementDirection === item.id ? 'report-option-selected' : ''} onClick={() => setMovementDirection(item.id)}>{item.label}</button>)}</div></div>}
          <div className="report-blocks"><strong>Informações incluídas</strong><div className="report-block-grid">{(reportType === 'complete' ? defaults.complete : reportType === 'income' ? defaults.income : reportType === 'expense' ? defaults.expense : reportType === 'balance' ? defaults.balance : ['details'] as ReportBlock[]).map(block => <label className={blocks.includes(block) ? 'report-block-checked' : ''} key={block}><input type="checkbox" checked={blocks.includes(block)} onChange={() => toggleBlock(block)} />{blockLabels[block]}</label>)}</div></div>
        </section>

        <section className="report-config-panel panel"><div className="report-section-heading"><h2>Formato do documento</h2><p>Escolha o formato de saída mais adequado para o seu uso.</p></div><div className="report-format-grid">{([{ id: 'pdf', icon: 'file-report', title: 'PDF', description: 'Organizado para leitura, apresentação e arquivamento.' }, { id: 'xlsx', icon: 'book', title: 'Excel', description: 'Dados estruturados em abas para análise.' }, { id: 'csv', icon: 'cash', title: 'CSV', description: 'Exportação tabular simples dos registros.' }] as const).map(item => <button type="button" key={item.id} aria-pressed={format === item.id} className={`report-format-card ${format === item.id ? 'report-option-selected' : ''}`} onClick={() => setFormat(item.id)}><Icon name={item.icon} size={19} />{format === item.id && item.id === 'pdf' && <em>Recomendado</em>}<strong>{item.title}</strong><small>{item.description}</small></button>)}</div></section>
      </div>

      <aside className="report-preview panel" aria-label="Prévia da configuração do relatório"><h2><Icon name="file-report" size={18} />Prévia do relatório</h2><div className="report-preview-section"><span>Tipo de relatório</span><strong>{reportTypeLabels[reportType]}</strong></div><div className="report-preview-section"><span>Período selecionado</span><strong>{periodLabel()}</strong><small>{dates.start} — {dates.end}</small></div><div className="report-preview-section"><span>Filtros aplicados</span>{selectedCategoryNames.length || selectedSubcategoryNames.length || selectedAccountNames.length || accountIds !== null || search.trim() ? <div className="report-preview-filters">{selectedCategoryNames.map(value => <small key={`cat-${value}`}>Categoria: {value}</small>)}{selectedSubcategoryNames.map(value => <small key={`sub-${value}`}>Subcategoria: {value}</small>)}{selectedAccountNames.map(value => <small key={`account-${value}`}>Conta: {value}</small>)}{accountIds !== null && selectedAccountNames.length === 0 && <small>Nenhuma conta selecionada</small>}{search.trim() && <small>Descrição: {search.trim()}</small>}</div> : <small>Todas as categorias e contas</small>}</div><div className="report-preview-section"><span>Informações apresentadas</span><ul>{(reportType === 'movement' ? [`${movementDirection === 'all' ? 'Entradas e saídas' : movementDirection === 'income' ? 'Somente entradas' : 'Somente saídas'}`, ...(blocks.includes('details') ? [blockLabels.details] : [])] : blocks.map(block => blockLabels[block])).map(item => <li key={item}><Icon name="check" size={13} />{item}</li>)}</ul>{reportType !== 'movement' && blocks.length === 0 && <small className="report-validation">Selecione ao menos uma informação.</small>}</div><div className="report-preview-footer"><span>Formato de saída</span><strong>{formatLabels[format]}</strong></div><button className="primary-button report-generate-button" type="button" onClick={generate} disabled={generating || loadingOptions || !options || invalidRange || (reportType !== 'movement' && blocks.length === 0)}><Icon name={generating ? 'calendar' : 'file-report'} size={17} />{generating ? 'Gerando arquivo...' : 'Gerar relatório'}</button><small className="report-preview-disclaimer">Documento de apoio para consulta e preparação de informações financeiras. Não é declaração fiscal nem documento oficial de apuração tributária.</small></aside>
    </div>
  </main>;
}
