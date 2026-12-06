import { CompanyProfile } from '../types/logistics';
import {
  DISBURSEMENT_CATEGORY_LABELS,
  FUNDING_SOURCE_META,
  INVOICE_DOC_TYPE_META,
  REIMBURSEMENT_STATUS_META,
  ShipmentDisbursementRecord,
} from '../types/shipmentDisbursement';
import {
  resolveFundingSource,
  resolveInvoiceDocType,
  resolveReimbursementStatus,
} from '../services/shipment/shipmentDisbursementService';
import { ensureUnicodeFonts, normalizeUnicode } from '../services/pdf/pdfFontLoader';

export interface ExportPersonalReimbursementPdfParams {
  items: ShipmentDisbursementRecord[];
  payerName: string;
  personalBankInfo?: string;
  companyProfile?: CompanyProfile;
  periodLabel: string;
  totalVnd: number;
  pendingVnd: number;
  reimbursedVnd: number;
}

export async function exportPersonalReimbursementPdf(
  params: ExportPersonalReimbursementPdfParams
): Promise<void> {
  const {
    items,
    payerName,
    personalBankInfo,
    companyProfile,
    periodLabel,
    totalVnd,
    pendingVnd,
    reimbursedVnd,
  } = params;

  const { jsPDF } = await import('jspdf');
  const { default: autoTable } = await import('jspdf-autotable');

  const doc = new jsPDF({
    orientation: 'p',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  await ensureUnicodeFonts(doc);

  const pageWidth = 210;
  const pageHeight = 297;
  const margin = 12;
  const contentWidth = pageWidth - margin * 2;

  // Top Header Bar
  doc.setFillColor(15, 23, 42);
  doc.rect(margin, 9, contentWidth, 1.2, 'F');

  let y = 15;
  doc.setFont('Roboto', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  const compName = normalizeUnicode(
    companyProfile?.name || 'CÔNG TY TNHH GIAO NHẬN VẬN TẢI LOGISTICS'
  );
  doc.text(compName, margin, y);
  y += 4.5;

  doc.setFont('Roboto', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  if (companyProfile?.address) {
    doc.text(normalizeUnicode(`Địa chỉ: ${companyProfile.address}`), margin, y);
    y += 3.8;
  }
  doc.text(
    normalizeUnicode(
      `MST: ${companyProfile?.taxId || '—'}  |  ĐT: ${companyProfile?.phone || '—'}  |  Email: ${companyProfile?.email || '—'}`
    ),
    margin,
    y
  );

  // Title Banner
  y += 8;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(margin, y, contentWidth, 17, 1.5, 1.5, 'FD');

  doc.setFont('Roboto', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(30, 58, 138);
  doc.text(
    normalizeUnicode('BẢNG KÊ ĐỀ NGHỊ HOÀN ỨNG CHI PHÍ TÀI KHOẢN CÁ NHÂN'),
    pageWidth / 2,
    y + 6.5,
    { align: 'center' }
  );

  doc.setFont('Roboto', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  doc.text(
    normalizeUnicode(
      `Kỳ đối soát: ${periodLabel}  •  Ngày xuất: ${new Date().toLocaleDateString('vi-VN')}`
    ),
    pageWidth / 2,
    y + 12.2,
    { align: 'center' }
  );

  // Payee / Employee Info Box
  y += 22;
  doc.setFont('Roboto', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text(normalizeUnicode(`Người đề nghị / Cá nhân đã chi: ${payerName}`), margin, y);
  y += 4.5;
  doc.setFont('Roboto', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(51, 65, 85);
  doc.text(
    normalizeUnicode(
      `Tài khoản cá nhân nhận hoàn tiền: ${personalBankInfo || 'Chưa cập nhật số TK (Bổ sung khi duyệt chi)'}`
    ),
    margin,
    y
  );

  // Summary strip
  y += 6;
  const boxW = (contentWidth - 6) / 3;
  const summaryBoxes = [
    {
      label: 'TỔNG ĐÃ CHI (TK CÁ NHÂN)',
      value: `${Math.round(totalVnd).toLocaleString('vi-VN')} VND`,
      bg: [241, 245, 249],
      fg: [15, 23, 42],
    },
    {
      label: 'CÒN CHỜ CÔNG TY HOÀN ỨNG',
      value: `${Math.round(pendingVnd).toLocaleString('vi-VN')} VND`,
      bg: [254, 242, 242],
      fg: [185, 28, 28],
    },
    {
      label: 'ĐÃ HOÀN TRẢ / CẤN TRỪ',
      value: `${Math.round(reimbursedVnd).toLocaleString('vi-VN')} VND`,
      bg: [236, 253, 245],
      fg: [4, 120, 87],
    },
  ];

  summaryBoxes.forEach((box, idx) => {
    const bx = margin + idx * (boxW + 3);
    doc.setFillColor(box.bg[0], box.bg[1], box.bg[2]);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(bx, y, boxW, 13, 1.2, 1.2, 'FD');
    doc.setFont('Roboto', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(100, 116, 139);
    doc.text(normalizeUnicode(box.label), bx + 3, y + 4.8);
    doc.setFont('Roboto', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(box.fg[0], box.fg[1], box.fg[2]);
    doc.text(normalizeUnicode(box.value), bx + 3, y + 10.2);
  });

  // Table rows
  y += 17;
  const rows = items.map((r, index) => {
    const docMeta = INVOICE_DOC_TYPE_META[resolveInvoiceDocType(r)];
    const reimbMeta = REIMBURSEMENT_STATUS_META[resolveReimbursementStatus(r)];
    const shipLabel =
      r.expenseScope === 'GENERAL_OVERHEAD' || r.shipmentId === 'GENERAL_EXPENSE'
        ? 'Chi chung Cty'
        : r.shipmentNumber || r.shipmentId;

    const amountDisplay =
      r.currency === 'USD'
        ? `$${r.totalAmount.toLocaleString('en-US', { maximumFractionDigits: 2 })}\n(${Math.round(r.totalVndEquivalent).toLocaleString('vi-VN')} đ)`
        : `${Math.round(r.totalVndEquivalent).toLocaleString('vi-VN')} đ`;

    const refParts = [r.receiptRef ? `CT: ${r.receiptRef}` : '', docMeta.shortVi].filter(Boolean);

    return [
      String(index + 1),
      r.disbursementDate || r.createdAt.split('T')[0],
      normalizeUnicode(`${shipLabel}\n${r.customerName || 'Nội bộ'}`),
      normalizeUnicode(`${r.title}${r.payeeName ? `\nNhận: ${r.payeeName}` : ''}`),
      normalizeUnicode(refParts.join('\n')),
      normalizeUnicode(amountDisplay),
      normalizeUnicode(
        `${reimbMeta.vi}${r.reimbursementRef ? `\n(${r.reimbursementRef})` : ''}`
      ),
    ];
  });

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    head: [
      [
        'STT',
        normalizeUnicode('Ngày chi'),
        normalizeUnicode('Lô hàng / KH'),
        normalizeUnicode('Nội dung chi phí & Đơn vị nhận'),
        normalizeUnicode('Chứng từ / VAT'),
        normalizeUnicode('Số tiền'),
        normalizeUnicode('Hoàn ứng Cty'),
      ],
    ],
    body: rows,
    styles: {
      font: 'Roboto',
      fontSize: 7.4,
      cellPadding: 2.2,
      textColor: [30, 41, 59],
      lineColor: [226, 232, 240],
      lineWidth: 0.15,
      valign: 'middle',
    },
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7.5,
      halign: 'center',
    },
    columnStyles: {
      0: { cellWidth: 9, halign: 'center' },
      1: { cellWidth: 20, halign: 'center' },
      2: { cellWidth: 27 },
      3: { cellWidth: 48 },
      4: { cellWidth: 26 },
      5: { cellWidth: 28, halign: 'right', fontStyle: 'bold' },
      6: { cellWidth: 28, halign: 'center' },
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
  });

  const finalY = (doc as any).lastAutoTable?.finalY || y + 40;
  let sigY = finalY + 12;
  if (sigY + 34 > pageHeight - 12) {
    doc.addPage();
    sigY = 20;
  }

  // Signature block
  const colW = contentWidth / 3;
  const sigLabels = [
    { title: 'NGƯỜI ĐỀ NGHỊ HOÀN ỨNG', sub: '(Ký, ghi rõ họ tên)', name: payerName },
    { title: 'KẾ TOÁN KIỂM TRA', sub: '(Ký, ghi rõ họ tên)', name: '' },
    { title: 'GIÁM ĐỐC DUYỆT CHI', sub: '(Ký, đóng dấu)', name: '' },
  ];

  sigLabels.forEach((sig, i) => {
    const cx = margin + colW * i + colW / 2;
    doc.setFont('Roboto', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(15, 23, 42);
    doc.text(normalizeUnicode(sig.title), cx, sigY, { align: 'center' });
    doc.setFont('Roboto', 'italic');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text(normalizeUnicode(sig.sub), cx, sigY + 4.2, { align: 'center' });
    if (sig.name) {
      doc.setFont('Roboto', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(30, 41, 59);
      doc.text(normalizeUnicode(sig.name), cx, sigY + 24, { align: 'center' });
    }
  });

  const safeSlug = payerName
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
  doc.save(`DeNghiHoanUng_${safeSlug || 'CaNhan'}_${new Date().toISOString().split('T')[0]}.pdf`);
}

export interface ExportExpenseFundingExcelParams {
  items: ShipmentDisbursementRecord[];
  mode: 'ALL_LEDGER' | 'PERSONAL_REIMBURSEMENT' | 'COMPANY_ACCOUNT';
  titleLabel: string;
  filenamePrefix?: string;
}

export async function exportExpenseFundingExcel(
  params: ExportExpenseFundingExcelParams
): Promise<void> {
  const XLSX = await import('xlsx');
  const { items, mode, titleLabel, filenamePrefix = 'SoChiPhi_CongTy_CaNhan' } = params;

  let totalCompanyVnd = 0;
  let totalPersonalVnd = 0;
  let pendingReimburseVnd = 0;
  let vatInvoiceVnd = 0;

  const detailRows = items.map((r, idx) => {
    const source = resolveFundingSource(r);
    const docType = resolveInvoiceDocType(r);
    const reimbStatus = resolveReimbursementStatus(r);
    const vnd = Math.round(r.totalVndEquivalent || 0);

    if (source === 'COMPANY_ACCOUNT') totalCompanyVnd += vnd;
    else {
      totalPersonalVnd += vnd;
      if (reimbStatus === 'PENDING_REIMBURSE') pendingReimburseVnd += vnd;
    }
    if (docType === 'VAT_INVOICE') vatInvoiceVnd += vnd;

    const catLabel = DISBURSEMENT_CATEGORY_LABELS[r.category]?.vi || r.category;
    const scopeLabel =
      r.expenseScope === 'GENERAL_OVERHEAD' || r.shipmentId === 'GENERAL_EXPENSE'
        ? 'Chi chung vận hành'
        : r.shipmentNumber || r.shipmentId;

    return {
      STT: idx + 1,
      'Ngày chi': r.disbursementDate || r.createdAt.split('T')[0],
      'Phạm vi / Số lô': scopeLabel,
      'Khách hàng / Đối tượng': r.customerName || 'Nội bộ công ty',
      'Nội dung chi phí': r.title,
      'Nhóm chi phí': catLabel,
      'Nguồn tiền': FUNDING_SOURCE_META[source].vi,
      'Tài khoản Công ty / Cá nhân chi':
        source === 'COMPANY_ACCOUNT'
          ? `${r.fundingAccountName || 'TK Công ty'}${r.fundingAccountNumber ? ` (${r.fundingAccountNumber})` : ''}`
          : `${r.payerPersonName || r.advancedBy || 'Cá nhân'}${r.personalBankInfo ? ` - ${r.personalBankInfo}` : ''}`,
      'Loại chứng từ VAT': INVOICE_DOC_TYPE_META[docType].vi,
      'Số hóa đơn / Biên lai': r.receiptRef || '',
      'Đơn vị nhận tiền': r.payeeName || '',
      'Tiền tệ gốc': r.currency,
      'Số tiền gốc (Sau VAT)': r.totalAmount,
      'Thuế VAT (%)': r.vatRate,
      'Quy đổi VND': vnd,
      'Quy đổi USD': Math.round((r.totalUsdEquivalent || 0) * 100) / 100,
      'Trạng thái hoàn ứng Cá nhân': REIMBURSEMENT_STATUS_META[reimbStatus].vi,
      'Ngày Cty hoàn cá nhân': r.reimbursedAt || '',
      'UNC / Phiếu chi hoàn': r.reimbursementRef || '',
      'Chi hoàn từ TK Cty': r.reimbursedFromAccount || '',
      'Thu hồi khách (Chi hộ)': r.isReimbursable ? 'Thu lại khách' : 'Chi phí nội bộ tự chịu',
      'Số Debit Note': r.debitNoteNumber || '',
      'Ghi chú': r.notes || '',
    };
  });

  const summaryRows = [
    { 'Chỉ tiêu': 'Báo cáo', 'Giá trị': titleLabel },
    { 'Chỉ tiêu': 'Ngày xuất', 'Giá trị': new Date().toLocaleString('vi-VN') },
    { 'Chỉ tiêu': 'Phân hệ xuất', 'Giá trị': mode },
    { 'Chỉ tiêu': 'Tổng số bút toán', 'Giá trị': items.length },
    { 'Chỉ tiêu': 'Tổng chi bằng TK Công ty (VND)', 'Giá trị': totalCompanyVnd },
    { 'Chỉ tiêu': 'Tổng chi bằng TK Cá nhân (VND)', 'Giá trị': totalPersonalVnd },
    { 'Chỉ tiêu': 'Công ty đang nợ hoàn Cá nhân (VND)', 'Giá trị': pendingReimburseVnd },
    { 'Chỉ tiêu': 'Tổng chi có Hóa đơn VAT đầu vào (VND)', 'Giá trị': vatInvoiceVnd },
  ];

  const wb = XLSX.utils.book_new();
  const wsSummary = XLSX.utils.json_to_sheet(summaryRows);
  wsSummary['!cols'] = [{ wch: 38 }, { wch: 36 }];
  XLSX.utils.book_append_sheet(wb, wsSummary, 'TongHop');

  const wsDetails = XLSX.utils.json_to_sheet(detailRows);
  wsDetails['!cols'] = [
    { wch: 6 },
    { wch: 12 },
    { wch: 20 },
    { wch: 26 },
    { wch: 34 },
    { wch: 20 },
    { wch: 18 },
    { wch: 32 },
    { wch: 22 },
    { wch: 18 },
    { wch: 24 },
    { wch: 10 },
    { wch: 18 },
    { wch: 12 },
    { wch: 16 },
    { wch: 14 },
    { wch: 24 },
    { wch: 16 },
    { wch: 18 },
    { wch: 24 },
    { wch: 24 },
    { wch: 18 },
    { wch: 30 },
  ];
  XLSX.utils.book_append_sheet(wb, wsDetails, 'SoChiTiet');

  const dateTag = new Date().toISOString().split('T')[0];
  XLSX.writeFile(wb, `${filenamePrefix}_${dateTag}.xlsx`);
}
