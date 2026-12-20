// Planilha Excel bonita (ExcelJS, hospedado no próprio site: js/vendor). Carrega só quando o usuário pede.
const NAVY = 'FF101C33', AMBAR = 'FFFBB726', ZEBRA = 'FFF3F6FC', LINHA = 'FFD9E0EE', TXT = 'FF1B2740', VERDE = 'FF14935F', VERM = 'FFD63C4C';
const FMT = { money: '"R$" #,##0.00;[Red]-"R$" #,##0.00', pct: '0.00"%"', date: 'dd/mm/yyyy', int: '0' };

function carregarLib() {
  if (window.ExcelJS) return Promise.resolve();
  return new Promise((ok, no) => {
    const s = document.createElement('script'); s.src = '/js/vendor/exceljs.min.js';
    s.onload = ok; s.onerror = () => no(new Error('Não foi possível carregar o gerador de planilhas')); document.head.appendChild(s);
  });
}
const data = v => { if (!v) return null; const [y, m, d] = String(v).split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };
const col = n => { let s = ''; for (n++; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + (n - 1) % 26) + s; return s; };
const borda = { style: 'thin', color: { argb: LINHA } };

function banner(ws, titulo, sub, largura) {
  ws.mergeCells(1, 1, 1, largura); ws.mergeCells(2, 1, 2, largura);
  const a = ws.getCell(1, 1), b = ws.getCell(2, 1);
  a.value = titulo; a.font = { name: 'Calibri', size: 18, bold: true, color: { argb: AMBAR } };
  b.value = sub; b.font = { name: 'Calibri', size: 10, color: { argb: 'FFB9C4DC' } };
  for (let c = 1; c <= largura; c++) { ws.getCell(1, c).fill = ws.getCell(2, c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY } }; }
  a.alignment = { vertical: 'middle', indent: 1 }; b.alignment = { vertical: 'top', indent: 1 };
  ws.getRow(1).height = 34; ws.getRow(2).height = 20;
}

// aba: { nome, titulo, cols: [{ h, w, f, sinal }], rows: [[...]], total: { rotulo, cols: [idx] } }
function tabela(wb, a, sub) {
  const ws = wb.addWorksheet(a.nome.slice(0, 31), { views: [{ state: 'frozen', ySplit: 4, showGridLines: false }], properties: { tabColor: { argb: AMBAR } } });
  const n = a.cols.length;
  banner(ws, a.titulo, sub, n);
  ws.getRow(3).height = 8;
  const hr = ws.getRow(4); hr.height = 26;
  a.cols.forEach((c, i) => {
    ws.getColumn(i + 1).width = c.w || 16;
    const cell = hr.getCell(i + 1); cell.value = c.h;
    cell.font = { name: 'Calibri', bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY } };
    cell.alignment = { vertical: 'middle', horizontal: c.f ? 'right' : 'left', indent: 1 };
  });
  a.rows.forEach((r, k) => {
    const row = ws.getRow(5 + k); row.height = 21;
    a.cols.forEach((c, i) => {
      const cell = row.getCell(i + 1); let v = r[i];
      if (c.f === 'date') v = data(v);
      cell.value = v === '' || v === undefined ? null : v;
      if (FMT[c.f]) cell.numFmt = FMT[c.f];
      const cor = c.sinal && typeof v === 'number' ? (v > 0 ? VERDE : v < 0 ? VERM : TXT) : TXT;
      cell.font = { name: 'Calibri', color: { argb: cor }, bold: !!c.sinal };
      cell.alignment = { vertical: 'middle', horizontal: c.f && c.f !== 'date' ? 'right' : 'left', indent: 1 };
      cell.border = { bottom: borda };
      if (k % 2) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: ZEBRA } };
    });
  });
  const fim = 4 + a.rows.length;
  if (a.rows.length) ws.autoFilter = { from: { row: 4, column: 1 }, to: { row: fim, column: n } };
  if (a.total && a.rows.length) {
    const tr = ws.getRow(fim + 1); tr.height = 24;
    for (let i = 0; i < n; i++) {
      const cell = tr.getCell(i + 1); cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFF1CF' } };
      cell.font = { name: 'Calibri', bold: true, color: { argb: NAVY } }; cell.alignment = { vertical: 'middle', horizontal: i ? 'right' : 'left', indent: 1 };
      if (i === 0) cell.value = a.total.rotulo || 'Total';
      if (a.total.cols.includes(i)) { const L = col(i); cell.value = { formula: `SUBTOTAL(109,${L}5:${L}${fim})`, result: a.rows.reduce((s, r) => s + (Number(r[i]) || 0), 0) }; cell.numFmt = FMT[a.cols[i].f] || FMT.money; }
    }
  }
  if (!a.rows.length) { ws.mergeCells(5, 1, 5, n); const c = ws.getCell(5, 1); c.value = 'Nada por aqui ainda.'; c.font = { italic: true, color: { argb: 'FF7A87A3' } }; c.alignment = { horizontal: 'center', vertical: 'middle' }; ws.getRow(5).height = 28; }
  ws.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, margins: { left: .4, right: .4, top: .5, bottom: .5, header: .2, footer: .2 } };
  return ws;
}

function resumo(wb, d) {
  const ws = wb.addWorksheet('Resumo', { views: [{ showGridLines: false }], properties: { tabColor: { argb: 'FFF4511E' } } });
  ws.columns = [{ width: 3 }, { width: 34 }, { width: 22 }, { width: 3 }];
  banner(ws, 'GVC Capital', d.sub, 4);
  ws.getRow(3).height = 10;
  d.resumo.forEach((r, i) => {
    const row = ws.getRow(4 + i); row.height = r.grande ? 36 : 26;
    const a = row.getCell(2), b = row.getCell(3);
    a.value = r.k; b.value = r.v; if (FMT[r.f]) b.numFmt = FMT[r.f];
    a.font = { name: 'Calibri', size: r.grande ? 13 : 11, color: { argb: TXT } };
    b.font = { name: 'Calibri', size: r.grande ? 18 : 12, bold: true, color: { argb: r.cor === 'pos' ? VERDE : r.cor === 'neg' ? VERM : NAVY } };
    a.alignment = { vertical: 'middle', indent: 1 }; b.alignment = { vertical: 'middle', horizontal: 'right', indent: 1 };
    [a, b].forEach(c => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: r.grande ? 'FFFFF1CF' : (i % 2 ? ZEBRA : 'FFFFFFFF') } }; c.border = { bottom: borda }; });
  });
  ws.pageSetup = { fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
}

export async function gerarXlsx(d) {
  await carregarLib();
  const wb = new window.ExcelJS.Workbook();
  wb.creator = 'GVC Capital'; wb.created = new Date();
  resumo(wb, d);
  d.abas.forEach(a => tabela(wb, a, d.sub));
  const buf = await wb.xlsx.writeBuffer();
  return new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
