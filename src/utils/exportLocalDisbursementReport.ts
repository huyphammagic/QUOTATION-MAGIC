import { QuoteData } from '../types/logistics';
import {
  DISBURSEMENT_CATEGORY_LABELS,
  DISBURSEMENT_STATUS_META,
  DisbursementCategory,
  FUNDING_SOURCE_META,
  INVOICE_DOC_TYPE_META,
  ShipmentDisbursementRecord,
} from '../types/shipmentDisbursement';
import {
  resolveFundingSource,
  resolveInvoiceDocType,
} from '../services/shipment/shipmentDisbursementService';
import { ensureUnicodeFonts, normalizeUnicode } from '../services/pdf/pdfFontLoader';
import { formatUSD, formatVND } from './formatters';

export interface LocalDisbursementExportParams {
  quote: QuoteData;
  records: ShipmentDisbursementRecord[];
  filterLabel?: string;
  preparedBy?: string;
}

function summarizeRecords(records: ShipmentDisbursementRecord[]) {
  let totalVnd = 0;
  let totalUsd = 0;
  let reimbursableVnd = 0;
  let unbilledVnd = 0;
  let billedVnd = 0;
  let recoveredVnd = 0;
  let internalVnd = 0;
  let companyFundedVnd = 0;
  let personalFundedVnd = 0;
  let personalPendingVnd = 0;
  let vatInvoiceVnd = 0;
  let nonVatVnd = 0;
  let noReceiptVnd = 0;

  const byCategory = new Map<
    DisbursementCategory,
    { count: number; totalVnd: number; reimbursableVnd: number; internalVnd: number }
  >();

  for (const r of records) {
    const vnd = r.totalVndEquivalent || 0;
    const usd = r.totalUsdEquivalent || 0;
    totalVnd += vnd;
    totalUsd += usd;

    if (!r.isReimbursable || r.status === 'INTERNAL_ABSORBED') {
      internalVnd += vnd;
    } else {
      reimbursableVnd += vnd;
      if (r.status === 'UNBILLED') unbilledVnd += vnd;
      else if (r.status === 'BILLED_ON_DEBIT_NOTE') billedVnd += vnd;
      else if (r.status === 'RECOVERED' || r.status === 'OFFSET') recoveredVnd += vnd;
    }

    const src = resolveFundingSource(r);
    if (src === 'COMPANY_ACCOUNT') {
      companyFundedVnd += vnd;
    } else {
      personalFundedVnd += vnd;
      if (r.reimbursementStatus === 'PENDING_REIMBURSE' || !r.reimbursementStatus) {
        personalPendingVnd += vnd;
      }
    }

    const docType = resolveInvoiceDocType(r);
    if (docType === 'VAT_INVOICE') vatInvoiceVnd += vnd;
    else if (docType === 'NON_VAT_RECEIPT') nonVatVnd += vnd;
    else noReceiptVnd += vnd;

    const prev = byCategory.get(r.category) || {
      count: 0,
      totalVnd: 0,
      reimbursableVnd: 0,
      internalVnd: 0,
    };
    prev.count += 1;
    prev.totalVnd += vnd;
    if (!r.isReimbursable || r.status === 'INTERNAL_ABSORBED') {
      prev.internalVnd += vnd;
    } else {
      prev.reimbursableVnd += vnd;
    }
    byCategory.set(r.category, prev);
  }

  return {
    totalVnd,
    totalUsd,
    reimbursableVnd,
    unbilledVnd,
    billedVnd,
    recoveredVnd,
    internalVnd,
    companyFundedVnd,
    personalFundedVnd,
    personalPendingVnd,
    vatInvoiceVnd,
    nonVatVnd,
    noReceiptVnd,
    byCategory,
  };
}

export async function exportLocalDisbursementPdf(
  params: LocalDisbursementExportParams
): Promise<void> {
  const { quote, records, filterLabel, preparedBy } = params;
  const { jsPDF } = await import('jspdf');
  const { default: autoTable } = await import('jspdf-autotable');

  const doc = new jsPDF({
    orientation: 'l',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  await ensureUnicodeFonts(doc);

  const pageWidth = 297;
  const pageHeight = 210;
  const margin = 12;
  const contentWidth = pageWidth - margin * 2;
  const summary = summarizeRecords(records);
  const exRate = quote.exchangeRate || 25400;

  // Top accent hairline
  doc.setFillColor(15, 23, 42);
  doc.rect(margin, 8, contentWidth, 1.1, 'F');

  // Left: Company header
  let y = 14;
  doc.setFont('Roboto', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.text(
    normalizeUnicode(quote.company?.name || 'CÔNG TY TNHH GIAO NHẬN VẬN TẢI LOGISTICS'),
    margin,
    y
  );
  y += 4.3;
  doc.setFont('Roboto', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  if (quote.company?.address) {
    doc.text(normalizeUnicode(`Địa chỉ: ${quote.company.address}`), margin, y);
    y += 3.6;
  }
  doc.text(
    normalizeUnicode(
      `MST: ${quote.company?.taxId || '—'}  ·  ĐT: ${quote.company?.phone || '—'}  ·  Email: ${quote.company?.email || '—'}`
    ),
    margin,
    y
  );

  // Right: Form title block (explicitly separated from main quote)
  doc.setFont('Roboto', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text(
    normalizeUnicode('BẢNG KÊ CHI NGOÀI ĐƠN HÀNG'),
    pageWidth - margin,
    14,
    { align: 'right' }
  );
  doc.setFont('Roboto', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(71, 85, 105);
  doc.text(
    normalizeUnicode('LOCAL EXPENSE DISBURSEMENT SHEET (TÁCH BIỆT BÁO GIÁ CHÍNH)'),
    pageWidth - margin,
    18.3,
    { align: 'right' }
  );
  doc.text(
    normalizeUnicode(
      `Ngày xuất: ${new Date().toLocaleDateString('vi-VN')}  ·  Tỷ giá: 1 USD = ${formatVND(exRate)}`
    ),
    pageWidth - margin,
    22.1,
    { align: 'right' }
  );

  // Order metadata strip
  y = 26;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(margin, y, contentWidth, 16, 1.5, 1.5, 'FD');

  doc.setFont('Roboto', 'bold');
  doc.setFontSize(7.8);
  doc.setTextColor(15, 23, 42);
  doc.text(normalizeUnicode(`Đơn hàng / Báo giá tham chiếu: ${quote.quoteNumber}`), margin + 4, y + 5.6);
  doc.text(
    normalizeUnicode(
      `Khách hàng: ${quote.customer?.companyName || quote.customer?.customerName || '—'}`
    ),
    margin + 96,
    y + 5.6
  );
  doc.text(
    normalizeUnicode(`Phạm vi: ${filterLabel || 'Tất cả khoản chi ngoài'}`),
    pageWidth - margin - 4,
    y + 5.6,
    { align: 'right' }
  );

  doc.setFont('Roboto', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  doc.text(
    normalizeUnicode(
      `Tuyến: ${quote.shipment?.pol || '—'} → ${quote.shipment?.pod || '—'}  ·  Phương thức: ${quote.shipment?.mode || '—'}`
    ),
    margin + 4,
    y + 11.4
  );
  doc.text(
    normalizeUnicode(
      `Giá trị Báo giá chính (chỉ để đối chiếu, không cộng gộp): ${formatVND(quote.grandTotalVnd || 0)} (~ ${formatUSD(quote.grandTotalUsd || 0)})`
    ),
    pageWidth - margin - 4,
    y + 11.4,
    { align: 'right' }
  );

  // Summary KPI Row
  y += 20;
  const kpiWidth = (contentWidth - 9) / 4;
  const kpis = [
    {
      label: 'Tổng chi ngoài đã ghi nhận',
      val: formatVND(summary.totalVnd),
      sub: `${records.length} khoản  ·  ~ ${formatUSD(summary.totalUsd)}`,
    },
    {
      label: 'Đề nghị thu lại (Chưa lập D/N)',
      val: formatVND(summary.unbilledVnd),
      sub: `Tổng thu hộ: ${formatVND(summary.reimbursableVnd)}`,
    },
    {
      label: 'Đã lên D/N / Đã thu hồi',
      val: formatVND(summary.billedVnd + summary.recoveredVnd),
      sub: `Đã thu: ${formatVND(summary.recoveredVnd)}`,
    },
    {
      label: 'Chi nội bộ / Nguồn tiền',
      val: formatVND(summary.internalVnd),
      sub: `TK Cty: ${formatVND(summary.companyFundedVnd)}  ·  TK CN: ${formatVND(summary.personalFundedVnd)}`,
    },
  ];

  kpis.forEach((k, idx) => {
    const x = margin + idx * (kpiWidth + 3);
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(x, y, kpiWidth, 15.5, 1.2, 1.2, 'FD');
    doc.setFont('Roboto', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(100, 116, 139);
    doc.text(normalizeUnicode(k.label), x + 3, y + 4.8);
    doc.setFont('Roboto', 'bold');
    doc.setFontSize(9.2);
    doc.setTextColor(15, 23, 42);
    doc.text(normalizeUnicode(k.val), x + 3, y + 9.8);
    doc.setFont('Roboto', 'normal');
    doc.setFontSize(6.3);
    doc.setTextColor(100, 116, 139);
    doc.text(normalizeUnicode(k.sub), x + 3, y + 13.5);
  });

  // Detailed Table
  const tableRows = records.map((r, index) => {
    const cat = DISBURSEMENT_CATEGORY_LABELS[r.category]?.vi || r.category;
    const src = FUNDING_SOURCE_META[resolveFundingSource(r)].shortVi;
    const docType = INVOICE_DOC_TYPE_META[resolveInvoiceDocType(r)].shortVi;
    const statusText = DISBURSEMENT_STATUS_META[r.status]?.vi || r.status;
    const qtyUnit = `${r.quantity} ${r.unit}`;
    const priceStr =
      r.currency === 'USD' ? formatUSD(r.unitPrice) : formatVND(r.unitPrice);

    return [
      String(index + 1),
      r.disbursementDate || '—',
      `${r.title}\n${r.code}${r.notes ? ` · ${r.notes}` : ''}`,
      cat,
      `${r.receiptRef || '—'}\n${docType}`,
      r.payeeName || '—',
      `${src}\n${r.fundingSource === 'PERSONAL_ACCOUNT' ? r.payerPersonName || r.advancedBy || '' : r.fundingAccountName || ''}`.trim(),
      `${qtyUnit}\n× ${priceStr}`,
      `${r.vatRate}%`,
      formatVND(r.totalVndEquivalent || 0),
      `${statusText}${r.debitNoteNumber ? `\n${r.debitNoteNumber}` : ''}`,
    ];
  });

  autoTable(doc, {
    startY: y + 19.5,
    margin: { left: margin, right: margin, bottom: 26 },
    head: [[
      '#',
      normalizeUnicode('Ngày chi'),
      normalizeUnicode('Khoản chi ngoài / Mã'),
      normalizeUnicode('Nhóm phí'),
      normalizeUnicode('Chứng từ / HĐ'),
      normalizeUnicode('Đơn vị nhận'),
      normalizeUnicode('Nguồn tiền'),
      normalizeUnicode('SL × Đơn giá'),
      'VAT',
      normalizeUnicode('Thành tiền (VND)'),
      normalizeUnicode('Trạng thái / D/N'),
    ]],
    body: tableRows.map((row) => row.map((cell) => normalizeUnicode(cell))),
    styles: {
      font: 'Roboto',
      fontSize: 6.7,
      cellPadding: 2.1,
      textColor: [30, 41, 59],
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
      valign: 'middle',
    },
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 6.8,
      halign: 'left',
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles: {
      0: { cellWidth: 7, halign: 'center' },
      1: { cellWidth: 18, halign: 'center' },
      2: { cellWidth: 52 },
      3: { cellWidth: 25 },
      4: { cellWidth: 25 },
      5: { cellWidth: 28 },
      6: { cellWidth: 27 },
      7: { cellWidth: 24, halign: 'right' },
      8: { cellWidth: 10, halign: 'center' },
      9: { cellWidth: 27, halign: 'right', fontStyle: 'bold' },
      10: { cellWidth: 30, halign: 'left' },
    },
  });

  // Footer Totals + Signatures
  const finalY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || y + 30;
  let sy = finalY + 6;
  if (sy + 38 > pageHeight - 10) {
    doc.addPage();
    sy = 16;
  }

  // Reconciliation box
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(margin, sy, contentWidth, 12, 1.2, 1.2, 'FD');
  doc.setFont('Roboto', 'bold');
  doc.setFontSize(7.6);
  doc.setTextColor(15, 23, 42);
  doc.text(
    normalizeUnicode(
      `TỔNG CỘNG CHI NGOÀI (CHƯA GỒM BÁO GIÁ CHÍNH): ${formatVND(summary.totalVnd)}  (~ ${formatUSD(summary.totalUsd)})`
    ),
    margin + 4,
    sy + 5.2
  );
  doc.setFont('Roboto', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(71, 85, 105);
  doc.text(
    normalizeUnicode(
      `Có HĐ VAT: ${formatVND(summary.vatInvoiceVnd)}  ·  Biên lai Non-VAT: ${formatVND(summary.nonVatVnd)}  ·  Không chứng từ: ${formatVND(summary.noReceiptVnd)}  ·  Tổng dự kiến (Báo giá + Chi ngoài): ${formatVND((quote.grandTotalVnd || 0) + summary.totalVnd)}`
    ),
    margin + 4,
    sy + 9.6
  );

  // Signatures
  const sigY = sy + 18;
  const sigCols = [
    { title: 'Người lập bảng kê', name: preparedBy || quote.customer?.salesPerson || '' },
    { title: 'Kế toán kiểm soát', name: '' },
    { title: 'Giám đốc phê duyệt', name: '' },
    { title: 'Xác nhận khách hàng', name: '' },
  ];
  const sigW = contentWidth / 4;
  sigCols.forEach((s, idx) => {
    const cx = margin + sigW * idx + sigW / 2;
    doc.setFont('Roboto', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(15, 23, 42);
    doc.text(normalizeUnicode(s.title), cx, sigY, { align: 'center' });
    doc.setFont('Roboto', 'normal');
    doc.setFontSize(6.6);
    doc.setTextColor(100, 116, 139);
    doc.text(normalizeUnicode('(Ký, ghi rõ họ tên)'), cx, sigY + 3.8, { align: 'center' });
    if (s.name) {
      doc.setFont('Roboto', 'normal');
      doc.setFontSize(7.2);
      doc.setTextColor(30, 41, 59);
      doc.text(normalizeUnicode(s.name), cx, sigY + 18, { align: 'center' });
    }
  });

  const safeQuoteNo = (quote.quoteNumber || 'ORDER').replace(/[^a-zA-Z0-9_-]/g, '_');
  doc.save(`BangKe_ChiNgoai_${safeQuoteNo}.pdf`);
}

export async function exportLocalDisbursementExcel(
  params: LocalDisbursementExportParams
): Promise<void> {
  const { quote, records, filterLabel } = params;
  const XLSX = await import('xlsx');
  const wb = XLSX.utils.book_new();
  const summary = summarizeRecords(records);
  const exRate = quote.exchangeRate || 25400;

  // Sheet 1: Detailed Local Expense Disbursement Sheet
  const rows: (string | number)[][] = [
    [quote.company?.name?.toUpperCase() || 'BẢNG KÊ CHI NGOÀI ĐƠN HÀNG'],
    ['BẢNG KÊ & TỔNG HỢP PHÍ CHI NGOÀI (LOCAL EXPENSE DISBURSEMENT SHEET)'],
    ['LƯU Ý: Biểu mẫu tách biệt hoàn toàn với Báo giá chính — chỉ quản lý các khoản chi ngoài / chi hộ / phát sinh thực tế.'],
    [],
    ['Số báo giá tham chiếu:', quote.quoteNumber, 'Ngày xuất:', new Date().toLocaleDateString('vi-VN')],
    ['Khách hàng:', quote.customer?.companyName || quote.customer?.customerName || '—', 'Tỷ giá quy đổi:', `1 USD = ${formatVND(exRate)}`],
    ['Tuyến vận chuyển:', `${quote.shipment?.pol || '—'} -> ${quote.shipment?.pod || '—'}`, 'Phạm vi lọc:', filterLabel || 'Tất cả khoản chi ngoài'],
    [],
    [
      'STT',
      'Ngày chi',
      'Mã phí',
      'Tên khoản chi ngoài',
      'Nhóm chi phí',
      'Loại hạch toán',
      'Đơn vị tính',
      'Số lượng',
      'Đơn giá',
      'Tiền tệ',
      'Thuế VAT (%)',
      'Tiền trước VAT',
      'Tiền VAT',
      'Tổng nguyên tệ',
      'Quy đổi VND',
      'Quy đổi USD',
      'Nguồn tiền',
      'Tài khoản / Người chi',
      'Loại chứng từ',
      'Số chứng từ / HĐ / UNC',
      'Đơn vị nhận tiền',
      'Trạng thái thu hồi',
      'Số Debit Note liên kết',
      'Ghi chú',
    ],
  ];

  records.forEach((r, idx) => {
    rows.push([
      idx + 1,
      r.disbursementDate || '',
      r.code || '',
      r.title || '',
      DISBURSEMENT_CATEGORY_LABELS[r.category]?.vi || r.category,
      r.isReimbursable ? 'Thu lại khách (Chi hộ)' : 'Chi nội bộ tự chịu',
      r.unit || '',
      r.quantity || 0,
      r.unitPrice || 0,
      r.currency,
      r.vatRate || 0,
      r.amount || 0,
      r.vatAmount || 0,
      r.totalAmount || 0,
      r.totalVndEquivalent || 0,
      r.totalUsdEquivalent || 0,
      FUNDING_SOURCE_META[resolveFundingSource(r)].vi,
      r.fundingSource === 'PERSONAL_ACCOUNT'
        ? r.payerPersonName || r.advancedBy || ''
        : r.fundingAccountName || 'Tài khoản Công ty',
      INVOICE_DOC_TYPE_META[resolveInvoiceDocType(r)].vi,
      r.receiptRef || '',
      r.payeeName || '',
      DISBURSEMENT_STATUS_META[r.status]?.vi || r.status,
      r.debitNoteNumber || '',
      r.notes || '',
    ]);
  });

  rows.push([]);
  rows.push([
    '',
    '',
    '',
    'TỔNG CỘNG CHI NGOÀI (KHÔNG GỒM BÁO GIÁ CHÍNH)',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    summary.totalVnd,
    Number(summary.totalUsd.toFixed(2)),
  ]);

  const wsDetail = XLSX.utils.aoa_to_sheet(rows);
  wsDetail['!cols'] = [
    { wch: 5 },
    { wch: 12 },
    { wch: 14 },
    { wch: 36 },
    { wch: 20 },
    { wch: 22 },
    { wch: 10 },
    { wch: 9 },
    { wch: 14 },
    { wch: 8 },
    { wch: 11 },
    { wch: 14 },
    { wch: 12 },
    { wch: 14 },
    { wch: 16 },
    { wch: 13 },
    { wch: 18 },
    { wch: 24 },
    { wch: 24 },
    { wch: 22 },
    { wch: 24 },
    { wch: 20 },
    { wch: 22 },
    { wch: 30 },
  ];
  XLSX.utils.book_append_sheet(wb, wsDetail, 'Bang Ke Chi Ngoai');

  // Sheet 2: Summary & Reconciliation vs Main Quote
  const summaryRows: (string | number)[][] = [
    ['TỔNG HỢP PHÍ CHI NGOÀI & ĐỐI CHIẾU TÁCH BIỆT VỚI BÁO GIÁ CHÍNH'],
    ['Số báo giá:', quote.quoteNumber, 'Khách hàng:', quote.customer?.companyName || quote.customer?.customerName || '—'],
    [],
    ['I. ĐỐI CHIẾU TỔNG QUAN (TÁCH BIỆT)', 'Số tiền (VND)', 'Ghi chú'],
    ['Giá trị Báo giá chính (Main Quotation)', quote.grandTotalVnd || 0, 'Chỉ để tham chiếu — không thay đổi bởi bảng chi ngoài'],
    ['Tổng Chi ngoài đã ghi nhận (Local Disbursements)', summary.totalVnd, `${records.length} dòng chi ngoài`],
    ['Tổng dự kiến thực tế (Báo giá chính + Chi ngoài)', (quote.grandTotalVnd || 0) + summary.totalVnd, 'Tham chiếu tổng chi phí lô hàng'],
    [],
    ['II. PHÂN LOẠI THEO TRẠNG THÁI THU HỒI', 'Số tiền (VND)', 'Ghi chú'],
    ['Chưa lập Debit Note (Cần thu lại khách)', summary.unbilledVnd, 'Có thể xuất riêng DN-CHIHO'],
    ['Đã lên Debit Note (Chờ thanh toán)', summary.billedVnd, 'Đã khóa chống tính trùng'],
    ['Đã thu hồi / Đối trừ công nợ', summary.recoveredVnd, 'Hoàn tất'],
    ['Chi nội bộ công ty tự chịu', summary.internalVnd, 'Không tính lại khách'],
    [],
    ['III. PHÂN LOẠI THEO NGUỒN TIỀN & CHỨNG TỪ', 'Số tiền (VND)', 'Ghi chú'],
    ['Chi từ Tài khoản Công ty', summary.companyFundedVnd, 'Không cần hoàn ứng cá nhân'],
    ['Chi từ Tài khoản Cá nhân', summary.personalFundedVnd, `Đang chờ hoàn ứng: ${formatVND(summary.personalPendingVnd)}`],
    ['Có hóa đơn VAT đầu vào', summary.vatInvoiceVnd, ''],
    ['Biên lai / Phiếu thu (Không VAT)', summary.nonVatVnd, ''],
    ['Không chứng từ / Nội bộ', summary.noReceiptVnd, ''],
    [],
    ['IV. TỔNG HỢP THEO NHÓM CHI PHÍ', 'Số khoản', 'Thu lại khách (VND)', 'Nội bộ (VND)', 'Tổng cộng (VND)'],
  ];

  Array.from(summary.byCategory.entries())
    .sort((a, b) => b[1].totalVnd - a[1].totalVnd)
    .forEach(([cat, stats]) => {
      summaryRows.push([
        DISBURSEMENT_CATEGORY_LABELS[cat]?.vi || cat,
        stats.count,
        stats.reimbursableVnd,
        stats.internalVnd,
        stats.totalVnd,
      ]);
    });

  const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
  wsSummary['!cols'] = [{ wch: 44 }, { wch: 18 }, { wch: 24 }, { wch: 18 }, { wch: 20 }];
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Tong Hop Chi Ngoai');

  const safeQuoteNo = (quote.quoteNumber || 'ORDER').replace(/[^a-zA-Z0-9_-]/g, '_');
  XLSX.writeFile(wb, `BangKe_ChiNgoai_${safeQuoteNo}.xlsx`);
}
