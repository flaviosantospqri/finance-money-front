import type { ReportBlock, ReportEntry, ReportFormat, ReportResult, ReportType } from './reportsApi';

const money = (value: string) => Number(value).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const date = (value: string) => new Date(`${value}T00:00:00Z`).toLocaleDateString('pt-BR', { timeZone: 'UTC' });
const direction = (entry: ReportEntry) => ({ income: 'Entrada', expense: 'Saída', transfer_credit: 'Transferência recebida', transfer_debit: 'Transferência enviada' })[entry.type];
const numberFromMoney = (value: string) => Number(value.replace(/[^\d,-]/g, '').replaceAll('.', '').replace(',', '.'));

export type ExportConfig = { type: ReportType; typeLabel: string; periodLabel: string; startDate: string; endDate: string; blocks: ReportBlock[]; format: ReportFormat; direction?: 'all' | 'income' | 'expense'; filters?: string[] };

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
    ...(config.filters?.length ? [['Filtros', ...config.filters]] : []),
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
      ...(config.filters?.length ? [{ label: 'Filtros', value: config.filters.join(' · ') }] : []),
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
  await generatePdf(result, config, baseName);
}

async function generatePdf(result: ReportResult, config: ExportConfig, baseName: string) {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
  const left = 14;
  const right = 196;
  const width = right - left;
  const bottom = 278;
  const palette = {
    ink: [28, 34, 41] as const,
    muted: [103, 114, 126] as const,
    border: [218, 224, 230] as const,
    light: [246, 248, 250] as const,
    lime: [190, 237, 0] as const,
    white: [255, 255, 255] as const,
    green: [0, 143, 93] as const,
    red: [190, 52, 67] as const,
  };
  const setFill = (color: readonly [number, number, number]) => doc.setFillColor(color[0], color[1], color[2]);
  const setText = (color: readonly [number, number, number]) => doc.setTextColor(color[0], color[1], color[2]);
  let y = 0;

  const pageHeading = (first: boolean) => {
    doc.setFillColor(...palette.lime);
    doc.roundedRect(left, 9, 7, 7, 1.4, 1.4, 'F');
    doc.setTextColor(...palette.ink);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text('F', left + 2.1, 14);
    doc.setFontSize(10.5);
    doc.text('Fllatech Finance', left + 10, 14);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.3);
    doc.setTextColor(...palette.muted);
    doc.text(first ? 'RELATÓRIO FINANCEIRO' : config.typeLabel.toLocaleUpperCase('pt-BR'), right, 13.5, { align: 'right' });
    doc.setDrawColor(...palette.border);
    doc.setLineWidth(.25);
    doc.line(left, 20, right, 20);
    if (!first) {
      doc.setFontSize(7.5);
      doc.setTextColor(...palette.muted);
      doc.text(`${config.periodLabel}  ·  ${date(config.startDate)} a ${date(config.endDate)}`, left, 25);
      doc.line(left, 28, right, 28);
      y = 35;
    }
  };
  const newPage = () => { doc.addPage(); pageHeading(false); };
  const ensureRoom = (height: number) => { if (y + height > bottom) newPage(); };

  pageHeading(true);
  doc.setFillColor(...palette.light);
  const filterText = `Filtros: ${(config.filters?.length ? config.filters : ['Todas as categorias e contas']).join('  ·  ')}`;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.1);
  const filterLines = doc.splitTextToSize(filterText, width - 14) as string[];
  const titlePanelHeight = 21 + Math.max(0, filterLines.length - 1) * 3.2;
  doc.roundedRect(left, 25, width, titlePanelHeight, 2.2, 2.2, 'F');
  doc.setFillColor(...palette.lime);
  doc.roundedRect(left, 25, 2, titlePanelHeight, 1, 1, 'F');
  doc.setTextColor(...palette.ink);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16.5);
  doc.text(config.typeLabel, left + 7, 34);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(...palette.muted);
  doc.setFontSize(8.3);
  doc.text(`${config.periodLabel}  ·  ${date(config.startDate)} a ${date(config.endDate)}`, left + 7, 41);
  doc.setFontSize(7.3);
  doc.text(`Emitido em ${new Date(result.generatedAt).toLocaleString('pt-BR')}`, right - 5, 35, { align: 'right' });
  doc.setFontSize(7.1);
  doc.text(filterLines, left + 7, 45, { lineHeightFactor: 1.05 });
  y = 25 + titlePanelHeight + 7;

  const metrics: { label: string; value: string; tone?: 'green' | 'red' | 'ink' }[] = [];
  if (config.type === 'movement') {
    const movementRows = result.entries;
    const incoming = movementRows.filter(row => row.type === 'income' || row.type === 'transfer_credit').reduce((sum, row) => sum + Number(row.amount), 0);
    const outgoing = movementRows.filter(row => row.type === 'expense' || row.type === 'transfer_debit').reduce((sum, row) => sum + Number(row.amount), 0);
    metrics.push({ label: 'Entradas no período', value: money(incoming.toFixed(2)), tone: 'green' }, { label: 'Saídas no período', value: money(outgoing.toFixed(2)), tone: 'red' }, { label: 'Saldo do fluxo', value: money((incoming - outgoing).toFixed(2)), tone: 'ink' });
  } else {
    if (config.blocks.includes('income')) metrics.push({ label: 'Receitas', value: money(result.totals.income), tone: 'green' });
    if (config.blocks.includes('expense')) metrics.push({ label: 'Despesas', value: money(result.totals.expense), tone: 'red' });
    if (config.blocks.includes('result')) metrics.push({ label: 'Resultado líquido', value: money(result.totals.result), tone: Number(result.totals.result) >= 0 ? 'green' : 'red' });
    if (config.blocks.includes('balances')) metrics.push({ label: 'Saldo inicial', value: money(result.totals.openingBalance) }, { label: 'Saldo final', value: money(result.totals.closingBalance), tone: 'ink' });
  }
  if (metrics.length) {
    const columns = metrics.length > 3 ? 3 : metrics.length;
    const gap = 3;
    const cardWidth = (width - gap * (columns - 1)) / columns;
    const cardHeight = 20;
    metrics.forEach((metric, index) => {
      const row = Math.floor(index / columns);
      const column = index % columns;
      const x = left + column * (cardWidth + gap);
      const cardY = y + row * (cardHeight + 3);
      setFill(metric.tone === 'ink' ? palette.ink : palette.light);
      doc.setDrawColor(...palette.border);
      doc.roundedRect(x, cardY, cardWidth, cardHeight, 1.8, 1.8, 'FD');
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.2);
      setText(metric.tone === 'ink' ? palette.white : palette.muted);
      doc.text(metric.label, x + 3, cardY + 6);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(cardWidth < 46 ? 9 : 10.5);
      const valueColor = metric.tone === 'green' ? palette.green : metric.tone === 'red' ? palette.red : metric.tone === 'ink' ? palette.lime : palette.ink;
      setText(valueColor);
      doc.text(metric.value, x + 3, cardY + 14.5);
    });
    y += Math.ceil(metrics.length / columns) * (cardHeight + 3) + 5;
  }

  const sectionHeading = (title: string, subtitle?: string) => {
    ensureRoom(12);
    doc.setFillColor(...palette.lime);
    doc.roundedRect(left, y - 3.2, 1.5, 7.2, .6, .6, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...palette.ink);
    doc.setFontSize(10.5);
    doc.text(title, left + 5, y + 1.5);
    if (subtitle) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.2);
      doc.setTextColor(...palette.muted);
      doc.text(subtitle, right, y + 1.5, { align: 'right' });
    }
    y += 8;
  };

  const drawTable = (headers: string[], rows: (string | number)[][], columnWidths: number[], numericColumns: number[] = []) => {
    const headerHeight = 7;
    const drawTableHeader = () => {
      doc.setFillColor(...palette.ink);
      doc.roundedRect(left, y, width, headerHeight, 1, 1, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.8);
      doc.setTextColor(...palette.white);
      let x = left;
      headers.forEach((header, index) => {
        const alignRight = numericColumns.includes(index);
        doc.text(header, alignRight ? x + columnWidths[index] - 2.5 : x + 2.5, y + 4.6, { align: alignRight ? 'right' : 'left' });
        x += columnWidths[index];
      });
      y += headerHeight;
    };
    drawTableHeader();
    rows.forEach((row, rowIndex) => {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.2);
      const lines = row.map((_, index) => doc.splitTextToSize(String(row[index]), columnWidths[index] - 5) as string[]);
      const lineCount = Math.max(1, ...lines.map(value => value.length));
      const rowHeight = Math.max(7.5, lineCount * 4 + 3.2);
      if (y + rowHeight > bottom) { newPage(); drawTableHeader(); }
      if (rowIndex % 2 === 0) { doc.setFillColor(...palette.light); doc.rect(left, y, width, rowHeight, 'F'); }
      doc.setDrawColor(...palette.border);
      doc.setLineWidth(.18);
      doc.line(left, y + rowHeight, right, y + rowHeight);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.2);
      doc.setTextColor(...palette.ink);
      let x = left;
      row.forEach((_, index) => {
        const cellLines = lines[index];
        const textY = y + (rowHeight - cellLines.length * 4) / 2 + 3;
        if (numericColumns.includes(index)) {
          doc.text(cellLines, x + columnWidths[index] - 2.5, textY, { align: 'right', lineHeightFactor: 1.1 });
        } else {
          doc.text(cellLines, x + 2.5, textY, { lineHeightFactor: 1.1 });
        }
        x += columnWidths[index];
      });
      y += rowHeight;
    });
    y += 5;
  };

  if (config.blocks.includes('categories')) {
    const categoryRows = result.categoryTotals
      .filter(row => config.type === 'income' ? row.type === 'income' : config.type === 'expense' ? row.type === 'expense' : true)
      .map(row => [row.category, String(row.count), money(row.total)]);
    if (categoryRows.length) {
      sectionHeading('Totais por categoria', `${categoryRows.length} categorias`);
      drawTable(['Categoria', 'Lançamentos', 'Total'], categoryRows, [106, 38, 38], [1, 2]);
    }
  }
  if (config.blocks.includes('evolution') && result.monthly.length) {
    sectionHeading('Evolução mensal', 'valores em R$');
    drawTable(['Competência', 'Receitas', 'Despesas', 'Resultado', 'Movimento'], result.monthly.map(row => [row.period, money(row.income), money(row.expense), money(row.result), money(row.balanceMovement)]), [37, 36, 36, 36, 37], [1, 2, 3, 4]);
  }
  const entries = visibleEntries(result, config);
  if (entries.length) {
    sectionHeading('Detalhamento das movimentações', `${entries.length} lançamentos`);
    const detailRows = entries.map(row => [date(row.date), row.description, direction(row), row.category ? [row.parentCategory, row.category].filter(Boolean).join(' / ') : 'Sem categoria', row.account, money(row.amount)]);
    drawTable(['Data', 'Descrição', 'Tipo', 'Categoria', 'Conta', 'Valor'], detailRows, [18, 56, 21, 37, 28, 22], [5]);
  }

  const totalPages = doc.getNumberOfPages();
  for (let page = 1; page <= totalPages; page++) {
    doc.setPage(page);
    doc.setDrawColor(...palette.border);
    doc.line(left, 283, right, 283);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(...palette.muted);
    doc.text('Documento de apoio à análise financeira. Não substitui declaração fiscal ou apuração tributária oficial.', left, 288);
    doc.text(`Página ${page} de ${totalPages}`, right, 288, { align: 'right' });
  }
  doc.save(`${baseName}.pdf`);
}

function download(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a'); anchor.href = url; anchor.download = fileName; anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
