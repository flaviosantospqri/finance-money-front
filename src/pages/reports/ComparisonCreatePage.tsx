import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Icon } from '../../components/ui/Icon';
import { MultiSelectField, type MultiSelectOption } from '../../components/ui/MultiSelectField';
import { reportsApi, type ReportOptions, type ReportResult } from '../../features/reports/reportsApi';

type Range = { start: string; end: string };
type Indicator = 'income' | 'expense' | 'result' | 'closing' | 'movements';
const indicators: { id: Indicator; label: string }[] = [
  { id: 'income', label: 'Receitas' }, { id: 'expense', label: 'Despesas' },
  { id: 'result', label: 'Resultado líquido' }, { id: 'closing', label: 'Saldo final' }, { id: 'movements', label: 'Movimentações' },
];
const types = ['Dia x Dia', 'Semana x Semana', 'Mês x Mês', 'Ano x Ano', 'Período x Período', 'Personalizada'];
const fmtDate = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString('pt-BR', { timeZone: 'UTC' });
const money = (value: string) => Number(value).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const day = (d: Date) => d.toISOString().slice(0, 10);

export function ComparisonCreatePage({ onBack }: { onBack: () => void }) {
  const now = new Date(); const today = day(now); const prevMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
  const [step, setStep] = useState(1); const [kind, setKind] = useState(types[2]);
  const [a, setA] = useState<Range>({ start: day(new Date(Date.UTC(prevMonth.getUTCFullYear(), prevMonth.getUTCMonth(), 1))), end: day(new Date(Date.UTC(prevMonth.getUTCFullYear(), prevMonth.getUTCMonth() + 1, 0))) });
  const [b, setB] = useState<Range>({ start: day(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))), end: today });
  const [options, setOptions] = useState<ReportOptions | null>(null); const [busy, setBusy] = useState(false); const [result, setResult] = useState<[ReportResult, ReportResult] | null>(null);
  const [selected, setSelected] = useState<Indicator[]>(['income', 'expense', 'result', 'closing', 'movements']); const [categories, setCategories] = useState<string[]>([]); const [accounts, setAccounts] = useState<string[] | null>(null); const [search, setSearch] = useState(''); const [name, setName] = useState('');
  useEffect(() => { reportsApi.getOptions().then(setOptions).catch(e => toast.error(e instanceof Error ? e.message : 'Falha ao carregar opções.')); }, []);
  const optionsCategories = useMemo(() => (options?.categories ?? []).filter(c => !c.parentCategoryId), [options]);
  const categoryOptions: MultiSelectOption[] = optionsCategories.map(c => ({ id: c.id, label: c.name, detail: c.nature === 'income' ? 'Receita' : 'Despesa' }));
  const accountOptions: MultiSelectOption[] = (options?.accounts ?? []).map(c => ({ id: c.id, label: c.name }));
  const daysA = Math.round((Date.parse(a.end) - Date.parse(a.start)) / 86400000) + 1; const daysB = Math.round((Date.parse(b.end) - Date.parse(b.start)) / 86400000) + 1;
  const invalid = !a.start || !a.end || !b.start || !b.end || a.start > a.end || b.start > b.end || a.start === b.start && a.end === b.end || a.end > today || b.end > today;
  const hasScope = selected.length > 0 || categories.length > 0;
  const periodChange = (which: 'a' | 'b', field: keyof Range, value: string) => (which === 'a' ? setA : setB)(r => ({ ...r, [field]: value }));
  const toggle = (id: Indicator) => setSelected(s => s.includes(id) ? s.filter(x => x !== id) : [...s, id]);
  async function compare() {
    if (busy || invalid || !hasScope) return;
    setBusy(true); setResult(null);
    try { const filters = { reportType: 'complete' as const, categoryIds: categories, accountIds: accounts ?? undefined, search };
      const values = await Promise.all([reportsApi.query({ ...filters, startDate: a.start, endDate: a.end }), reportsApi.query({ ...filters, startDate: b.start, endDate: b.end })]); setResult(values); setStep(3);
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Não foi possível gerar a comparação.'); } finally { setBusy(false); }
  }
  const value = (r: ReportResult, id: Indicator) => id === 'income' ? money(r.totals.income) : id === 'expense' ? money(r.totals.expense) : id === 'result' ? money(r.totals.result) : id === 'closing' ? money(r.totals.closingBalance) : `${r.entries.length} lançamentos`;
  return <main className="page-content report-emission-page"><button className="reports-view-all" onClick={onBack} type="button"><Icon name="chevron-left" size={14}/> Voltar para Relatórios</button><header className="report-emission-heading"><h1>{step === 3 ? (name || 'Comparação financeira') : 'Criar comparação'}</h1><p>Configure dois períodos e compare seus dados financeiros reais.</p></header>
    <section className="panel report-config-panel"><nav className="report-period-tabs" aria-label="Etapas">{['Períodos','Escopo','Revisão'].map((s,i)=><button type="button" key={s} className={step===i+1?'report-option-selected':''} onClick={()=>{if(i+1<=step)setStep(i+1)}}>{i+1}. {s}</button>)}</nav>
    {step===1&&<><h2>Quais períodos deseja comparar?</h2><div className="report-period-tabs">{types.map(t=><button type="button" className={kind===t?'report-option-selected':''} key={t} onClick={()=>setKind(t)}>{t}</button>)}</div><div className="comparison-ranges">{([['Período de referência','a'],['Período comparado','b']] as const).map(([title,key])=><section className="panel" key={key}><h3>{title}</h3>{kind==='Mês x Mês'?<><label>Data inicial<input type="date" max={today} value={key==='a'?a.start:b.start} onChange={e=>periodChange(key,'start',e.target.value)}/></label><label>Data final<input type="date" max={today} value={key==='a'?a.end:b.end} onChange={e=>periodChange(key,'end',e.target.value)}/></label></>:<><label>Data inicial<input type="date" max={today} value={key==='a'?a.start:b.start} onChange={e=>periodChange(key,'start',e.target.value)}/></label><label>Data final<input type="date" max={today} value={key==='a'?a.end:b.end} onChange={e=>periodChange(key,'end',e.target.value)}/></label></>}</section>)}</div><p className="report-validation" role="status">{invalid?'Escolha dois períodos válidos, diferentes e que terminem até hoje.':`${fmtDate(a.start)} – ${fmtDate(a.end)}  ×  ${fmtDate(b.start)} – ${fmtDate(b.end)}${daysA!==daysB?` · Os períodos têm durações diferentes (${daysA} e ${daysB} dias).`:''}`}</p><button className="primary-button" disabled={invalid} onClick={()=>setStep(2)}>Continuar para escopo <Icon name="chevron-right" size={15}/></button></>}
    {step===2&&<><h2>O que deseja comparar?</h2><div className="report-block-grid">{indicators.map(i=><label className={selected.includes(i.id)?'report-block-checked':''} key={i.id}><input type="checkbox" checked={selected.includes(i.id)} onChange={()=>toggle(i.id)}/>{i.label}</label>)}</div><div className="report-filters-grid"><MultiSelectField label="Categorias" placeholder="Buscar categoria..." options={categoryOptions} selectedIds={categories} onToggle={id=>setCategories(s=>s.includes(id)?s.filter(x=>x!==id):[...s,id])} onClear={()=>setCategories([])} emptyText="Nenhuma categoria cadastrada."/><MultiSelectField label="Contas" placeholder="Buscar conta..." options={accountOptions} selectedIds={accounts??[]} allSelected={accounts===null} allLabel="Todas as contas" onToggle={id=>setAccounts(s=>(s??[]).includes(id)?(s??[]).filter(x=>x!==id):[...(s??[]),id])} onClear={()=>setAccounts(null)} emptyText="Nenhuma conta cadastrada."/><label className="report-filter-text"><span>Estabelecimento / descrição</span><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Buscar nos lançamentos..."/></label></div>{!hasScope&&<p className="report-validation">Selecione ao menos um indicador ou categoria.</p>}<button className="secondary-button" onClick={()=>setStep(1)}>Voltar</button> <button className="primary-button" disabled={!hasScope} onClick={()=>setStep(3)}>Revisar comparação <Icon name="chevron-right" size={15}/></button></>}
    {step===3&&<><h2>Revisar e gerar</h2><label>Nome da comparação (opcional)<input value={name} onChange={e=>setName(e.target.value)} placeholder="Ex.: Janeiro x Fevereiro"/></label><p>{fmtDate(a.start)} – {fmtDate(a.end)} <b>×</b> {fmtDate(b.start)} – {fmtDate(b.end)}</p><p>{[...selected.map(i=>indicators.find(x=>x.id===i)?.label??i),...categoryOptions.filter(c=>categories.includes(c.id)).map(c=>c.label)].join(' · ')}</p><button className="secondary-button" onClick={()=>setStep(2)}>Editar escopo</button> <button className="primary-button" disabled={invalid||!hasScope||busy} onClick={compare}>{busy?'Comparando...':'Gerar comparação'}</button>{result&&<section className="panel"><h2>Indicadores comparativos</h2><div className="report-block-grid">{selected.map(id=><article className="panel" key={id}><strong>{indicators.find(i=>i.id===id)?.label}</strong><p>{value(result[0],id)} <b>→</b> {value(result[1],id)}</p>{id!=='movements'&&<small>Variação: {money((Number(id==='income'?result[1].totals.income:id==='expense'?result[1].totals.expense:id==='result'?result[1].totals.result:result[1].totals.closingBalance)-Number(id==='income'?result[0].totals.income:id==='expense'?result[0].totals.expense:id==='result'?result[0].totals.result:result[0].totals.closingBalance)).toFixed(2))}</small>}</article>)}</div>{result[0].entries.length+result[1].entries.length===0&&<p>Nenhum lançamento encontrado nos períodos.</p>}</section>}</>}
    </section></main>;
}
