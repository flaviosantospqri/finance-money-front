import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Icon } from '../../components/ui/Icon';
import { SelectField } from '../../components/ui/SelectField';
import { formatCurrencyDecimal } from '../../lib/formatters';
import {
  financialClosingsApi,
  type ClosingMonth,
  type ClosingSnapshot,
} from '../../features/financial-closings/financialClosingsApi';

type Props = { responsible: string; onEditMonth: (period: string) => void };
type Dialog = 'review' | 'success' | 'reopen' | 'delete' | null;
type BatchResult = { period: string; ok: boolean; message?: string; snapshot?: ClosingSnapshot };
type ClosingSortKey = 'period' | 'incomeTotal' | 'expenseTotal' | 'netResult' | 'closingBalance' | 'status' | 'closedAt';
type ClosingPreviewTab = 'income' | 'expense' | 'investment';
type ClosingPreviewItem = { id: string; date: string; description: string; detail: string; amount: string };

function currentYear() { return String(new Date().getFullYear()); }
function monthName(period: string) {
  const value = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' }).format(new Date(`${period}-01T12:00:00`));
  return value.charAt(0).toLocaleUpperCase('pt-BR') + value.slice(1);
}
function shortDate(value: string | null) {
  return value ? new Intl.DateTimeFormat('pt-BR').format(new Date(value)) : '—';
}
function investmentTypeLabel(type: string) {
  return ({ contribution: 'Aporte', withdrawal: 'Resgate', income: 'Rendimento', adjustment: 'Ajuste' } as Record<string, string>)[type] ?? type;
}
function moneyCents(value: string) {
  const sign = value.trim().startsWith('-') ? -1n : 1n;
  const [whole, fraction = ''] = value.trim().replace(/^-/, '').split('.');
  return sign * (BigInt(whole || '0') * 100n + BigInt(fraction.padEnd(2, '0').slice(0, 2)));
}
function moneyFromCents(value: bigint) {
  const sign = value < 0n ? '-' : '';
  const absolute = value < 0n ? -value : value;
  return `${sign}${absolute / 100n}.${String(absolute % 100n).padStart(2, '0')}`;
}
function sumMoney(values: string[]) {
  return moneyFromCents(values.reduce((sum, value) => sum + moneyCents(value), 0n));
}
function safe(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character] ?? character);
}

function printSnapshot(snapshot: ClosingSnapshot, version = snapshot.version ?? 0, closedAt?: string | null, closedBy?: string | null, autoPrint = false) {
  const popup = window.open('', '_blank');
  if (!popup) {
    toast.error('O navegador bloqueou a janela do documento. Permita pop-ups para visualizar ou salvar o PDF.');
    return;
  }
  const income = snapshot.entries.filter((line) => line.type === 'income');
  const expenses = snapshot.entries.filter((line) => line.type === 'expense');
  const rows = (items: typeof snapshot.entries) => items.map((item) => `<tr><td>${shortDate(item.date)}</td><td>${safe(item.description)}</td><td>${safe(item.category ?? '—')}</td><td>${safe(item.account)}</td><td class="money">${formatCurrencyDecimal(item.amount)}</td></tr>`).join('') || '<tr><td colspan="5" class="empty">Nenhuma movimentação no período</td></tr>';
  const created = closedAt ?? snapshot.generatedAt;
  const identity = `${snapshot.period.replace('-', '')}-V${version || 1}`;
  popup.document.write(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Fechamento_Financeiro_${snapshot.period}_V${version || 1}</title><style>
    @page{size:A4 portrait;margin:15mm 14mm 16mm}*{box-sizing:border-box}body{margin:0;background:#e9edf0;color:#17212b;font:10pt/1.5 Inter,ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;-webkit-font-smoothing:antialiased}.toolbar{position:sticky;z-index:2;top:0;display:flex;align-items:center;justify-content:space-between;gap:16px;padding:12px max(20px,calc((100% - 210mm)/2));background:#17212b;color:#fff;box-shadow:0 2px 8px #17212b24}.toolbar span{font-size:12px;font-weight:600}.toolbar button{border:0;border-radius:8px;padding:9px 14px;background:#c5f000;color:#17212b;font:600 12px Inter,ui-sans-serif,system-ui,sans-serif;cursor:pointer}.sheet{width:210mm;min-height:297mm;margin:24px auto;padding:16mm 15mm;background:#fff;box-shadow:0 8px 30px #17212b24}.doc-header{display:flex;justify-content:space-between;align-items:flex-start;gap:18px;padding-bottom:16px;border-bottom:3px solid #b9e600}.brand{font-size:20px;font-weight:800;letter-spacing:-.045em}.brand i{color:#769800;font-style:normal}.doc-header small,.muted{color:#64717b}.doc-title{text-align:right}.doc-title b{display:block;font-size:15px}.doc-title span{font-size:10px;color:#64717b}.metadata{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin:18px 0 14px}.metadata div{display:grid;gap:3px}.metadata small,.metric small{color:#64717b;font-size:8.5pt}.metadata strong{font-size:9.5pt}.summary{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin:0 0 22px}.metric{display:grid;gap:4px;padding:10px 11px;border:1px solid #dce3e8;border-radius:8px;background:#f7f9fa}.metric b{font-size:12pt;font-variant-numeric:tabular-nums}.metric.final{background:#f4f9df;border-color:#c8df72}.section{margin:20px 0;break-inside:auto}.section h2{display:flex;align-items:center;justify-content:space-between;gap:12px;margin:0 0 8px;padding-bottom:7px;border-bottom:1px solid #dce3e8;font-size:12pt;break-after:avoid}.section h2 small{color:#64717b;font-size:8.5pt;font-weight:500}table{width:100%;border-collapse:collapse;table-layout:fixed;font-size:8.5pt}thead{display:table-header-group}th,td{padding:7px 6px;border-bottom:1px solid #e8ecef;text-align:left;vertical-align:top;overflow-wrap:anywhere}th{background:#f2f5f6;color:#51606c;font-size:8pt;font-weight:600}td:first-child,th:first-child{width:18mm;white-space:nowrap}td:last-child,th:last-child{width:25mm}.money{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}tfoot td{border-top:1px solid #bac4cb;font-weight:700}.empty{text-align:center;color:#64717b;padding:14px}.note{margin-top:20px;padding:10px 12px;border-left:3px solid #b9e600;background:#f5f7f2;color:#53616c;font-size:8.5pt}.doc-footer{display:flex;justify-content:space-between;gap:12px;margin-top:20px;padding-top:8px;border-top:1px solid #dce3e8;color:#64717b;font-size:8pt}.section tr{break-inside:avoid;page-break-inside:avoid}@media screen and (max-width:800px){.toolbar{padding:10px 14px}.toolbar span{font-size:11px}.sheet{width:calc(100% - 20px);min-height:auto;margin:10px;padding:22px 18px}.metadata{grid-template-columns:1fr 1fr}.summary{grid-template-columns:1fr 1fr}.doc-header{gap:8px}.doc-title b{font-size:12px}table{font-size:8pt}}@media print{body{background:#fff;-webkit-print-color-adjust:exact;print-color-adjust:exact}.toolbar{display:none}.sheet{width:auto;min-height:0;margin:0;padding:0;box-shadow:none}.section h2{break-after:avoid}tr{break-inside:avoid;page-break-inside:avoid}}
  </style></head><body><div class="toolbar"><span>Prévia A4 · ${safe(monthName(snapshot.period))}</span><button onclick="window.print()">Salvar como PDF</button></div><main class="sheet">
  <header class="doc-header"><div><div class="brand">Flla<i>tech</i> Finance</div><small>Gestão financeira com clareza</small></div><div class="doc-title"><b>Fechamento Financeiro</b><span>${safe(monthName(snapshot.period))} · Documento ${safe(identity)}</span></div></header>
  <section class="metadata"><div><small>Competência</small><strong>${safe(monthName(snapshot.period))}</strong></div><div><small>Fechado em</small><strong>${safe(new Date(created).toLocaleString('pt-BR'))}</strong></div><div><small>Responsável</small><strong>${safe(closedBy ?? snapshot.responsible ?? 'Não informado')}</strong></div></section>
  <section class="summary"><div class="metric"><small>Saldo inicial</small><b>${formatCurrencyDecimal(snapshot.openingBalance)}</b></div><div class="metric"><small>Receitas</small><b>${formatCurrencyDecimal(snapshot.incomeTotal)}</b></div><div class="metric"><small>Despesas</small><b>${formatCurrencyDecimal(snapshot.expenseTotal)}</b></div><div class="metric"><small>Resultado líquido</small><b>${formatCurrencyDecimal(snapshot.netResult)}</b></div><div class="metric final"><small>Saldo final</small><b>${formatCurrencyDecimal(snapshot.closingBalance)}</b></div></section>
  <section class="section"><h2>Receitas <small>${income.length} lançamentos</small></h2><table><thead><tr><th>Data</th><th>Descrição</th><th>Categoria</th><th>Conta</th><th class="money">Valor</th></tr></thead><tbody>${rows(income)}</tbody><tfoot><tr><td colspan="4">Total de receitas</td><td class="money">${formatCurrencyDecimal(snapshot.incomeTotal)}</td></tr></tfoot></table></section>
  <section class="section"><h2>Despesas <small>${expenses.length} lançamentos</small></h2><table><thead><tr><th>Data</th><th>Descrição</th><th>Categoria</th><th>Conta</th><th class="money">Valor</th></tr></thead><tbody>${rows(expenses)}</tbody><tfoot><tr><td colspan="4">Total de despesas</td><td class="money">${formatCurrencyDecimal(snapshot.expenseTotal)}</td></tr></tfoot></table></section>
  ${snapshot.distributions.length ? `<section class="section"><h2>Distribuição financeira <small>${snapshot.distributions.length} destinações</small></h2><table><thead><tr><th>Destinação</th><th>Tipo</th><th class="money">Valor configurado</th></tr></thead><tbody>${snapshot.distributions.map((row) => `<tr><td>${safe(row.name)}</td><td>${row.valueType === 'fixed' ? 'Valor fixo' : 'Percentual'}</td><td class="money">${safe(row.value)}${row.valueType === 'fixed' ? '' : '%'}</td></tr>`).join('')}</tbody></table></section>` : ''}
  ${snapshot.investments.length ? `<section class="section"><h2>Investimentos <small>${snapshot.investments.length} movimentações</small></h2><table><thead><tr><th>Data</th><th>Movimentação</th><th>Tipo</th><th>Conta</th><th class="money">Valor</th></tr></thead><tbody>${snapshot.investments.map((row) => `<tr><td>${shortDate(row.date)}</td><td>${safe(row.description)}</td><td>${safe(investmentTypeLabel(row.type))}</td><td>${safe(row.account)}</td><td class="money">${formatCurrencyDecimal(row.amount)}</td></tr>`).join('')}</tbody></table></section>` : ''}
  <p class="note">Este documento registra os dados disponíveis no momento do fechamento da competência.</p><footer class="doc-footer"><span>Fllatech Finance · ${safe(monthName(snapshot.period))}</span><span>${safe(identity)} · Gerado em ${safe(new Date(created).toLocaleDateString('pt-BR'))}</span></footer></main></body></html>`);
  popup.document.close();
  if (autoPrint) window.setTimeout(() => { popup.focus(); popup.print(); }, 250);
}
export function FinancialClosingsPage({ responsible, onEditMonth }: Props) {
  const [year, setYear] = useState(currentYear);
  const [rows, setRows] = useState<ClosingMonth[]>([]);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'open' | 'closed'>('all');
  const [sort, setSort] = useState<{ key: ClosingSortKey; direction: 'asc' | 'desc' }>({ key: 'period', direction: 'asc' });
  const [selected, setSelected] = useState<string[]>([]);
  const [activePeriod, setActivePeriod] = useState<string | null>(null);
  const [activeSnapshot, setActiveSnapshot] = useState<ClosingSnapshot | null>(null);
  const [previewTab, setPreviewTab] = useState<ClosingPreviewTab>('income');
  const [previewSearch, setPreviewSearch] = useState('');
  const [versions, setVersions] = useState<{ version: number; snapshot: ClosingSnapshot; closedAt: string; closedBy: string }[]>([]);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [reopenReason, setReopenReason] = useState('');
  const [batchStage, setBatchStage] = useState<'select' | 'preview' | 'confirm' | 'result'>('select');
  const [batchOpen, setBatchOpen] = useState(false);
  const [batchSnapshots, setBatchSnapshots] = useState<ClosingSnapshot[]>([]);
  const [batchResults, setBatchResults] = useState<BatchResult[]>([]);
  const [batchFocus, setBatchFocus] = useState<string | null>(null);

  async function loadRows(nextYear = year) {
    setLoading(true); setError('');
    try { setRows(await financialClosingsApi.list(nextYear)); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Não foi possível carregar os fechamentos.'); }
    finally { setLoading(false); }
  }
  useEffect(() => {
    let active = true;
    financialClosingsApi.list(year)
      .then((data) => { if (active) setRows(data); })
      .catch((reason: unknown) => { if (active) setError(reason instanceof Error ? reason.message : 'Não foi possível carregar os fechamentos.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [year]);

  const filtered = useMemo(() => rows.filter((row) => {
    const matchesSearch = monthName(row.period).toLocaleLowerCase('pt-BR').includes(search.trim().toLocaleLowerCase('pt-BR'));
    return matchesSearch && (statusFilter === 'all' || row.status === statusFilter);
  }).sort((a, b) => {
    let comparison = 0;
    if (sort.key === 'incomeTotal' || sort.key === 'expenseTotal' || sort.key === 'netResult' || sort.key === 'closingBalance') {
      const left = moneyCents(a[sort.key]);
      const right = moneyCents(b[sort.key]);
      comparison = left < right ? -1 : left > right ? 1 : 0;
    } else {
      comparison = (a[sort.key] ?? '').localeCompare(b[sort.key] ?? '', 'pt-BR');
    }
    return sort.direction === 'asc' ? comparison : -comparison;
  }), [rows, search, statusFilter, sort]);
  const closedRows = rows.filter((row) => row.status === 'closed');
  const openRows = rows.filter((row) => row.status === 'open');
  const batchAvailable = openRows.filter((row) => monthName(row.period).toLocaleLowerCase('pt-BR').includes(search.trim().toLocaleLowerCase('pt-BR')));
  const totals = {
    income: sumMoney(closedRows.map((row) => row.incomeTotal)),
    expense: sumMoney(closedRows.map((row) => row.expenseTotal)),
    result: sumMoney(closedRows.map((row) => row.netResult)),
  };
  const lastClosed = [...closedRows].sort((a, b) => (b.closedAt ?? '').localeCompare(a.closedAt ?? ''))[0];
  const activeRow = rows.find((row) => row.period === activePeriod);
  const selectedRows = selected.map((period) => rows.find((row) => row.period === period)).filter((row): row is ClosingMonth => Boolean(row && row.status === 'open'));
  const allVisibleSelected = filtered.filter((row) => row.status === 'open').every((row) => selected.includes(row.period)) && filtered.some((row) => row.status === 'open');
  const previewItems: ClosingPreviewItem[] = !activeSnapshot ? [] : previewTab === 'investment'
    ? activeSnapshot.investments.map((item, index) => ({ id: `${item.date}-${index}`, date: item.date, description: item.description, detail: `${investmentTypeLabel(item.type)} · ${item.account}`, amount: item.amount }))
    : activeSnapshot.entries.filter((item) => item.type === previewTab).map((item) => ({ id: item.id, date: item.date, description: item.description, detail: `${item.category ?? 'Sem categoria'} · ${item.account}`, amount: item.amount }));
  const visiblePreviewItems = previewItems.filter((item) => `${item.date} ${item.description} ${item.detail}`.toLocaleLowerCase('pt-BR').includes(previewSearch.trim().toLocaleLowerCase('pt-BR')));
  const previewTotal = sumMoney(visiblePreviewItems.map((item) => item.amount));

  async function inspect(period: string) {
    setActivePeriod(period); setActiveSnapshot(null); setVersions([]); setPreviewTab('income'); setPreviewSearch('');
    try {
      const [snapshot, versionRows] = await Promise.all([financialClosingsApi.preview(period), financialClosingsApi.versions(period)]);
      setActiveSnapshot(snapshot); setVersions(versionRows); setDialog('review');
    } catch (reason) { toast.error(reason instanceof Error ? reason.message : 'Não foi possível abrir a competência.'); }
  }

  async function closeOne(period: string) {
    try {
      const result = await financialClosingsApi.close(period, responsible);
      setActiveSnapshot({ ...result.snapshot, status: 'closed', version: result.version });
      await loadRows();
      return { period, ok: true, snapshot: { ...result.snapshot, status: 'closed', version: result.version } } satisfies BatchResult;
    } catch (reason) {
      return { period, ok: false, message: reason instanceof Error ? reason.message : 'Falha ao fechar a competência.' } satisfies BatchResult;
    }
  }

  async function beginBatchPreview() {
    if (!selectedRows.length) return;
    setWorking(true);
    try {
      const snapshots = await Promise.all(selectedRows.map((row) => financialClosingsApi.preview(row.period)));
      setBatchSnapshots(snapshots); setBatchStage('preview'); setBatchFocus(snapshots[0]?.period ?? null);
    } catch (reason) { toast.error(reason instanceof Error ? reason.message : 'Falha ao montar a prévia.'); }
    finally { setWorking(false); }
  }

  async function confirmBatch() {
    setWorking(true); setBatchStage('result');
    const results: BatchResult[] = [];
    for (const snapshot of batchSnapshots) {
      results.push(await closeOne(snapshot.period));
      setBatchResults([...results]);
    }
    setSelected(results.filter((result) => !result.ok).map((result) => result.period));
    setWorking(false);
  }

  async function reopen() {
    if (!activePeriod || !reopenReason.trim()) return;
    setWorking(true);
    try {
      await financialClosingsApi.reopen(activePeriod, responsible, reopenReason);
      setDialog(null); setReopenReason(''); await loadRows();
      toast.success(`${monthName(activePeriod)} foi reaberto. A versão anterior continua no histórico.`);
    } catch (reason) { toast.error(reason instanceof Error ? reason.message : 'Não foi possível reabrir o fechamento.'); }
    finally { setWorking(false); }
  }

  async function removeOpen() {
    if (!activePeriod) return;
    setWorking(true);
    try {
      await financialClosingsApi.remove(activePeriod, responsible);
      setDialog(null); setActivePeriod(null); await loadRows();
      toast.success('Registro removido do histórico.');
    } catch (reason) { toast.error(reason instanceof Error ? reason.message : 'Não foi possível remover o fechamento.'); }
    finally { setWorking(false); }
  }

  function toggle(period: string) {
    setSelected((current) => current.includes(period) ? current.filter((value) => value !== period) : [...current, period].sort());
  }

  function sortBy(key: ClosingSortKey) {
    setSort((current) => current.key === key
      ? { key, direction: current.direction === 'asc' ? 'desc' : 'asc' }
      : { key, direction: 'asc' });
  }

  function sortableHeader(label: string, key: ClosingSortKey) {
    const active = sort.key === key;
    return <th aria-sort={active ? (sort.direction === 'asc' ? 'ascending' : 'descending') : 'none'}><button className="closing-sort-button" onClick={() => sortBy(key)}>{label}<span aria-hidden="true">{active ? (sort.direction === 'asc' ? '↑' : '↓') : '↕'}</span></button></th>;
  }

  const summaryCards = [
    { label: 'Meses fechados', value: String(closedRows.length), detail: `de 12 competências` },
    { label: 'Meses pendentes', value: String(openRows.length), detail: 'aguardando fechamento' },
    { label: 'Resultado acumulado', value: formatCurrencyDecimal(totals.result), detail: 'somente meses fechados' },
    { label: 'Último fechamento', value: lastClosed ? monthName(lastClosed.period) : 'Nenhum', detail: lastClosed ? `em ${shortDate(lastClosed.closedAt)}` : 'neste ano' },
  ];

  return <main className="page-content closing-page">
    <section className="closing-intro panel"><div><span className="eyebrow">CONTROLE POR COMPETÊNCIA</span><h2>Fechamento Financeiro</h2><p>Revise os valores, mantenha um retrato de cada mês e gere documentos independentes.</p></div><button className="primary-button" onClick={() => { setSelected([]); setBatchStage('select'); setBatchResults([]); setBatchSnapshots([]); setBatchOpen(true); }}><Icon name="closing" size={16} /><span>Fechar meses</span></button></section>
    <div className="closing-toolbar"><label className="closing-year-select"><span>Ano</span><SelectField value={year} onValueChange={(value) => { setLoading(true); setError(''); setSelected([]); setYear(value); }} ariaLabel="Ano do fechamento" options={Array.from({ length: 8 }, (_, index) => String(Number(currentYear()) - index)).map((value) => ({ value, label: value }))} /></label></div>
    <section className="closing-metrics">{summaryCards.map((card) => <article className="closing-metric panel" key={card.label}><span>{card.label}</span><strong>{card.value}</strong><small>{card.detail}</small></article>)}</section>
    {error && <div className="cash-book-error" role="alert">{error}<button onClick={() => void loadRows()}>Tentar novamente</button></div>}
    <section className="panel closing-history">
      <header className="closing-history-header"><div><h2>Competências de {year}</h2><p>Fechamentos separados por mês, cada um com seu próprio documento e versão.</p></div><label className="closing-search"><Icon name="search" size={15} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar competência" aria-label="Buscar competência" /></label></header>
      <div className="closing-filters" role="group" aria-label="Filtrar situações">{(['all','open','closed'] as const).map((value) => <button key={value} className={statusFilter === value ? 'active' : ''} onClick={() => setStatusFilter(value)}>{value === 'all' ? 'Todas' : value === 'open' ? 'Abertas' : 'Fechadas'}</button>)}</div>
      {loading ? <div className="closing-state"><span className="loading-spinner" /> Carregando competências…</div> : <><div className="closing-table-scroll"><table className="closing-table"><thead><tr><th aria-label="Selecionar meses"><input type="checkbox" checked={allVisibleSelected} onChange={() => setSelected((current) => allVisibleSelected ? current.filter((period) => !filtered.some((row) => row.period === period)) : [...new Set([...current, ...filtered.filter((row) => row.status === 'open').map((row) => row.period)])])} /></th>{sortableHeader('Competência', 'period')}{sortableHeader('Receitas', 'incomeTotal')}{sortableHeader('Despesas', 'expenseTotal')}{sortableHeader('Resultado líquido', 'netResult')}{sortableHeader('Saldo final', 'closingBalance')}{sortableHeader('Situação', 'status')}{sortableHeader('Fechado em', 'closedAt')}<th>Ações</th></tr></thead><tbody>{filtered.map((row) => <tr key={row.period}><td><input type="checkbox" aria-label={`Selecionar ${monthName(row.period)}`} checked={selected.includes(row.period)} disabled={row.status === 'closed'} onChange={() => toggle(row.period)} /></td><td><button className="closing-month-link" onClick={() => void inspect(row.period)}>{monthName(row.period)}</button><small>Versão {row.version || '—'}</small></td><td className="positive">{formatCurrencyDecimal(row.incomeTotal)}</td><td className="negative">{formatCurrencyDecimal(row.expenseTotal)}</td><td>{formatCurrencyDecimal(row.netResult)}</td><td><strong>{formatCurrencyDecimal(row.closingBalance)}</strong></td><td><span className={`closing-status ${row.status}`}>{row.status === 'closed' ? <><Icon name="lock" size={12} /> Fechado</> : <><Icon name="unlock" size={12} /> Aberto</>}</span></td><td>{shortDate(row.closedAt)}</td><td className="closing-actions"><button className="icon-button" title="Ver revisão" aria-label={`Ver revisão de ${monthName(row.period)}`} onClick={() => void inspect(row.period)}><Icon name="eye" size={15} /></button>{row.status === 'open' ? <button className="primary-button compact" onClick={() => void inspect(row.period)}>Fechar mês</button> : <button className="secondary-button compact" onClick={() => void inspect(row.period)}>Documento</button>}</td></tr>)}</tbody></table></div>
      <div className="closing-mobile-list">{filtered.map((row) => <article className="closing-mobile-card" key={row.period}><header><label><input type="checkbox" checked={selected.includes(row.period)} disabled={row.status === 'closed'} onChange={() => toggle(row.period)} /><button className="closing-month-link" onClick={() => void inspect(row.period)}>{monthName(row.period)}</button></label><span className={`closing-status ${row.status}`}>{row.status === 'closed' ? <><Icon name="lock" size={12} /> Fechado</> : <><Icon name="unlock" size={12} /> Aberto</>}</span></header><dl><div><dt>Receitas</dt><dd className="positive">{formatCurrencyDecimal(row.incomeTotal)}</dd></div><div><dt>Despesas</dt><dd className="negative">{formatCurrencyDecimal(row.expenseTotal)}</dd></div><div><dt>Resultado</dt><dd>{formatCurrencyDecimal(row.netResult)}</dd></div><div><dt>Saldo final</dt><dd>{formatCurrencyDecimal(row.closingBalance)}</dd></div></dl><footer><small>{row.status === 'closed' ? `Fechado em ${shortDate(row.closedAt)}` : 'Aguardando fechamento'}</small>{row.status === 'closed' ? <button className="secondary-button compact" onClick={() => void inspect(row.period)}>Ver documento</button> : <button className="primary-button compact" onClick={() => void inspect(row.period)}>Fechar mês</button>}</footer></article>)}</div>
      <footer className="closing-history-footer"><span>{filtered.length} competências · {closedRows.length} fechadas</span>{selected.length > 0 && <div><strong>{selected.length} selecionadas</strong><button className="primary-button" onClick={() => void beginBatchPreview()} disabled={working}>Conferir fechamentos</button><button className="secondary-button" onClick={() => setSelected([])}>Limpar seleção</button></div>}</footer></>}
    </section>

    {dialog === 'review' && activeSnapshot && activePeriod && <div className="modal-layer" onMouseDown={(event) => { if (event.target === event.currentTarget) setDialog(null); }}><section className="closing-review-dialog closing-preview-dialog" role="dialog" aria-modal="true" aria-labelledby="closing-review-title">
      <header className="closing-preview-header"><div><span className="eyebrow">{activeSnapshot.status === 'closed' ? `FECHAMENTO V${activeSnapshot.version}` : 'PRÉVIA DO FECHAMENTO'}</span><div className="closing-preview-title-row"><h2 id="closing-review-title">Conferir fechamento</h2><span className="closing-period-chip"><Icon name="calendar" size={13} />{monthName(activePeriod)}</span></div><p>{activeSnapshot.status === 'closed' ? `Fechado por ${activeRow?.closedBy ?? activeSnapshot.responsible ?? '—'} em ${shortDate(activeRow?.closedAt ?? activeSnapshot.generatedAt)}` : 'Revise os totais e navegue pelas categorias abaixo.'}</p></div><button className="icon-button" onClick={() => setDialog(null)} aria-label="Fechar prévia">×</button></header>
      <div className="closing-review-summary">{[['Saldo inicial',activeSnapshot.openingBalance,''],['Receitas',activeSnapshot.incomeTotal,'+'],['Despesas',activeSnapshot.expenseTotal,'−'],['Resultado líquido',activeSnapshot.netResult,''],['Saldo final',activeSnapshot.closingBalance,'=']].map(([label,value,sign]) => <div key={label}><span>{label}<i>{sign}</i></span><strong>{formatCurrencyDecimal(value)}</strong></div>)}</div>
      <div className="closing-preview-controls"><div className="closing-preview-tabs" role="tablist" aria-label="Categorias do fechamento">{([{ id: 'income', label: 'Receitas', count: activeSnapshot.entries.filter((line) => line.type === 'income').length },{ id: 'expense', label: 'Despesas', count: activeSnapshot.entries.filter((line) => line.type === 'expense').length },{ id: 'investment', label: 'Investimentos', count: activeSnapshot.investments.length }] as const).map((tab) => <button key={tab.id} id={`closing-tab-${tab.id}`} role="tab" aria-selected={previewTab === tab.id} aria-controls="closing-preview-panel" className={previewTab === tab.id ? 'active' : ''} onClick={() => setPreviewTab(tab.id)}><span>{tab.label}</span><b>{tab.count}</b></button>)}</div><label className="closing-preview-search"><Icon name="search" size={15} /><input value={previewSearch} onChange={(event) => setPreviewSearch(event.target.value)} placeholder="Filtrar lançamentos…" aria-label="Filtrar lançamentos da categoria" /></label></div>
      <section className="closing-preview-panel" id="closing-preview-panel" role="tabpanel" aria-labelledby={`closing-tab-${previewTab}`}><div className="closing-preview-list-heading"><span>{visiblePreviewItems.length} {previewTab === 'investment' ? 'movimentações' : 'lançamentos'} nesta categoria</span><strong>Total: {formatCurrencyDecimal(previewTotal)}</strong></div>{visiblePreviewItems.length ? <div className="closing-preview-list">{visiblePreviewItems.map((item) => <article key={item.id}><time>{shortDate(item.date)}</time><div><strong>{item.description}</strong><small>{item.detail}</small></div><b>{formatCurrencyDecimal(item.amount)}</b></article>)}</div> : <div className="closing-preview-empty">{previewSearch ? 'Nenhum lançamento corresponde ao filtro.' : `Não há ${previewTab === 'investment' ? 'movimentações' : 'lançamentos'} nesta categoria.`}</div>}</section>
      <footer className="closing-dialog-actions closing-preview-actions"><p><Icon name="book" size={15} /><span>O documento guarda um retrato independente dos dados no momento do fechamento.</span></p><div>{activeSnapshot.status === 'open' ? <><button className="secondary-button" onClick={() => onEditMonth(activePeriod)}>Editar lançamentos</button><button className="secondary-button" onClick={() => printSnapshot(activeSnapshot)}>Visualizar documento</button><button className="primary-button" disabled={working} onClick={async () => { setWorking(true); const result = await closeOne(activePeriod); if (result.ok) { toast.success(`${monthName(activePeriod)} fechada. Versão e documento registrados.`); setDialog('success'); } else toast.error(result.message); setWorking(false); }}>{working ? 'Fechando…' : 'Confirmar fechamento'}</button></> : <><button className="secondary-button" onClick={() => printSnapshot(activeSnapshot, activeSnapshot.version, activeRow?.closedAt, activeRow?.closedBy)}>Imprimir / salvar PDF</button><button className="secondary-button" onClick={() => { setDialog('reopen'); setReopenReason(''); }}>Reabrir fechamento</button></>}{activeSnapshot.status === 'open' && activeRow?.version ? <button className="danger-button" onClick={() => setDialog('delete')}>Excluir registro</button> : null}</div></footer>
      {versions.length > 0 && <details className="closing-versions"><summary>Versões anteriores ({versions.length})</summary>{versions.map((version) => <div key={version.version}><span>Versão {version.version} · {shortDate(version.closedAt)} · {version.closedBy}</span><button className="secondary-button compact" onClick={() => printSnapshot(version.snapshot, version.version, version.closedAt, version.closedBy)}>Ver PDF</button></div>)}</details>}
    </section></div>}    {dialog === 'success' && activeSnapshot && activePeriod && <div className="modal-layer closing-success-layer"><section className="closing-success-dialog" role="dialog" aria-modal="true" aria-labelledby="closing-success-title"><header><div className="closing-success-check"><Icon name="check" size={18} /></div><div className="closing-success-heading"><div><h2 id="closing-success-title">Fechamento emitido com sucesso</h2><span className="closing-success-badge">Competência fechada</span></div><p>{monthName(activePeriod)} · Retrato financeiro registrado em {shortDate(activeRow?.closedAt ?? activeSnapshot.generatedAt)} às {new Date(activeRow?.closedAt ?? activeSnapshot.generatedAt).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'})}</p></div><button className="icon-button" onClick={() => setDialog(null)} aria-label="Fechar">×</button></header>
      <section className="closing-success-summary"><div className="closing-success-saved"><span>Resumo do retrato salvo</span><small>{activeSnapshot.entries.length + activeSnapshot.investments.length} movimentações registradas</small><strong>Saldo final<b>{formatCurrencyDecimal(activeSnapshot.closingBalance)}</b></strong></div><div className="closing-success-metrics"><div><span>Saldo inicial</span><b>{formatCurrencyDecimal(activeSnapshot.openingBalance)}</b></div><div><span>Receitas ({activeSnapshot.entries.filter((line) => line.type === 'income').length})</span><b className="positive">{formatCurrencyDecimal(activeSnapshot.incomeTotal)}</b></div><div><span>Despesas ({activeSnapshot.entries.filter((line) => line.type === 'expense').length})</span><b className="negative">{formatCurrencyDecimal(activeSnapshot.expenseTotal)}</b></div><div><span>Resultado líquido</span><b className={moneyCents(activeSnapshot.netResult) < 0n ? 'negative' : 'positive'}>{moneyCents(activeSnapshot.netResult) > 0n ? '+' : ''}{formatCurrencyDecimal(activeSnapshot.netResult)}</b></div></div></section>
      <article className="closing-success-document"><span className="closing-success-document-icon"><Icon name="closing" size={18} /></span><div><strong>Fechamento_Financeiro_{activePeriod}_V{activeSnapshot.version}.pdf</strong><small>PDF independente · Protocolo #{activePeriod.replace('-', '')}-V{activeSnapshot.version}</small></div><button className="secondary-button" onClick={() => printSnapshot(activeSnapshot, activeSnapshot.version, activeRow?.closedAt, activeRow?.closedBy, true)}><span aria-hidden="true">↓</span> Baixar PDF</button></article>
      <footer className="closing-success-footer"><p><Icon name="lock" size={14} /> Competência protegida contra alterações acidentais.</p><div><button className="secondary-button" onClick={() => printSnapshot(activeSnapshot, activeSnapshot.version, activeRow?.closedAt, activeRow?.closedBy)}>Visualizar documento</button><button className="primary-button" onClick={() => setDialog(null)}>Concluir e voltar</button></div></footer>
    </section></div>}    {dialog === 'reopen' && <div className="modal-layer"><section className="confirm-dialog" role="dialog" aria-modal="true"><h2>Reabrir {activePeriod ? monthName(activePeriod) : 'competência'}?</h2><p>A versão fechada e o documento atual serão preservados. Após a edição, será necessário fechar novamente para gerar outra versão.</p><label className="form-field">Justificativa<textarea value={reopenReason} onChange={(event) => setReopenReason(event.target.value)} placeholder="Explique o motivo da reabertura" /></label><div className="dialog-actions"><button className="secondary-button" onClick={() => setDialog('review')}>Cancelar</button><button className="primary-button" disabled={!reopenReason.trim() || working} onClick={() => void reopen()}>{working ? 'Reabrindo…' : 'Confirmar reabertura'}</button></div></section></div>}
    {dialog === 'delete' && <div className="modal-layer"><section className="confirm-dialog" role="dialog" aria-modal="true"><h2>Excluir registro do fechamento?</h2><p>O registro será removido do histórico. A movimentação do Livro Caixa não será apagada.</p><div className="dialog-actions"><button className="secondary-button" onClick={() => setDialog('review')}>Cancelar</button><button className="danger-button" disabled={working} onClick={() => void removeOpen()}>Excluir registro</button></div></section></div>}

    {batchOpen && <div className="modal-layer closing-batch-layer"><section className="closing-batch-dialog" role="dialog" aria-modal="true" aria-labelledby="closing-batch-title"><header><div><span className="eyebrow">FECHAMENTO EM LOTE · ETAPA {batchStage === 'select' ? '1' : batchStage === 'preview' ? '2' : '3'}</span><h2 id="closing-batch-title">{batchStage === 'select' ? 'Selecione as competências' : batchStage === 'preview' ? 'Prévia obrigatória' : batchStage === 'confirm' ? 'Confirme os fechamentos' : 'Resultado da operação'}</h2><p>{batchStage === 'select' ? 'Escolha meses em aberto. Cada competência selecionada terá seu próprio documento.' : batchStage === 'preview' ? 'Confira cada competência. Cada uma terá seu próprio documento.' : batchStage === 'confirm' ? 'A confirmação cria um fechamento e uma versão independente para cada mês.' : 'Se houver uma falha, as competências pendentes podem ser tentadas novamente.'}</p></div><button className="icon-button" onClick={() => { if (!working) setBatchOpen(false); }} aria-label="Fechar fluxo em lote">×</button></header>{batchStage === 'select' && <><div className="closing-batch-select-tools"><label><input type="checkbox" checked={batchAvailable.length > 0 && batchAvailable.every((row) => selected.includes(row.period))} onChange={() => setSelected((current) => batchAvailable.length > 0 && batchAvailable.every((row) => current.includes(row.period)) ? current.filter((period) => !batchAvailable.some((row) => row.period === period)) : [...new Set([...current, ...batchAvailable.map((row) => row.period)])])} /> Selecionar todas as competências abertas</label><label className="closing-batch-search"><Icon name="search" size={14} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar mês" aria-label="Buscar mês para fechamento em lote" /></label><span>{selectedRows.length} selecionadas · {batchAvailable.length} disponíveis</span></div><div className="closing-batch-select-list">{batchAvailable.map((row) => <label key={row.period} className={selected.includes(row.period) ? 'selected' : ''}><input type="checkbox" checked={selected.includes(row.period)} onChange={() => toggle(row.period)} /><span><b>{monthName(row.period)}</b><small>Saldo final previsto {formatCurrencyDecimal(row.closingBalance)}</small></span><strong>{formatCurrencyDecimal(row.netResult)}</strong></label>)}</div><div className="closing-batch-tags">{selectedRows.map((row) => <button key={row.period} onClick={() => toggle(row.period)}>{monthName(row.period)} <span>×</span></button>)}</div><div className="closing-batch-total"><b>{selectedRows.length} competências</b><span>Receitas {formatCurrencyDecimal(sumMoney(selectedRows.map((item) => item.incomeTotal)))}</span><span>Despesas {formatCurrencyDecimal(sumMoney(selectedRows.map((item) => item.expenseTotal)))}</span><strong>Resultado {formatCurrencyDecimal(sumMoney(selectedRows.map((item) => item.netResult)))}</strong></div><footer className="closing-dialog-actions"><button className="secondary-button" onClick={() => setBatchOpen(false)}>Cancelar</button><button className="primary-button" disabled={!selectedRows.length || working} onClick={() => void beginBatchPreview()}>{working ? 'Preparando prévia…' : 'Conferir fechamentos'}</button></footer></>}{batchStage === 'preview' && <><div className="closing-batch-total"><b>{batchSnapshots.length} competências</b><span>Receitas {formatCurrencyDecimal(sumMoney(batchSnapshots.map((item) => item.incomeTotal)))}</span><span>Despesas {formatCurrencyDecimal(sumMoney(batchSnapshots.map((item) => item.expenseTotal)))}</span><strong>Resultado {formatCurrencyDecimal(sumMoney(batchSnapshots.map((item) => item.netResult)))}</strong></div><nav className="closing-batch-month-tabs">{batchSnapshots.map((snapshot) => <button className={batchFocus === snapshot.period ? 'active' : ''} key={snapshot.period} onClick={() => setBatchFocus(snapshot.period)}>{monthName(snapshot.period)}</button>)}</nav>{batchSnapshots.filter((snapshot) => snapshot.period === batchFocus).map((snapshot) => <article className="closing-batch-preview" key={snapshot.period}><header><h3>{monthName(snapshot.period)}</h3><button className="secondary-button compact" onClick={() => printSnapshot(snapshot)}>Visualizar documento</button></header><div>{[['Saldo inicial',snapshot.openingBalance],['Receitas',snapshot.incomeTotal],['Despesas',snapshot.expenseTotal],['Resultado líquido',snapshot.netResult],['Saldo final',snapshot.closingBalance]].map(([label,value]) => <p key={label}><span>{label}</span><b>{formatCurrencyDecimal(value)}</b></p>)}</div></article>)}<p className="closing-document-note">Será gerado um documento independente para cada competência selecionada.</p><footer className="closing-dialog-actions"><button className="secondary-button" onClick={() => setBatchStage('select')}>Voltar à seleção</button><button className="primary-button" onClick={() => setBatchStage('confirm')}>Continuar para confirmação</button></footer></>}{batchStage === 'confirm' && <><div className="closing-batch-confirm-list">{batchSnapshots.map((snapshot) => <div key={snapshot.period}><span>{monthName(snapshot.period)}</span><strong>{formatCurrencyDecimal(snapshot.netResult)}</strong><small>1 documento individual</small></div>)}</div><div className="closing-batch-total"><b>{batchSnapshots.length} competências e {batchSnapshots.length} documentos</b><span>Receitas {formatCurrencyDecimal(sumMoney(batchSnapshots.map((item) => item.incomeTotal)))}</span><span>Despesas {formatCurrencyDecimal(sumMoney(batchSnapshots.map((item) => item.expenseTotal)))}</span><strong>Resultado {formatCurrencyDecimal(sumMoney(batchSnapshots.map((item) => item.netResult)))}</strong></div><footer className="closing-dialog-actions"><button className="secondary-button" onClick={() => setBatchStage('preview')}>Voltar para revisão</button><button className="primary-button" disabled={working} onClick={() => void confirmBatch()}>{working ? 'Fechando competências…' : 'Confirmar e fechar meses'}</button></footer></>}{batchStage === 'result' && <><div className="closing-batch-result-list">{batchResults.map((result) => <div className={result.ok ? 'success' : 'failed'} key={result.period}><span>{result.ok ? 'Fechado' : 'Pendente'} · {monthName(result.period)}</span><small>{result.ok ? `Versão ${result.snapshot?.version ?? ''} registrada` : result.message}</small>{result.ok && result.snapshot && <button className="secondary-button compact" onClick={() => printSnapshot(result.snapshot!)}>Imprimir / salvar PDF</button>}</div>)}</div><footer className="closing-dialog-actions"><button className="secondary-button" onClick={() => setBatchOpen(false)}>Voltar ao histórico</button>{batchResults.some((result) => !result.ok) && <button className="primary-button" onClick={() => { setSelected(batchResults.filter((result) => !result.ok).map((result) => result.period)); setBatchStage('select'); }}>Tentar pendentes novamente</button>}</footer></>}</section></div>}
  </main>;
}
