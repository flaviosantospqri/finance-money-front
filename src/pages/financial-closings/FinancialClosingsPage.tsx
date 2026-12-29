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
function signedMoney(value: string) {
  const cents = moneyCents(value);
  return `${cents > 0n ? '+' : cents < 0n ? '−' : ''}${formatCurrencyDecimal(value)}`;
}
function safe(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character] ?? character);
}

function printSnapshot(snapshot: ClosingSnapshot, version = snapshot.version ?? 0, closedAt?: string | null, closedBy?: string | null, autoPrint = false, canDownload = false) {
  const popup = window.open('', '_blank');
  if (!popup) {
    toast.error('O navegador bloqueou a janela do documento. Permita pop-ups para visualizar ou salvar o PDF.');
    return;
  }
  const income = snapshot.entries.filter((line) => line.type === 'income');
  const expenses = snapshot.entries.filter((line) => line.type === 'expense');
  const rows = (items: typeof snapshot.entries) => items.map((item) => `<tr><td>${shortDate(item.date)}</td><td>${safe(item.description)}</td><td>${safe([item.category, item.account].filter(Boolean).join(' · ') || '—')}</td><td class="money">${formatCurrencyDecimal(item.amount)}</td></tr>`).join('') || '<tr><td colspan="4" class="empty">Nenhuma movimentação no período</td></tr>';
  const created = closedAt ?? snapshot.generatedAt;
  const documentName = `Fechamento_Financeiro_${snapshot.period}_V${version || 1}.pdf`;
  const protocol = `#F${snapshot.period.replace('-', '')}-V${version || 1}`;
  const accounts = [...new Set([...snapshot.entries.map((item) => item.account), ...snapshot.investments.map((item) => item.account)])];
  const allDates = [...snapshot.entries.map((item) => item.date), ...snapshot.investments.map((item) => item.date)].sort();
  const [year, month] = snapshot.period.split('-').map(Number);
  const rangeStart = allDates[0] ?? `${snapshot.period}-01`;
  const rangeEnd = allDates.at(-1) ?? new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
  const yieldRows = snapshot.investments.filter((item) => item.type === 'income');
  const yieldTotal = sumMoney(yieldRows.map((item) => item.amount));
  const yieldAverage = yieldRows.length ? moneyFromCents(moneyCents(yieldTotal) / BigInt(yieldRows.length)) : '0.00';
  const investmentSummary = yieldRows.length ? `<div class="investment-summary"><span>${yieldRows.length} créditos de rendimento · ${safe(yieldRows.map((item) => item.account).filter((value, index, list) => list.indexOf(value) === index).join(', '))} (média de ${formatCurrencyDecimal(yieldAverage)} por lançamento entre ${shortDate(yieldRows.map((item) => item.date).sort()[0])} e ${shortDate(yieldRows.map((item) => item.date).sort().at(-1)!)})</span><b>+ ${formatCurrencyDecimal(yieldTotal)}</b></div>` : '';
  const investmentRows = snapshot.investments.map((item) => {
    const context = [...new Set([investmentTypeLabel(item.type), item.application, item.account].filter(Boolean))].join(' · ');
    const notes = [...new Set([item.origin, item.notes].filter((value): value is string => Boolean(value && value !== item.description)))];
    return `<tr><td>${shortDate(item.date)}</td><td>${safe(item.description)}</td><td>${safe(context)}${notes.length ? `<small class="investment-notes">${notes.map(safe).join(' · ')}</small>` : ''}</td><td class="money">${formatCurrencyDecimal(item.amount)}</td></tr>`;
  }).join('');
  const netSign = moneyCents(snapshot.netResult) > 0n ? '+' : moneyCents(snapshot.netResult) < 0n ? '−' : '';
  const toolbarAction = canDownload ? '<button class="download-button" onclick="window.print()"><span aria-hidden="true">↓</span> Baixar PDF</button>' : '<span class="preview-only">Prévia · download após fechar</span>';
  const toolbarStatus = canDownload ? `<span class="page-count">Layout A4 · ${income.length + expenses.length + snapshot.investments.length} movimentações</span>` : '';
  popup.document.write(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${safe(documentName)}</title><style>
    @page{size:A4 portrait;margin:13mm 14mm;@bottom-right{content:"Página " counter(page) " de " counter(pages);font:8px Inter,Arial,sans-serif;color:#59677c}}*{box-sizing:border-box}body{margin:0;background:#101519;color:#eef2f6;font:10px/1.4 Inter,ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;-webkit-font-smoothing:antialiased}.viewer-bar{position:sticky;z-index:5;top:0;min-height:42px;display:flex;align-items:center;gap:14px;padding:0 16px;border-bottom:1px solid #252d35;background:#11171c}.back-button{display:flex;align-items:center;gap:5px;padding:5px 0;border:0;color:#d2d9e0;background:transparent;font:inherit;font-size:11px;cursor:pointer}.viewer-file{min-width:0;display:flex;align-items:center;gap:8px;color:#ecf1f5;font-size:11px;font-weight:650}.viewer-file strong{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.official-badge,.closed-badge{padding:3px 7px;border-radius:99px;color:#48d889;background:#0d3425;font-size:9px;font-weight:700;white-space:nowrap}.page-count{margin-left:auto;color:#9ca8b3;font-size:10px;white-space:nowrap}.download-button{min-height:30px;display:flex;align-items:center;gap:6px;padding:0 12px;border:0;border-radius:7px;color:#111a06;background:#c5f000;font:600 11px Inter,ui-sans-serif,system-ui,sans-serif;cursor:pointer;white-space:nowrap}.preview-only{margin-left:auto;color:#98a4ae;font-size:10px}.viewer-stage{min-height:calc(100vh - 42px);display:flex;justify-content:center;align-items:flex-start;padding:20px;background:#101519}.document-page{width:min(540px,100%);min-height:764px;padding:21px 22px 18px;border:1px solid #d0d7e5;border-radius:6px;color:#121b2a;background:#edf1ff;box-shadow:0 8px 28px #0005}.document-header{display:flex;justify-content:space-between;gap:18px;padding-bottom:10px;border-bottom:1px solid #8792a1}.document-kicker{font-size:8px;letter-spacing:.25px}.document-header h1{margin:3px 0 2px;font-size:17px;font-weight:650;line-height:1.2}.document-subtitle{margin:0;color:#58667a;font-size:8px}.document-meta{text-align:right;font-size:8px}.document-meta > span{display:block;color:#526176}.document-meta .closed-badge{display:inline-block;margin-top:5px;color:#40a967;background:#d6f8df}.doc-section{margin-top:13px}.doc-section-title{display:flex;align-items:center;justify-content:space-between;gap:12px;margin:0 0 5px;font-size:10px;font-weight:700}.doc-section-title small{color:#56647a;font-size:8px;font-weight:500;white-space:nowrap}.doc-summary{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:5px}.doc-summary-card{min-width:0;padding:7px;border:1px solid #aeb7c5;border-radius:6px;background:#f4f6ff}.doc-summary-card span{display:block;margin-bottom:4px;color:#344259;font-size:7px}.doc-summary-card b{display:block;overflow:hidden;color:#172235;font-size:10px;font-variant-numeric:tabular-nums;text-overflow:ellipsis;white-space:nowrap}.doc-summary-card .plus{color:#00a85a}.doc-summary-card .minus{color:#e04450}.doc-summary-card.final{border-color:#11171c;background:#11171c}.doc-summary-card.final span{color:#ccd4df}.doc-summary-card.final b{color:#c5f000}.doc-table{width:100%;border:1px solid #778394;border-collapse:collapse;table-layout:fixed;color:#182338;font-size:8px}.doc-table th,.doc-table td{padding:4px 6px;border-bottom:1px solid #c3cad5;text-align:left;vertical-align:top;overflow-wrap:anywhere}.doc-table th{background:#dce2ee;font-size:7px;font-weight:650}.doc-table td:first-child,.doc-table th:first-child{width:62px;white-space:nowrap}.doc-table td:last-child,.doc-table th:last-child{width:65px}.doc-table .money{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}.doc-table .empty{text-align:center;color:#647186}.investment-notes{display:block;margin-top:3px;color:#58667a;font-size:7px}.doc-subtotal{color:#4f5d73;font-size:8px;font-weight:500;white-space:nowrap}.investment-summary{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px;border:1px solid #aeb7c5;border-radius:6px;background:#f4f6ff;font-size:8px}.investment-summary b{color:#00a85a;font-size:10px;white-space:nowrap}.document-footer{display:flex;justify-content:space-between;gap:10px;margin-top:14px;padding-top:8px;border-top:1px solid #8792a1;color:#59677c;font-size:7px}.document-footer span:last-child{white-space:nowrap}@media screen and (max-width:620px){.viewer-bar{gap:8px;padding:6px 10px;flex-wrap:wrap}.viewer-file{flex:1}.page-count{display:none}.download-button{min-height:28px;padding-inline:9px}.viewer-stage{padding:10px}.document-page{min-height:0;padding:16px 13px}.document-header{gap:8px}.document-header h1{font-size:15px}.doc-summary{grid-template-columns:repeat(2,minmax(0,1fr))}.doc-summary-card.final{grid-column:span 2}.doc-table{font-size:7px}.doc-table th,.doc-table td{padding:4px 3px}.doc-table td:first-child,.doc-table th:first-child{width:55px}.doc-table td:last-child,.doc-table th:last-child{width:54px}.investment-summary{align-items:flex-start;flex-direction:column}.document-footer{flex-wrap:wrap}}@media screen and (min-width:760px) and (max-width:1199px){.document-page{zoom:1.2}}@media screen and (min-width:1200px){.document-page{zoom:1.5}}@media print{body{background:#fff;color:#111;-webkit-print-color-adjust:exact;print-color-adjust:exact}.viewer-bar{display:none}.viewer-stage{display:block;min-height:0;padding:0;background:#fff}.document-page{width:auto;min-height:0;margin:0;padding:0;border:0;border-radius:0;box-shadow:none;zoom:1}.document-header{break-inside:avoid;page-break-inside:avoid}.doc-section{break-inside:auto;page-break-inside:auto}.doc-section-title{break-after:avoid;page-break-after:avoid}.doc-table thead{display:table-header-group}.doc-table tfoot{display:table-footer-group}.doc-table tr,.investment-summary{break-inside:avoid;page-break-inside:avoid}.document-footer{break-inside:avoid}}
  </style></head><body><nav class="viewer-bar"><button class="back-button" onclick="window.close()">‹ Voltar</button><div class="viewer-file"><strong>${safe(documentName)}</strong>${canDownload ? '<span class="official-badge">Retrato oficial</span>' : ''}</div>${toolbarStatus}${toolbarAction}</nav><div class="viewer-stage"><main class="document-page">
  <header class="document-header"><div><span class="document-kicker">FINANCEIRO · DEMONSTRATIVO DE FECHAMENTO</span><h1>Competência ${safe(monthName(snapshot.period))}</h1><p class="document-subtitle">Período de apuração: ${shortDate(rangeStart)} a ${shortDate(rangeEnd)} · ${safe(accounts.join(' & ') || 'Sem conta vinculada')}</p></div><div class="document-meta" aria-label="Responsável pelo fechamento: ${safe(closedBy ?? snapshot.responsible ?? 'Não informado')}"><span>Protocolo ${safe(protocol)}</span><span>Emitido em ${safe(new Date(created).toLocaleString('pt-BR'))}</span>${canDownload ? '<span class="closed-badge">Competência fechada</span>' : '<span class="closed-badge">Prévia do fechamento</span>'}</div></header>
  <section class="doc-section"><h2 class="doc-section-title">1. Resumo da conciliação</h2><div class="doc-summary"><div class="doc-summary-card"><span>Saldo inicial</span><b>${formatCurrencyDecimal(snapshot.openingBalance)}</b></div><div class="doc-summary-card"><span>Receitas (${income.length})</span><b class="plus">+ ${formatCurrencyDecimal(snapshot.incomeTotal)}</b></div><div class="doc-summary-card"><span>Despesas (${expenses.length})</span><b class="minus">− ${formatCurrencyDecimal(snapshot.expenseTotal)}</b></div><div class="doc-summary-card"><span>Resultado líquido</span><b class="${moneyCents(snapshot.netResult) < 0n ? 'minus' : 'plus'}">${netSign} ${formatCurrencyDecimal(snapshot.netResult)}</b></div><div class="doc-summary-card final"><span>Saldo final</span><b>${formatCurrencyDecimal(snapshot.closingBalance)}</b></div></div></section>
  <section class="doc-section"><h2 class="doc-section-title"><span>2. Receitas (${income.length} lançamentos)</span><small class="doc-subtotal">Subtotal: ${formatCurrencyDecimal(snapshot.incomeTotal)}</small></h2><table class="doc-table"><thead><tr><th>Data</th><th>Descrição</th><th>Categoria / Conta</th><th class="money">Valor</th></tr></thead><tbody>${rows(income)}</tbody></table></section>
  <section class="doc-section"><h2 class="doc-section-title"><span>3. Despesas (${expenses.length} lançamentos)</span><small class="doc-subtotal">Subtotal: ${formatCurrencyDecimal(snapshot.expenseTotal)}</small></h2><table class="doc-table"><thead><tr><th>Data</th><th>Descrição</th><th>Categoria / Conta</th><th class="money">Valor</th></tr></thead><tbody>${rows(expenses)}</tbody></table></section>
  <section class="doc-section"><h2 class="doc-section-title"><span>4. Investimentos (${snapshot.investments.length} movimentações)</span>${yieldRows.length ? `<small class="doc-subtotal">Rendimento acumulado: + ${formatCurrencyDecimal(yieldTotal)}</small>` : ''}</h2>${investmentSummary}<table class="doc-table investment-table"><thead><tr><th>Data</th><th>Movimentação</th><th>Tipo / Aplicação / Conta</th><th class="money">Valor</th></tr></thead><tbody>${investmentRows}</tbody></table></section>
  <footer class="document-footer"><span>Documento independente gerado a partir do retrato imutável da competência ${safe(monthName(snapshot.period))}.</span><span>Fllatech Finance</span></footer>
  </main></div></body></html>`);
  popup.document.close();
  if (autoPrint && canDownload) window.setTimeout(() => { popup.focus(); popup.print(); }, 250);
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
  const [batchStage, setBatchStage] = useState<'select' | 'preview' | 'result'>('select');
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
  const batchIncomeEntries = batchSnapshots.flatMap((snapshot) => snapshot.entries.filter((line) => line.type === 'income'));
  const batchExpenseEntries = batchSnapshots.flatMap((snapshot) => snapshot.entries.filter((line) => line.type === 'expense'));
  const batchInvestments = batchSnapshots.flatMap((snapshot) => snapshot.investments);
  const batchInvestmentIncome = batchInvestments.filter((item) => item.type === 'income');
  const batchInvestmentYield = sumMoney(batchInvestmentIncome.map((item) => item.amount));
  const batchLastSnapshot = batchSnapshots.at(-1);
  const previewItems: ClosingPreviewItem[] = !activeSnapshot ? [] : previewTab === 'investment'
    ? activeSnapshot.investments.map((item, index) => ({ id: `${item.date}-${index}`, date: item.date, description: item.description, detail: [...new Set([investmentTypeLabel(item.type), item.application, item.account, item.origin, item.notes].filter((value): value is string => Boolean(value)))].join(' · '), amount: item.amount }))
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
      <div className="closing-preview-controls"><div className="closing-preview-tabs" role="tablist" aria-label="Categorias do fechamento">{([{ id: 'income', label: 'Receitas', count: activeSnapshot.entries.filter((line) => line.type === 'income').length },{ id: 'expense', label: 'Despesas', count: activeSnapshot.entries.filter((line) => line.type === 'expense').length },{ id: 'investment', label: 'Investimentos', count: activeSnapshot.investments.length }] as const).map((tab) => <button key={tab.id} id={`closing-tab-${tab.id}`} role="tab" aria-selected={previewTab === tab.id} aria-controls="closing-preview-panel" className={`closing-preview-tab-${tab.id} ${previewTab === tab.id ? 'active' : ''}`} onClick={() => setPreviewTab(tab.id)}><Icon name={tab.id === 'income' ? 'arrow-down' : tab.id === 'expense' ? 'arrow-up' : 'trend'} size={15} /><span>{tab.label}</span><b>{tab.count}</b></button>)}</div><label className="closing-preview-search"><Icon name="search" size={15} /><input value={previewSearch} onChange={(event) => setPreviewSearch(event.target.value)} placeholder="Filtrar lançamentos…" aria-label="Filtrar lançamentos da categoria" /></label></div>
      <section className="closing-preview-panel" id="closing-preview-panel" role="tabpanel" aria-labelledby={`closing-tab-${previewTab}`}><div className="closing-preview-list-heading"><span>{visiblePreviewItems.length} {previewTab === 'investment' ? 'movimentações' : 'lançamentos'} nesta categoria</span><strong>Total: {formatCurrencyDecimal(previewTotal)}</strong></div>{visiblePreviewItems.length ? <div className="closing-preview-list">{visiblePreviewItems.map((item) => <article key={item.id}><time>{shortDate(item.date)}</time><div><strong>{item.description}</strong><small>{item.detail}</small></div><b>{formatCurrencyDecimal(item.amount)}</b></article>)}</div> : <div className="closing-preview-empty">{previewSearch ? 'Nenhum lançamento corresponde ao filtro.' : `Não há ${previewTab === 'investment' ? 'movimentações' : 'lançamentos'} nesta categoria.`}</div>}</section>
      <footer className="closing-dialog-actions closing-preview-actions"><p><Icon name="book" size={15} /><span>O documento guarda um retrato independente dos dados no momento do fechamento.</span></p><div>{activeSnapshot.status === 'open' ? <><button className="secondary-button" onClick={() => onEditMonth(activePeriod)}>Editar lançamentos</button><button className="secondary-button" onClick={() => printSnapshot(activeSnapshot)}>Visualizar documento</button><button className="primary-button" disabled={working} onClick={async () => { setWorking(true); const result = await closeOne(activePeriod); if (result.ok) { toast.success(`${monthName(activePeriod)} fechada. Versão e documento registrados.`); setDialog('success'); } else toast.error(result.message); setWorking(false); }}>{working ? 'Fechando…' : 'Confirmar fechamento'}</button></> : <><button className="secondary-button" onClick={() => printSnapshot(activeSnapshot, activeSnapshot.version, activeRow?.closedAt, activeRow?.closedBy, false, true)}>Visualizar documento</button><button className="secondary-button" onClick={() => { setDialog('reopen'); setReopenReason(''); }}>Reabrir fechamento</button></>}{activeSnapshot.status === 'open' && activeRow?.version ? <button className="danger-button" onClick={() => setDialog('delete')}>Excluir registro</button> : null}</div></footer>
      {versions.length > 0 && <details className="closing-versions"><summary>Versões anteriores ({versions.length})</summary>{versions.map((version) => <div key={version.version}><span>Versão {version.version} · {shortDate(version.closedAt)} · {version.closedBy}</span><button className="secondary-button compact" onClick={() => printSnapshot(version.snapshot, version.version, version.closedAt, version.closedBy, false, true)}>Ver PDF</button></div>)}</details>}
    </section></div>}    {dialog === 'success' && activeSnapshot && activePeriod && <div className="modal-layer closing-success-layer"><section className="closing-success-dialog" role="dialog" aria-modal="true" aria-labelledby="closing-success-title"><header><div className="closing-success-check"><Icon name="check" size={18} /></div><div className="closing-success-heading"><div><h2 id="closing-success-title">Fechamento emitido com sucesso</h2><span className="closing-success-badge">Competência fechada</span></div><p>{monthName(activePeriod)} · Retrato financeiro registrado em {shortDate(activeRow?.closedAt ?? activeSnapshot.generatedAt)} às {new Date(activeRow?.closedAt ?? activeSnapshot.generatedAt).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'})}</p></div><button className="icon-button" onClick={() => setDialog(null)} aria-label="Fechar">×</button></header>
      <section className="closing-success-summary"><div className="closing-success-saved"><span>Resumo do retrato salvo</span><small>{activeSnapshot.entries.length + activeSnapshot.investments.length} movimentações registradas</small><strong>Saldo final<b>{formatCurrencyDecimal(activeSnapshot.closingBalance)}</b></strong></div><div className="closing-success-metrics"><div><span>Saldo inicial</span><b>{formatCurrencyDecimal(activeSnapshot.openingBalance)}</b></div><div><span>Receitas ({activeSnapshot.entries.filter((line) => line.type === 'income').length})</span><b className="positive">{formatCurrencyDecimal(activeSnapshot.incomeTotal)}</b></div><div><span>Despesas ({activeSnapshot.entries.filter((line) => line.type === 'expense').length})</span><b className="negative">{formatCurrencyDecimal(activeSnapshot.expenseTotal)}</b></div><div><span>Resultado líquido</span><b className={moneyCents(activeSnapshot.netResult) < 0n ? 'negative' : 'positive'}>{moneyCents(activeSnapshot.netResult) > 0n ? '+' : ''}{formatCurrencyDecimal(activeSnapshot.netResult)}</b></div></div></section>
      <article className="closing-success-document"><span className="closing-success-document-icon"><Icon name="closing" size={18} /></span><div><strong>Fechamento_Financeiro_{activePeriod}_V{activeSnapshot.version}.pdf</strong><small>PDF independente · Protocolo #F{activePeriod.replace('-', '')}-V{activeSnapshot.version}</small></div><button className="secondary-button" onClick={() => printSnapshot(activeSnapshot, activeSnapshot.version, activeRow?.closedAt, activeRow?.closedBy, true, true)}><span aria-hidden="true">↓</span> Baixar PDF</button></article>
      <footer className="closing-success-footer"><p><Icon name="lock" size={14} /> Competência protegida contra alterações acidentais.</p><div><button className="secondary-button" onClick={() => printSnapshot(activeSnapshot, activeSnapshot.version, activeRow?.closedAt, activeRow?.closedBy, false, true)}>Visualizar documento</button><button className="primary-button" onClick={() => setDialog(null)}>Concluir e voltar</button></div></footer>
    </section></div>}    {dialog === 'reopen' && <div className="modal-layer"><section className="confirm-dialog" role="dialog" aria-modal="true"><h2>Reabrir {activePeriod ? monthName(activePeriod) : 'competência'}?</h2><p>A versão fechada e o documento atual serão preservados. Após a edição, será necessário fechar novamente para gerar outra versão.</p><label className="form-field">Justificativa<textarea value={reopenReason} onChange={(event) => setReopenReason(event.target.value)} placeholder="Explique o motivo da reabertura" /></label><div className="dialog-actions"><button className="secondary-button" onClick={() => setDialog('review')}>Cancelar</button><button className="primary-button" disabled={!reopenReason.trim() || working} onClick={() => void reopen()}>{working ? 'Reabrindo…' : 'Confirmar reabertura'}</button></div></section></div>}
    {dialog === 'delete' && <div className="modal-layer"><section className="confirm-dialog" role="dialog" aria-modal="true"><h2>Excluir registro do fechamento?</h2><p>O registro será removido do histórico. A movimentação do Livro Caixa não será apagada.</p><div className="dialog-actions"><button className="secondary-button" onClick={() => setDialog('review')}>Cancelar</button><button className="danger-button" disabled={working} onClick={() => void removeOpen()}>Excluir registro</button></div></section></div>}

    {batchOpen && <div className="modal-layer closing-batch-layer"><section className="closing-batch-dialog closing-batch-redesigned" role="dialog" aria-modal="true" aria-labelledby="closing-batch-title">
      <header className="closing-batch-heading"><div><span className="closing-batch-step">Etapa {batchStage === 'select' ? '1 de 2' : batchStage === 'preview' ? '2 de 2' : 'Concluído'}</span><h2 id="closing-batch-title">{batchStage === 'select' ? 'Selecione as competências' : batchStage === 'preview' ? 'Confira os fechamentos selecionados' : 'Fechamento em lote concluído'}</h2><p>{batchStage === 'select' ? 'Escolha meses em aberto. Cada competência selecionada terá seu próprio documento PDF independente.' : batchStage === 'preview' ? `${batchSnapshots.length} competências prontas para emissão · Cada mês gera um documento PDF independente.` : 'Confira o resultado de cada competência e abra os documentos emitidos.'}</p></div><button className="icon-button" onClick={() => { if (!working) setBatchOpen(false); }} aria-label="Fechar fluxo em lote">×</button></header>
      {batchStage === 'select' && <><div className="closing-batch-select-tools redesigned"><label className="closing-batch-select-all"><input type="checkbox" checked={batchAvailable.length > 0 && batchAvailable.every((row) => selected.includes(row.period))} onChange={() => setSelected((current) => batchAvailable.length > 0 && batchAvailable.every((row) => current.includes(row.period)) ? current.filter((period) => !batchAvailable.some((row) => row.period === period)) : [...new Set([...current, ...batchAvailable.map((row) => row.period)])])} /><span>{batchAvailable.length > 0 && batchAvailable.every((row) => selected.includes(row.period)) ? '✓' : '−'}</span>Selecionar todas as competências abertas</label><label className="closing-batch-search"><Icon name="search" size={15} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar competência…" aria-label="Buscar competência para fechamento em lote" /></label><strong>{selectedRows.length} selecionadas · {batchAvailable.length} disponíveis</strong></div>
        <div className="closing-batch-select-list redesigned">{batchAvailable.map((row) => { const isSelected = selected.includes(row.period); const cents = moneyCents(row.netResult); return <label key={row.period} className={isSelected ? 'selected' : ''}><input type="checkbox" checked={isSelected} onChange={() => toggle(row.period)} /><span className="closing-batch-card-check">{isSelected ? <Icon name="check" size={13} /> : null}</span><span className="closing-batch-card-main"><b>{monthName(row.period)}</b><small>Saldo final previsto {formatCurrencyDecimal(row.closingBalance)}</small></span><strong className={cents < 0n ? 'negative' : 'positive'}>{signedMoney(row.netResult)}</strong></label>; })}</div>
        <div className="closing-batch-total redesigned"><strong>{selectedRows.length} competências</strong><span>Receitas <b className="positive">{formatCurrencyDecimal(sumMoney(selectedRows.map((item) => item.incomeTotal)))}</b></span><span>Despesas <b className="negative">{formatCurrencyDecimal(sumMoney(selectedRows.map((item) => item.expenseTotal)))}</b></span><span>Resultado acumulado <b className={moneyCents(sumMoney(selectedRows.map((item) => item.netResult))) < 0n ? 'negative' : 'positive'}>{signedMoney(sumMoney(selectedRows.map((item) => item.netResult)))}</b></span></div>
        <footer className="closing-batch-footer"><p><Icon name="book" size={15} /> Na próxima etapa você poderá revisar cada mês antes da emissão definitiva.</p><div><button className="secondary-button" onClick={() => setBatchOpen(false)}>Cancelar</button><button className="primary-button" disabled={!selectedRows.length || working} onClick={() => void beginBatchPreview()}>{working ? 'Preparando prévia…' : <>Conferir fechamentos ({selectedRows.length}) <Icon name="chevron-right" size={15} /></>}</button></div></footer>
      </>}
      {batchStage === 'preview' && <><div className="closing-batch-overview"><article><span>Lote</span><strong>{batchSnapshots.length} meses</strong></article><article><span>Total Receitas</span><strong className="positive">{formatCurrencyDecimal(sumMoney(batchSnapshots.map((item) => item.incomeTotal)))}</strong></article><article><span>Total Despesas</span><strong className="negative">{formatCurrencyDecimal(sumMoney(batchSnapshots.map((item) => item.expenseTotal)))}</strong></article><article><span>Resultado lote</span><strong className={moneyCents(sumMoney(batchSnapshots.map((item) => item.netResult))) < 0n ? 'negative' : 'positive'}>{signedMoney(sumMoney(batchSnapshots.map((item) => item.netResult)))}</strong></article><article><span>Saldo final ({batchLastSnapshot ? monthName(batchLastSnapshot.period).split(' ')[0] : '—'})</span><strong>{batchLastSnapshot ? formatCurrencyDecimal(batchLastSnapshot.closingBalance) : '—'}</strong></article></div>
        <nav className="closing-batch-month-tabs redesigned" aria-label="Competências selecionadas">{batchSnapshots.map((snapshot) => <button className={batchFocus === snapshot.period ? 'active' : ''} key={snapshot.period} onClick={() => setBatchFocus(snapshot.period)}><span>{monthName(snapshot.period)}</span><b className={moneyCents(snapshot.netResult) < 0n ? 'negative' : 'positive'}>{signedMoney(snapshot.netResult)}</b></button>)}<button className="closing-batch-pdf-preview" onClick={() => batchSnapshots.filter((snapshot) => snapshot.period === batchFocus).forEach((snapshot) => printSnapshot(snapshot))}><Icon name="book" size={14} /> Prévia do PDF</button></nav>
        {batchSnapshots.filter((snapshot) => snapshot.period === batchFocus).map((snapshot) => <article className="closing-batch-detail" key={snapshot.period}><div className="closing-batch-month-summary">{[['Saldo inicial',snapshot.openingBalance],['Receitas',snapshot.incomeTotal],['Despesas',snapshot.expenseTotal],['Saldo final previsto',snapshot.closingBalance]].map(([label,value],index) => <div key={label}><span>{label}{index === 1 ? ` (${snapshot.entries.filter((line) => line.type === 'income').length})` : index === 2 ? ` (${snapshot.entries.filter((line) => line.type === 'expense').length})` : ''}</span><strong className={index === 1 ? 'positive' : index === 2 ? 'negative' : ''}>{index === 1 ? '+ ' : index === 2 ? '− ' : ''}{formatCurrencyDecimal(value)}</strong></div>)}</div><div className="closing-batch-consolidated"><article><Icon name="arrow-down" size={16} /><div><strong>Receitas consolidadas ({batchIncomeEntries.length} entradas)</strong><small>{[...new Set(batchIncomeEntries.map((line) => line.category).filter((value): value is string => Boolean(value)))].join(', ') || 'Sem categoria informada'}</small></div><b className="positive">{formatCurrencyDecimal(sumMoney(batchSnapshots.map((item) => item.incomeTotal)))}</b></article><article><Icon name="arrow-up" size={16} /><div><strong>Despesas consolidadas ({batchExpenseEntries.length} saídas)</strong><small>{[...new Set(batchExpenseEntries.map((line) => line.category).filter((value): value is string => Boolean(value)))].join(', ') || 'Sem categoria informada'}</small></div><b className="negative">{formatCurrencyDecimal(sumMoney(batchSnapshots.map((item) => item.expenseTotal)))}</b></article><article><Icon name="trend" size={16} /><div><strong>Investimentos ({batchInvestments.length} movimentações)</strong><small>{batchInvestmentIncome.length ? `Rendimentos acumulados · Média ${formatCurrencyDecimal(moneyFromCents(moneyCents(batchInvestmentYield) / BigInt(batchInvestmentIncome.length)))}/dia` : 'Aportes, resgates e rendimentos da competência'}</small></div><b>{batchInvestmentIncome.length ? `+${formatCurrencyDecimal(batchInvestmentYield)}` : formatCurrencyDecimal(sumMoney(batchInvestments.map((item) => item.amount)))}</b></article></div></article>)}
        <footer className="closing-batch-footer preview"><button className="batch-back-button" onClick={() => setBatchStage('select')}><Icon name="chevron-left" size={15} /> Voltar para seleção</button><button className="primary-button" disabled={working} onClick={() => void confirmBatch()}>{working ? 'Emitindo fechamentos…' : <><Icon name="check" size={15} /> Emitir {batchSnapshots.length} fechamentos</>}</button></footer>
      </>}
      {batchStage === 'result' && <><div className="closing-batch-result-list redesigned">{batchResults.map((result) => <article className={result.ok ? 'success' : 'failed'} key={result.period}><span className="closing-batch-result-icon">{result.ok ? <Icon name="check" size={15} /> : '!'}</span><div><strong>{result.ok ? 'Fechamento emitido' : 'Fechamento pendente'} · {monthName(result.period)}</strong><small>{result.ok ? `Versão ${result.snapshot?.version ?? ''} registrada` : result.message}</small></div>{result.ok && result.snapshot && <button className="secondary-button compact" onClick={() => printSnapshot(result.snapshot!, result.snapshot!.version, result.snapshot!.generatedAt, result.snapshot!.responsible, false, true)}>Baixar PDF</button>}</article>)}</div><footer className="closing-batch-footer preview"><span /><button className="primary-button" onClick={() => setBatchOpen(false)}>Concluir e voltar</button></footer></>}
    </section></div>}  </main>;
}
