import { CompanyProfile } from '../types/logistics';
import {
  EMPLOYEE_DEPARTMENT_META,
  PAYROLL_PERIOD_META,
  PAYROLL_STATUS_META,
  PayrollPayslipEntry,
  PayrollRunRecord,
} from '../types/payroll';
import { ensureUnicodeFonts, normalizeUnicode } from '../services/pdf/pdfFontLoader';
import { generateVietQrUrl } from '../services/debitNote/debitNoteService';
import { formatNumberVND } from './formatters';
import { numberToVietnameseWords } from './numberToWords';

async function fetchImageAsDataUrl(url: string): Promise<string | null> {
  try {
    const res = await fetch(url, { mode: 'cors' });
    if (!res.ok) return null;
    const blob = await res.blob();
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result as string);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

async function renderSinglePayslipPage(
  doc: any,
  autoTable: any,
  run: PayrollRunRecord,
  entry: PayrollPayslipEntry,
  companyProfile?: CompanyProfile
): Promise<void> {
  const pageWidth = 210;
  const pageHeight = 297;
  const margin = 12;
  const contentWidth = pageWidth - margin * 2; // 186mm

  // 1. Top Maritime Navy Bar
  doc.setFillColor(15, 23, 42);
  doc.rect(margin, 9, contentWidth, 1.4, 'F');

  // 2. Company Brand & Document Meta Header
  let y = 15;
  const rightBoxW = 72;
  const leftW = contentWidth - rightBoxW - 4;
  const rightX = margin + leftW + 4;

  doc.setFont('Roboto', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  const compName = normalizeUnicode(
    companyProfile?.name || 'CÔNG TY TNHH GIAO NHẬN VẬN TẢI LOGISTICS'
  );
  const compNameLines = doc.splitTextToSize(compName, leftW);
  doc.text(compNameLines, margin, y);
  let leftY = y + compNameLines.length * 4.2;

  if (companyProfile?.englishName) {
    doc.setFont('Roboto', 'italic');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(normalizeUnicode(companyProfile.englishName), margin, leftY);
    leftY += 3.8;
  }

  doc.setFont('Roboto', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(71, 85, 105);
  if (companyProfile?.address) {
    const addrLines = doc.splitTextToSize(
      normalizeUnicode(`Địa chỉ: ${companyProfile.address}`),
      leftW
    );
    doc.text(addrLines, margin, leftY);
    leftY += addrLines.length * 3.4;
  }
  doc.text(
    normalizeUnicode(
      `MST: ${companyProfile?.taxId || '—'}  |  ĐT: ${companyProfile?.phone || '—'}`
    ),
    margin,
    leftY
  );
  leftY += 3.6;

  // Right Official Payslip Box
  const metaH = 22;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.25);
  doc.roundedRect(rightX, y - 2, rightBoxW, metaH, 1.5, 1.5, 'FD');

  doc.setFont('Roboto', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(30, 58, 138);
  doc.text(
    normalizeUnicode('PHIẾU LƯƠNG / PAYSLIP'),
    rightX + rightBoxW / 2,
    y + 3.2,
    { align: 'center' }
  );

  doc.setFont('Roboto', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(71, 85, 105);
  doc.text(
    normalizeUnicode(`Mã phiếu: ${entry.payslipCode}`),
    rightX + 3,
    y + 8.5
  );
  doc.text(
    normalizeUnicode(`Kỳ lương: ${PAYROLL_PERIOD_META[run.periodType]?.vi || run.periodType}`),
    rightX + 3,
    y + 12.3
  );
  doc.setFont('Roboto', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(
    normalizeUnicode(`${run.periodLabel}`),
    rightX + 3,
    y + 16.3
  );

  y = Math.max(leftY + 2, y + metaH + 2);

  // Divider
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.25);
  doc.line(margin, y, margin + contentWidth, y);
  y += 4;

  // 3. Banner Title
  doc.setFont('Roboto', 'bold');
  doc.setFontSize(11.5);
  doc.setTextColor(15, 23, 42);
  doc.text(
    normalizeUnicode(`BẢNG CHI TIẾT THU NHẬP & THANH TOÁN LƯƠNG (${run.periodLabel.toUpperCase()})`),
    pageWidth / 2,
    y + 1,
    { align: 'center' }
  );
  doc.setFont('Roboto', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text(
    normalizeUnicode(
      `Mã bảng lương: ${run.runCode}  •  Thời gian: ${run.periodStart} → ${run.periodEnd}  •  Trạng thái: ${entry.paymentStatus === 'PAID' ? 'ĐÃ THANH TOÁN' : 'CHỜ CHI'}`
    ),
    pageWidth / 2,
    y + 5.5,
    { align: 'center' }
  );
  y += 9;

  // 4. Employee & Work Profile Box (2-column grid card)
  const infoBoxH = 24;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(margin, y, contentWidth, infoBoxH, 1.5, 1.5, 'FD');

  const halfW = contentWidth / 2;
  const deptLabel = EMPLOYEE_DEPARTMENT_META[entry.department]?.vi || entry.department;

  doc.setFont('Roboto', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(15, 23, 42);
  doc.text(normalizeUnicode(`Họ & tên: ${entry.fullName}`), margin + 3.5, y + 5.2);
  doc.text(
    normalizeUnicode(`Công chuẩn / Thực tế: ${entry.actualWorkUnits} / ${entry.standardWorkUnits} công`),
    margin + halfW + 2,
    y + 5.2
  );

  doc.setFont('Roboto', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(51, 65, 85);
  doc.text(
    normalizeUnicode(`Mã NV: ${entry.employeeCode}  |  Bộ phận: ${deptLabel}`),
    margin + 3.5,
    y + 10.2
  );
  doc.text(
    normalizeUnicode(`Chức danh: ${entry.jobTitle}`),
    margin + 3.5,
    y + 15.0
  );
  doc.text(
    normalizeUnicode(
      `Ngân hàng: ${entry.bankName || entry.bankId || 'Chưa cập nhật'}  •  STK: ${entry.bankAccountNo || '—'}`
    ),
    margin + 3.5,
    y + 19.8
  );

  doc.text(
    normalizeUnicode(`Lương cơ bản tháng: ${formatNumberVND(entry.baseSalaryMonthly)} đ`),
    margin + halfW + 2,
    y + 10.2
  );
  doc.text(
    normalizeUnicode(
      `Giờ tăng ca (OT): ${entry.overtimeHours}h  |  Deal chốt: ${entry.quotesWonCount}  |  Lô OPS: ${entry.shipmentsHandledCount}`
    ),
    margin + halfW + 2,
    y + 15.0
  );
  doc.text(
    normalizeUnicode(
      `Đóng BHXH: ${formatNumberVND(entry.insuranceBaseSalary)} đ  |  Người phụ thuộc: ${entry.dependentsCount}`
    ),
    margin + halfW + 2,
    y + 19.8
  );

  y += infoBoxH + 4.5;

  // 5. Two Parallel Breakdown Tables: I. Thu Nhập (Earnings) & II. Khấu Trừ (Deductions)
  const earnRows: Array<[string, string, string]> = [
    [
      '1. Lương chính theo ngày công',
      `${entry.actualWorkUnits}/${entry.standardWorkUnits} công`,
      `${formatNumberVND(entry.baseSalaryProrated)} đ`,
    ],
    [
      '2. Phụ cấp cơm trưa',
      'Định mức kỳ',
      `${formatNumberVND(entry.mealAllowance)} đ`,
    ],
    [
      '3. Phụ cấp điện thoại & liên lạc',
      'Định mức kỳ',
      `${formatNumberVND(entry.phoneAllowance)} đ`,
    ],
    [
      '4. Phụ cấp xăng xe / đi cảng',
      'Định mức kỳ',
      `${formatNumberVND(entry.fuelAllowance)} đ`,
    ],
    [
      '5. Lương làm thêm giờ (OT)',
      `${entry.overtimeHours} giờ`,
      `${formatNumberVND(entry.overtimePay)} đ`,
    ],
    [
      '6. Hoa hồng chốt báo giá (Sales)',
      `${entry.quotesWonCount} deal (${entry.commissionRatePercent}%)`,
      `${formatNumberVND(entry.salesCommissionPay)} đ`,
    ],
    [
      '7. Thưởng hoàn thành lô hàng (OPS)',
      `${entry.shipmentsHandledCount} lô`,
      `${formatNumberVND(entry.shipmentBonusPay)} đ`,
    ],
    [
      '8. Thưởng nóng / KPI khác',
      'Thưởng kỳ',
      `${formatNumberVND(entry.otherBonusPay)} đ`,
    ],
  ];

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    head: [['I. CÁC KHOẢN THU NHẬP (EARNINGS)', 'Diễn giải / Định mức', 'Số tiền (VND)']],
    body: [
      ...earnRows,
      [
        { content: 'TỔNG THU NHẬP LƯƠNG (GROSS SALARY)', styles: { fontStyle: 'bold', fillColor: [239, 246, 255], textColor: [30, 58, 138] } },
        { content: '', styles: { fillColor: [239, 246, 255] } },
        { content: `${formatNumberVND(entry.grossSalary)} đ`, styles: { fontStyle: 'bold', fillColor: [239, 246, 255], textColor: [30, 58, 138], halign: 'right' } },
      ],
    ],
    theme: 'grid',
    styles: {
      font: 'Roboto',
      fontSize: 7.4,
      cellPadding: 1.5,
      textColor: [30, 41, 59],
      lineColor: [203, 213, 225],
      lineWidth: 0.15,
    },
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7.6,
    },
    columnStyles: {
      0: { cellWidth: 96 },
      1: { cellWidth: 48, halign: 'center' },
      2: { cellWidth: 42, halign: 'right', fontStyle: 'bold' },
    },
  });

  y = (doc as any).lastAutoTable.finalY + 3.5;

  const dedRows: Array<[string, string, string]> = [
    [
      '1. BHXH (8%) + BHYT (1.5%) + BHTN (1%)',
      entry.socialInsuranceEmployee > 0 ? '10.5% lương BH' : 'Không áp dụng kỳ này',
      `${formatNumberVND(entry.socialInsuranceEmployee)} đ`,
    ],
    [
      '2. Thuế Thu nhập cá nhân (TNCN)',
      entry.applyPitTax ? `Giảm trừ ${entry.dependentsCount} NPT` : 'Không khấu trừ',
      `${formatNumberVND(entry.personalIncomeTax)} đ`,
    ],
    [
      '3. Trừ tạm ứng lương giữa kỳ',
      'Đối trừ ứng trước',
      `${formatNumberVND(entry.salaryAdvanceDeduction)} đ`,
    ],
    [
      '4. Phạt / Khấu trừ khác',
      'Nếu có',
      `${formatNumberVND(entry.otherDeduction)} đ`,
    ],
  ];

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    head: [['II. CÁC KHOẢN KHẤU TRỪ (DEDUCTIONS)', 'Căn cứ tính', 'Số tiền (VND)']],
    body: [
      ...dedRows,
      [
        { content: 'TỔNG CÁC KHOẢN KHẤU TRỪ', styles: { fontStyle: 'bold', fillColor: [254, 242, 242], textColor: [185, 28, 28] } },
        { content: '', styles: { fillColor: [254, 242, 242] } },
        { content: `${formatNumberVND(entry.totalDeductions)} đ`, styles: { fontStyle: 'bold', fillColor: [254, 242, 242], textColor: [185, 28, 28], halign: 'right' } },
      ],
    ],
    theme: 'grid',
    styles: {
      font: 'Roboto',
      fontSize: 7.4,
      cellPadding: 1.5,
      textColor: [30, 41, 59],
      lineColor: [203, 213, 225],
      lineWidth: 0.15,
    },
    headStyles: {
      fillColor: [51, 65, 85],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7.6,
    },
    columnStyles: {
      0: { cellWidth: 96 },
      1: { cellWidth: 48, halign: 'center' },
      2: { cellWidth: 42, halign: 'right', fontStyle: 'bold' },
    },
  });

  y = (doc as any).lastAutoTable.finalY + 4;

  // 6. Net Settlement Summary + VietQR Box
  const hasQr = Boolean(entry.bankId && entry.bankAccountNo && entry.netTransferAmount > 0);
  const summaryH = 38;
  const qrBlockW = hasQr ? 38 : 0;
  const summaryLeftW = hasQr ? contentWidth - qrBlockW - 3 : contentWidth;

  doc.setFillColor(240, 253, 244); // emerald-50
  doc.setDrawColor(167, 243, 208); // emerald-200
  doc.setLineWidth(0.3);
  doc.roundedRect(margin, y, summaryLeftW, summaryH, 1.5, 1.5, 'FD');

  let sy = y + 6;
  doc.setFont('Roboto', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(30, 41, 59);
  doc.text(normalizeUnicode('Lương thực lĩnh (Net Salary = Gross - Khấu trừ):'), margin + 4, sy);
  doc.setFont('Roboto', 'bold');
  doc.text(`${formatNumberVND(entry.netSalary)} đ`, margin + summaryLeftW - 4, sy, { align: 'right' });

  sy += 5.5;
  doc.setFont('Roboto', 'normal');
  doc.text(
    normalizeUnicode(
      `(+) Hoàn ứng chi phí TK Cá nhân đã chi (${entry.includedDisbursementIds?.length || 0} khoản - Miễn thuế):`
    ),
    margin + 4,
    sy
  );
  doc.setFont('Roboto', 'bold');
  doc.setTextColor(180, 83, 9); // amber-700
  doc.text(`${formatNumberVND(entry.personalReimbursementPay)} đ`, margin + summaryLeftW - 4, sy, {
    align: 'right',
  });

  sy += 4.5;
  doc.setDrawColor(167, 243, 208);
  doc.line(margin + 4, sy, margin + summaryLeftW - 4, sy);

  sy += 6.5;
  doc.setFont('Roboto', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(6, 95, 70);
  doc.text(normalizeUnicode('TỔNG TIỀN CHUYỂN KHOẢN THỰC NHẬN (NET TRANSFER):'), margin + 4, sy);
  doc.setFontSize(12);
  doc.text(`${formatNumberVND(entry.netTransferAmount)} VND`, margin + summaryLeftW - 4, sy, {
    align: 'right',
  });

  sy += 6;
  doc.setFont('Roboto', 'italic');
  doc.setFontSize(7.4);
  doc.setTextColor(51, 65, 85);
  const words = entry.netTransferInWordsVi || numberToVietnameseWords(entry.netTransferAmount);
  const wordLines = doc.splitTextToSize(
    normalizeUnicode(`Bằng chữ: ${words}`),
    summaryLeftW - 8
  );
  doc.text(wordLines, margin + 4, sy);

  if (hasQr && entry.bankId && entry.bankAccountNo) {
    const qrX = margin + summaryLeftW + 3;
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(qrX, y, qrBlockW, summaryH, 1.5, 1.5, 'FD');

    const qrUrl = generateVietQrUrl(
      entry.bankId,
      entry.bankAccountNo,
      entry.netTransferAmount,
      `Luong ${run.runCode} ${entry.employeeCode}`,
      entry.bankAccountHolder || entry.fullName
    );
    try {
      const qrDataUrl = await fetchImageAsDataUrl(qrUrl);
      if (qrDataUrl) {
        doc.addImage(qrDataUrl, 'PNG', qrX + 4, y + 2, 30, 30);
      }
    } catch {
      // Offline fallback: skip image cleanly
    }
    doc.setFont('Roboto', 'bold');
    doc.setFontSize(6.4);
    doc.setTextColor(71, 85, 105);
    doc.text('Quét VietQR trả lương', qrX + qrBlockW / 2, y + 35.5, { align: 'center' });
  }

  y += summaryH + 4;

  // Optional Commission / Notes Line
  if (entry.notes || (entry.commissionBreakdown && entry.commissionBreakdown.length > 0)) {
    const refs = (entry.commissionBreakdown || [])
      .slice(0, 6)
      .map((c) => `${c.refNumber} (${formatNumberVND(c.commissionAmountVnd)}đ)`)
      .join(', ');
    const noteText = [
      refs ? `Chi tiết thưởng/hoa hồng: ${refs}` : '',
      entry.notes ? `Ghi chú: ${entry.notes}` : '',
    ]
      .filter(Boolean)
      .join('  |  ');
    if (noteText) {
      doc.setFont('Roboto', 'normal');
      doc.setFontSize(7);
      doc.setTextColor(71, 85, 105);
      const noteLines = doc.splitTextToSize(normalizeUnicode(noteText), contentWidth);
      doc.text(noteLines, margin, y);
      y += noteLines.length * 3.4 + 3;
    }
  }

  // 7. 4-Column Signature Block anchored cleanly near bottom
  const sigY = Math.min(Math.max(y + 6, 242), pageHeight - 36);
  const sigColW = contentWidth / 4;
  const sigs = [
    { title: 'NGƯỜI LẬP BIỂU', sub: '(HR / C&B)', name: run.createdBy || '' },
    { title: 'KẾ TOÁN TRƯỞNG', sub: '(Kiểm soát chi)', name: '' },
    { title: 'BAN GIÁM ĐỐC', sub: '(Phê duyệt)', name: run.approvedBy || '' },
    { title: 'NHÂN VIÊN NHẬN LƯƠNG', sub: '(Ký xác nhận)', name: entry.fullName },
  ];

  sigs.forEach((s, i) => {
    const cx = margin + sigColW * i + sigColW / 2;
    doc.setFont('Roboto', 'bold');
    doc.setFontSize(7.4);
    doc.setTextColor(15, 23, 42);
    doc.text(normalizeUnicode(s.title), cx, sigY, { align: 'center' });

    doc.setFont('Roboto', 'italic');
    doc.setFontSize(6.6);
    doc.setTextColor(100, 116, 139);
    doc.text(normalizeUnicode(s.sub), cx, sigY + 3.8, { align: 'center' });

    if (s.name) {
      doc.setFont('Roboto', 'bold');
      doc.setFontSize(7.2);
      doc.setTextColor(30, 41, 59);
      doc.text(normalizeUnicode(s.name), cx, sigY + 21, { align: 'center' });
    }
  });
}

export async function exportPayslipPdf(params: {
  run: PayrollRunRecord;
  entry: PayrollPayslipEntry;
  companyProfile?: CompanyProfile;
}): Promise<void> {
  const { jsPDF } = await import('jspdf');
  const { default: autoTable } = await import('jspdf-autotable');

  const doc = new jsPDF({ orientation: 'p', unit: 'mm', format: 'a4', compress: true });
  await ensureUnicodeFonts(doc);
  await renderSinglePayslipPage(doc, autoTable, params.run, params.entry, params.companyProfile);

  const safeName = params.entry.fullName
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
  doc.save(`PhieuLuong_${params.run.runCode}_${safeName || params.entry.employeeCode}.pdf`);
}

export async function exportBatchPayslipsPdf(params: {
  run: PayrollRunRecord;
  entries?: PayrollPayslipEntry[];
  companyProfile?: CompanyProfile;
}): Promise<void> {
  const list = params.entries && params.entries.length > 0 ? params.entries : params.run.entries;
  if (!list || list.length === 0) return;

  const { jsPDF } = await import('jspdf');
  const { default: autoTable } = await import('jspdf-autotable');

  const doc = new jsPDF({ orientation: 'p', unit: 'mm', format: 'a4', compress: true });
  await ensureUnicodeFonts(doc);

  for (let i = 0; i < list.length; i++) {
    if (i > 0) doc.addPage();
    await renderSinglePayslipPage(doc, autoTable, params.run, list[i], params.companyProfile);
  }

  doc.save(`PhieuLuongHangLoat_${params.run.runCode}_${params.run.periodStart}.pdf`);
}

export async function exportPayrollSummaryExcel(params: {
  run: PayrollRunRecord;
  companyProfile?: CompanyProfile;
}): Promise<void> {
  const XLSX = await import('xlsx');
  const { run, companyProfile } = params;

  // Sheet 1: Full Accounting Payroll Matrix
  const payrollRows = run.entries.map((e, idx) => ({
    STT: idx + 1,
    'Mã NV': e.employeeCode,
    'Họ và tên': e.fullName,
    'Bộ phận': EMPLOYEE_DEPARTMENT_META[e.department]?.vi || e.department,
    'Chức danh': e.jobTitle,
    'Công chuẩn': e.standardWorkUnits,
    'Công thực tế': e.actualWorkUnits,
    'Lương cơ bản tháng': e.baseSalaryMonthly,
    'Lương ngày công': e.baseSalaryProrated,
    'PC Cơm trưa': e.mealAllowance,
    'PC Điện thoại': e.phoneAllowance,
    'PC Xăng xe': e.fuelAllowance,
    'Giờ OT': e.overtimeHours,
    'Tiền OT': e.overtimePay,
    'Số Deal Sales': e.quotesWonCount,
    'Hoa hồng Sales': e.salesCommissionPay,
    'Số lô OPS': e.shipmentsHandledCount,
    'Thưởng lô OPS': e.shipmentBonusPay,
    'Thưởng khác': e.otherBonusPay,
    'Tổng thu nhập (Gross)': e.grossSalary,
    'BHXH/BHYT/BHTN (10.5%)': e.socialInsuranceEmployee,
    'Thuế TNCN': e.personalIncomeTax,
    'Tạm ứng lương': e.salaryAdvanceDeduction,
    'Khấu trừ khác': e.otherDeduction,
    'Tổng khấu trừ': e.totalDeductions,
    'Lương thực lĩnh (Net)': e.netSalary,
    'Hoàn ứng TK Cá nhân': e.personalReimbursementPay,
    'Thực chuyển khoản (VND)': e.netTransferAmount,
    'Trạng thái': e.paymentStatus === 'PAID' ? 'Đã thanh toán' : 'Chờ chi',
    'Ngày chi': e.paidAt || '',
    'UNC / Tham chiếu': e.paymentRef || '',
    'Ghi chú': e.notes || '',
  }));

  // Sheet 2: Corporate Internet Banking Transfer Upload List
  const bankTransferRows = run.entries
    .filter((e) => e.netTransferAmount > 0)
    .map((e, idx) => ({
      STT: idx + 1,
      'Tên người thụ hưởng': (e.bankAccountHolder || e.fullName).toUpperCase(),
      'Số tài khoản': e.bankAccountNo || '',
      'Ngân hàng (Mã)': e.bankId || '',
      'Tên Ngân hàng': e.bankName || '',
      'Số tiền chuyển (VND)': e.netTransferAmount,
      'Nội dung chuyển khoản': `TT Luong ${run.periodLabel} ${e.employeeCode} ${e.fullName}`.slice(
        0,
        120
      ),
      'Bao gồm hoàn ứng (VND)': e.personalReimbursementPay,
      'Công ty chi': companyProfile?.shortName || companyProfile?.name || '',
      'Trạng thái kỳ': PAYROLL_STATUS_META[run.status]?.vi || run.status,
    }));

  const wb = XLSX.utils.book_new();

  const wsMatrix = XLSX.utils.json_to_sheet(payrollRows);
  wsMatrix['!cols'] = [
    { wch: 5 },
    { wch: 10 },
    { wch: 24 },
    { wch: 22 },
    { wch: 24 },
    { wch: 11 },
    { wch: 12 },
    { wch: 16 },
    { wch: 16 },
    { wch: 13 },
    { wch: 13 },
    { wch: 13 },
    { wch: 8 },
    { wch: 14 },
    { wch: 12 },
    { wch: 16 },
    { wch: 10 },
    { wch: 15 },
    { wch: 14 },
    { wch: 18 },
    { wch: 18 },
    { wch: 14 },
    { wch: 14 },
    { wch: 14 },
    { wch: 16 },
    { wch: 18 },
    { wch: 18 },
    { wch: 20 },
    { wch: 14 },
    { wch: 12 },
    { wch: 18 },
    { wch: 26 },
  ];
  XLSX.utils.book_append_sheet(wb, wsMatrix, 'BangLuongTongHop');

  const wsBank = XLSX.utils.json_to_sheet(bankTransferRows);
  wsBank['!cols'] = [
    { wch: 5 },
    { wch: 28 },
    { wch: 20 },
    { wch: 14 },
    { wch: 20 },
    { wch: 20 },
    { wch: 46 },
    { wch: 20 },
    { wch: 24 },
    { wch: 14 },
  ];
  XLSX.utils.book_append_sheet(wb, wsBank, 'DanhSachChuyenKhoan');

  XLSX.writeFile(wb, `BangLuong_${run.runCode}_${run.periodStart}.xlsx`);
}
