import type { ReportBlock, ReportEntry, ReportFormat, ReportResult, ReportType } from './reportsApi';

const money = (value: string) => Number(value).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const date = (value: string) => new Date(`${value}T00:00:00Z`).toLocaleDateString('pt-BR', { timeZone: 'UTC' });
const direction = (entry: ReportEntry) => ({ income: 'Entrada', expense: 'Saída', transfer_credit: 'Transferência recebida', transfer_debit: 'Transferência enviada' })[entry.type];
const numberFromMoney = (value: string) => Number(value.replace(/[^\d,-]/g, '').replaceAll('.', '').replace(',', '.'));

export type ExportConfig = { type: ReportType; typeLabel: string; periodLabel: string; startDate: string; endDate: string; blocks: ReportBlock[]; format: ReportFormat; direction?: 'all' | 'income' | 'expense' };

function visibleEntries(result: ReportResult, config: ExportConfig) {
  if (!config.blocks.includes('details')) return [];
  if (config.type !== 'movement' || config.direction === 'all' || !config.direction) return result.entries;
  return result.entries.filter(row => config.direction === 'income'
    ? row.type === 'income' || row.type === 'transfer_credit'
    : row.type === 'expense' || row.type === 'transfer_debit');
}

function sections(result: ReportResult, config: ExportConfig) {
  const output: { title: string; rows: (string | number)[][] }[] = [];
  if (config.blocks.includes('income')) output.push({ title: 'Receitas', rows: [['Total de receitas', money(result.totals.income)]] });
  if (config.blocks.includes('expense')) output.push({ title: 'Despesas', rows: [['Total de despesas', money(result.totals.expense)]] });
  if (config.blocks.includes('result')) output.push({ title: 'Resultado financeiro', rows: [['Resultado líquido', money(result.totals.result)]] });
  if (config.blocks.includes('balances')) output.push({ title: 'Saldos', rows: [['Saldo inicial', money(result.totals.openingBalance)], ['Saldo final', money(result.totals.closingBalance)]] });
  if (config.blocks.includes('categories')) {
    const relevant = result.categoryTotals.filter(row => config.type === 'income' ? row.type === 'income' : config.type === 'expense' ? row.type === 'expense' : true);
    output.push({ title: 'Totais por categoria', rows: relevant.map(row => [row.category, money(row.total), row.count]) });
  }
  if (config.blocks.includes('evolution')) output.push({ title: 'Evolução mensal', rows: result.monthly.map(row => [row.period, money(row.income), money(row.expense), money(row.result), money(row.balanceMovement)]) });
  if (config.type === 'movement') {
    const rows = config.direction === 'income'
      ? result.entries.filter(row => row.type === 'income' || row.type === 'transfer_credit')
      : config.direction === 'expense'
        ? result.entries.filter(row => row.type === 'expense' || row.type === 'transfer_debit')
        : result.entries;
    const incoming = rows.filter(row => row.type === 'income' || row.type === 'transfer_credit').reduce((sum, row) => sum + Number(row.amount), 0);
    const outgoing = rows.filter(row => row.type === 'expense' || row.type === 'transfer_debit').reduce((sum, row) => sum + Number(row.amount), 0);
    output.push({ title: 'Resumo das movimentações', rows: [['Entradas no período', money(incoming.toFixed(2))], ['Saídas no período', money(outgoing.toFixed(2))], ['Saldo de entradas e saídas', money((incoming - outgoing).toFixed(2))]] });
  }
  const entries = visibleEntries(result, config);
  if (entries.length) output.push({ title: 'Detalhamento das movimentações', rows: entries.map(row => [date(row.date), row.description, direction(row), row.category ? [row.parentCategory, row.category].filter(Boolean).join(' / ') : '—', row.account, money(row.amount)]) });
  return output;
}

function csv(result: ReportResult, config: ExportConfig) {
  const lines: string[][] = [
    ['Fllatech Finance', config.typeLabel, config.periodLabel],
    ['Gerado em', new Date(result.generatedAt).toLocaleString('pt-BR')],
    [],
  ];
  for (const section of sections(result, config)) {
    lines.push([section.title]);
    if (section.title === 'Detalhamento das movimentações') lines.push(['Data', 'Descrição', 'Tipo', 'Categoria', 'Conta', 'Valor']);
    else if (section.title === 'Totais por categoria') lines.push(['Categoria', 'Total', 'Lançamentos']);
    else if (section.title === 'Evolução mensal') lines.push(['Competência', 'Receitas', 'Despesas', 'Resultado', 'Movimento de saldo']);
    else lines.push(['Indicador', 'Valor']);
    for (const row of section.rows) lines.push(row.map(String));
    lines.push([]);
  }
  const escape = (value: string) => `"${value.replaceAll('"', '""')}"`;
  const regionalValue = (value: string) => /^-?R\$\s*[\d.]+,\d{2}$/.test(value) ? value.replace(/^-?R\$\s*/, match => match.startsWith('-') ? '-' : '').replaceAll('.', '') : value;
  return `\uFEFF${lines.map(row => row.map(value => escape(regionalValue(value))).join(';')).join('\r\n')}`;
}

export async function generateReportFile(result: ReportResult, config: ExportConfig) {
  const baseName = `Fllatech_Relatorio_${config.startDate}_${config.endDate}`;
  if (config.format === 'csv') {
    const blob = new Blob([csv(result, config)], { type: 'text/csv;charset=utf-8' });
    download(blob, `${baseName}.csv`);
    return;
  }
  if (config.format === 'xlsx') {
    const ExcelJS = await import('exceljs');
    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'Fllatech Finance';
    workbook.created = new Date(result.generatedAt);
    const summary = workbook.addWorksheet('Resumo', { views: [{ state: 'frozen', ySplit: 1 }] });
    summary.columns = [{ header: 'Indicador', key: 'label', width: 30 }, { header: 'Valor', key: 'value', width: 24 }];
    summary.addRows([
      { label: 'Tipo de relatório', value: config.typeLabel }, { label: 'Período', value: config.periodLabel },
      ...(config.blocks.includes('income') ? [{ label: 'Receitas', value: Number(result.totals.income) }] : []),
      ...(config.blocks.includes('expense') ? [{ label: 'Despesas', value: Number(result.totals.expense) }] : []),
      ...(config.blocks.includes('result') ? [{ label: 'Resultado líquido', value: Number(result.totals.result) }] : []),
      ...(config.blocks.includes('balances') ? [{ label: 'Saldo inicial', value: Number(result.totals.openingBalance) }, { label: 'Saldo final', value: Number(result.totals.closingBalance) }] : []),
    ]);
    if (config.type === 'movement') {
      const movementSection = sections(result, config).find(section => section.title === 'Resumo das movimentações');
      movementSection?.rows.forEach(row => summary.addRow({ label: row[0], value: numberFromMoney(String(row[1])) }));
    }
    summary.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    summary.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF20262D' } };
    summary.getColumn(2).numFmt = 'R$ #,##0.00';
    for (const section of sections(result, config)) {
      if (section.title === 'Detalhamento das movimentações') {
        const sheet = workbook.addWorksheet('Movimentações', { views: [{ state: 'frozen', ySplit: 1 }] });
        sheet.columns = [{ header: 'Data', key: 'date', width: 14 }, { header: 'Descrição', key: 'description', width: 48 }, { header: 'Tipo', key: 'type', width: 24 }, { header: 'Categoria', key: 'category', width: 34 }, { header: 'Conta', key: 'account', width: 26 }, { header: 'Valor', key: 'amount', width: 18 }];
        for (const row of section.rows) sheet.addRow({ date: String(row[0]), description: String(row[1]), type: String(row[2]), category: String(row[3]), account: String(row[4]), amount: numberFromMoney(String(row[5])) });
        sheet.getRow(1).font = { bold: true }; sheet.getColumn(6).numFmt = 'R$ #,##0.00';
      } else if (section.title === 'Totais por categoria') {
        const sheet = workbook.addWorksheet('Categorias');
        sheet.columns = [{ header: 'Categoria', key: 'category', width: 40 }, { header: 'Total', key: 'total', width: 18 }, { header: 'Lançamentos', key: 'count', width: 18 }];
        section.rows.forEach(row => sheet.addRow({ category: row[0], total: numberFromMoney(String(row[1])), count: row[2] }));
        sheet.getRow(1).font = { bold: true }; sheet.getColumn(2).numFmt = 'R$ #,##0.00';
      } else if (section.title === 'Evolução mensal') {
        const sheet = workbook.addWorksheet('Evolução');
        sheet.columns = [{ header: 'Competência', key: 'period', width: 18 }, { header: 'Receitas', key: 'income', width: 18 }, { header: 'Despesas', key: 'expense', width: 18 }, { header: 'Resultado', key: 'result', width: 18 }, { header: 'Movimento de saldo', key: 'balance', width: 22 }];
        result.monthly.forEach(row => sheet.addRow({ period: row.period, income: Number(row.income), expense: Number(row.expense), result: Number(row.result), balance: Number(row.balanceMovement) }));
        sheet.getRow(1).font = { bold: true }; for (let column = 2; column <= 5; column++) sheet.getColumn(column).numFmt = 'R$ #,##0.00';
      }
    }
    const bytes = await workbook.xlsx.writeBuffer();
    download(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `${baseName}.xlsx`);
    return;
  }
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const left = 16; const width = 178; let y = 18;
  doc.setFont('helvetica', 'bold'); doc.setFontSize(17); doc.text('Fllatech Finance', left, y); y += 9;
  doc.setFontSize(13); doc.text(config.typeLabel, left, y); y += 7;
  doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.text(config.periodLabel, left, y); y += 7;
  doc.text(`Gerado em ${new Date(result.generatedAt).toLocaleString('pt-BR')}`, left, y); y += 7;
  doc.setDrawColor(180); doc.line(left, y, left + width, y); y += 8;
  const write = (text: string, bold = false) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal'); doc.setFontSize(bold ? 11 : 9);
    const wrapped = doc.splitTextToSize(text, width);
    if (y + wrapped.length * 4.5 > 279) { doc.addPage(); y = 18; }
    doc.text(wrapped, left, y); y += wrapped.length * 4.5 + (bold ? 3 : 1.5);
  };
  for (const section of sections(result, config)) {
    write(section.title, true);
    for (const row of section.rows) write(row.map(String).join('  ·  '));
    y += 2;
  }
  const totalPages = doc.getNumberOfPages();
  for (let page = 1; page <= totalPages; page++) { doc.setPage(page); doc.setFontSize(8); doc.setTextColor(110); doc.text(`Documento de apoio financeiro · Página ${page} de ${totalPages}`, left, 287); }
  doc.save(`${baseName}.pdf`);
}

function download(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a'); anchor.href = url; anchor.download = fileName; anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
