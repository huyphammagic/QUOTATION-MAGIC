import QRCode from 'qrcode';
import { ChargeLocation, QuoteCurrency, QuoteData } from '../types/logistics';
import { QuotationTemplate } from '../types/quotationDocument';
import {
  buildQuotationQrPayload,
  resolveTemplateStyles,
  WATERMARK_OPTIONS,
} from '../data/quotationThemes';
import { formatExchangeRate, formatNumber, formatUSD, formatVND } from './formatters';
import { getItemLocation, LEG_ORDERED_LIST, LEG_THEME } from './legTheme';
import { numberToVietnameseWords } from './numberToWords';

const LEG_HEX: Record<ChargeLocation, { bar: string; bg: string; text: string; label: string }> = {
  POL: { bar: '#059669', bg: '#ecfdf5', text: '#065f46', label: '1. ĐẦU XUẤT · POL CHARGES' },
  FREIGHT: { bar: '#1d4ed8', bg: '#eff6ff', text: '#1e40af', label: '2. CƯỚC CHẶNG CHÍNH · MAIN FREIGHT' },
  POD: { bar: '#7c3aed', bg: '#f5f3ff', text: '#5b21b6', label: '3. ĐẦU NHẬP · POD CHARGES' },
  OTHER: { bar: '#d97706', bg: '#fffbeb', text: '#92400e', label: '4. PHÍ KHÁC / DỊCH VỤ · OTHER' },
};

function drawRoundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 2
): string[] {
  const safe = (text || '').trim();
  if (!safe) return [];
  const words = safe.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length === maxLines - 1) break;
    }
  }
  if (current && lines.length < maxLines) {
    let last = current;
    while (last.length > 3 && ctx.measureText(last).width > maxWidth) {
      last = last.slice(0, -2) + '…';
    }
    lines.push(last);
  }
  return lines;
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/**
 * Generates a crisp 2x Retina PNG quotation card directly via native HTML5 Canvas
 * (zero extra dependencies, instant generation, ideal for Zalo / WhatsApp sharing).
 */
export async function exportQuoteToPng(
  quote: QuoteData,
  targetCurrency?: QuoteCurrency,
  template?: QuotationTemplate | null
): Promise<void> {
  const currency: QuoteCurrency = targetCurrency || quote.quoteCurrency || 'USD';
  const isVnd = currency === 'VND';
  const styles = resolveTemplateStyles(template);
  const primary = styles.primaryColor;
  const accent = styles.accentColor;
  const lightBg = styles.lightBgColor;

  const grouped: Array<{ leg: ChargeLocation; items: QuoteData['items'] }> = [];
  if (template?.sections.charges.groupBy === 'NONE') {
    if (quote.items.length > 0) grouped.push({ leg: 'FREIGHT', items: quote.items });
  } else {
    LEG_ORDERED_LIST.forEach((leg) => {
      const items = quote.items.filter((i) => getItemLocation(i) === leg);
      if (items.length > 0) grouped.push({ leg, items });
    });
  }

  // Dynamic height calculation so nothing clips
  const baseWidth = 960;
  const padX = 48;
  const contentW = baseWidth - padX * 2;
  const rowH = 38;
  const groupHeaderH = 32;
  const maxRenderedRows = Math.min(quote.items.length, 32);
  const totalGroupRows = grouped.length * groupHeaderH;
  const overflowNoteH = quote.items.length > 32 ? 28 : 0;
  const tableH = 36 + totalGroupRows + maxRenderedRows * rowH + overflowNoteH;

  const headerH = 128;
  const titleH = 62;
  const routeH = styles.showRouteStrip ? 74 : 0;
  const infoBoxH = 112;
  const totalsH = 116;
  const termsH = 128;
  const footerH = 74;

  const totalHeight =
    20 + headerH + titleH + routeH + 16 + infoBoxH + 22 + tableH + 22 + totalsH + 20 + termsH + 20 + footerH;

  const dpr = 2;
  const canvas = document.createElement('canvas');
  canvas.width = baseWidth * dpr;
  canvas.height = totalHeight * dpr;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Không thể khởi tạo canvas xuất ảnh.');
  ctx.scale(dpr, dpr);

  const fontStack = 'Inter, "Segoe UI", Roboto, system-ui, -apple-system, sans-serif';

  // White page backdrop
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, baseWidth, totalHeight);

  // Subtle top accent band
  const grad = ctx.createLinearGradient(0, 0, baseWidth, 0);
  grad.addColorStop(0, primary);
  grad.addColorStop(1, accent);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, baseWidth, 10);

  let y = 30;

  // Header: Logo + Company Name | Quote Ref Box
  let textStartX = padX;
  if (styles.logoDataUrl) {
    const logoImg = await loadImage(styles.logoDataUrl);
    if (logoImg) {
      const ratio = logoImg.width / Math.max(1, logoImg.height);
      const drawH = 54;
      const drawW = Math.min(110, drawH * ratio);
      ctx.drawImage(logoImg, padX, y + 4, drawW, drawH);
      textStartX = padX + drawW + 18;
    }
  } else {
    drawRoundRect(ctx, padX, y + 4, 48, 48, 10);
    ctx.fillStyle = primary;
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 20px ${fontStack}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const initials = (quote.company.shortName || quote.company.name || 'LQ')
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0])
      .join('')
      .toUpperCase();
    ctx.fillText(initials || 'LQ', padX + 24, y + 29);
    textStartX = padX + 64;
  }

  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = primary;
  ctx.font = `800 20px ${fontStack}`;
  const compNameLines = wrapText(ctx, quote.company.name || 'LOGISTICS COMPANY', 520, 1);
  ctx.fillText(compNameLines[0] || '', textStartX, y + 4);

  if (quote.company.englishName) {
    ctx.fillStyle = '#64748b';
    ctx.font = `italic 500 12.5px ${fontStack}`;
    ctx.fillText(wrapText(ctx, quote.company.englishName, 520, 1)[0] || '', textStartX, y + 30);
  }
  ctx.fillStyle = '#475569';
  ctx.font = `400 12px ${fontStack}`;
  if (quote.company.address) {
    ctx.fillText(wrapText(ctx, `ĐC: ${quote.company.address}`, 540, 1)[0] || '', textStartX, y + 50);
  }
  const contactLine = [
    quote.company.taxId ? `MST: ${quote.company.taxId}` : '',
    quote.company.phone ? `Hotline: ${quote.company.phone}` : '',
    quote.company.email ? `Email: ${quote.company.email}` : '',
  ]
    .filter(Boolean)
    .join('  •  ');
  ctx.fillText(wrapText(ctx, contactLine, 540, 1)[0] || '', textStartX, y + 68);

  // Right Quote Meta Card
  const metaW = 240;
  const metaX = baseWidth - padX - metaW;
  drawRoundRect(ctx, metaX, y, metaW, 88, 10);
  ctx.fillStyle = lightBg;
  ctx.fill();
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = '#64748b';
  ctx.font = `700 10px ${fontStack}`;
  ctx.fillText('MÃ BÁO GIÁ / REF', metaX + 14, y + 12);
  ctx.fillStyle = primary;
  ctx.font = `800 15px ui-monospace, SFMono-Regular, Menlo, monospace`;
  ctx.fillText(quote.quoteNumber, metaX + 14, y + 26);

  ctx.fillStyle = '#475569';
  ctx.font = `500 11.5px ${fontStack}`;
  ctx.fillText(`Ngày: ${quote.createdDate}`, metaX + 14, y + 49);
  ctx.fillStyle = '#b45309';
  ctx.fillText(`Hiệu lực: ${quote.terms.validityDate}`, metaX + 14, y + 65);

  // Divider
  y += 108;
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(padX, y);
  ctx.lineTo(baseWidth - padX, y);
  ctx.stroke();

  // Title Row
  y += 18;
  const titleVi = template?.sections.header.titleVi || 'BẢNG BÁO GIÁ DỊCH VỤ LOGISTICS';
  const titleEn = template?.sections.header.titleEn || 'FREIGHT & LOGISTICS QUOTATION';
  ctx.fillStyle = '#0f172a';
  ctx.font = `800 22px ${fontStack}`;
  ctx.textAlign = 'center';
  ctx.fillText(titleVi, baseWidth / 2, y);
  ctx.fillStyle = '#64748b';
  ctx.font = `italic 500 12px ${fontStack}`;
  ctx.fillText(`${titleEn}  •  ${isVnd ? 'CURRENCY: VND' : 'CURRENCY: USD'}`, baseWidth / 2, y + 28);
  ctx.textAlign = 'left';

  y += titleH;

  // Route Strip
  if (styles.showRouteStrip) {
    drawRoundRect(ctx, padX, y, contentW, 60, 10);
    ctx.fillStyle = primary;
    ctx.fill();

    // POL
    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    ctx.font = `700 9.5px ${fontStack}`;
    ctx.fillText('CẢNG ĐI (POL)', padX + 20, y + 11);
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 14px ${fontStack}`;
    ctx.fillText(wrapText(ctx, quote.shipment.pol || 'Origin Port', 250, 1)[0] || '', padX + 20, y + 28);

    // Center specs pill
    const centerText = [
      (quote.shipment?.mode || 'SEA_FCL').replace('_', ' '),
      quote.shipment.containerType,
      quote.shipment.transitTime ? `T/T: ${quote.shipment.transitTime}` : '',
      quote.shipment.freeTime ? `FT: ${quote.shipment.freeTime}` : '',
    ]
      .filter(Boolean)
      .join('  •  ');
    ctx.textAlign = 'center';
    ctx.fillStyle = '#e0f2fe';
    ctx.font = `600 11px ${fontStack}`;
    ctx.fillText(centerText, baseWidth / 2, y + 16);

    // Arrow line
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(baseWidth / 2 - 120, y + 38);
    ctx.lineTo(baseWidth / 2 + 120, y + 38);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(baseWidth / 2 + 122, y + 38);
    ctx.lineTo(baseWidth / 2 + 113, y + 33);
    ctx.lineTo(baseWidth / 2 + 113, y + 43);
    ctx.closePath();
    ctx.fill();

    // POD
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    ctx.font = `700 9.5px ${fontStack}`;
    ctx.fillText(`CẢNG ĐÍCH (POD)  •  ${quote.terms.incoterm} 2020`, baseWidth - padX - 20, y + 11);
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 14px ${fontStack}`;
    ctx.fillText(wrapText(ctx, quote.shipment.pod || 'Destination Port', 250, 1)[0] || '', baseWidth - padX - 20, y + 28);
    ctx.textAlign = 'left';

    y += routeH;
  }

  // Customer & Shipment Cards
  y += 14;
  const cardGap = 16;
  const cardW = (contentW - cardGap) / 2;
  drawRoundRect(ctx, padX, y, cardW, infoBoxH, 10);
  ctx.fillStyle = '#f8fafc';
  ctx.fill();
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = accent;
  ctx.font = `800 10.5px ${fontStack}`;
  ctx.fillText('KÍNH GỬI / CUSTOMER', padX + 16, y + 14);
  ctx.fillStyle = '#0f172a';
  ctx.font = `700 13px ${fontStack}`;
  ctx.fillText(wrapText(ctx, quote.customer.companyName || 'Khách hàng', cardW - 32, 1)[0] || '', padX + 16, y + 33);
  ctx.fillStyle = '#475569';
  ctx.font = `400 11.5px ${fontStack}`;
  ctx.fillText(`Liên hệ: ${quote.customer.contactPerson || quote.customer.customerName || 'N/A'}`, padX + 16, y + 54);
  ctx.fillText(`MST: ${quote.customer.taxId || 'N/A'}  •  SĐT: ${quote.customer.phone || 'N/A'}`, padX + 16, y + 72);
  ctx.fillText(wrapText(ctx, `Email: ${quote.customer.email || 'N/A'}`, cardW - 32, 1)[0] || '', padX + 16, y + 90);

  const shipX = padX + cardW + cardGap;
  drawRoundRect(ctx, shipX, y, cardW, infoBoxH, 10);
  ctx.fillStyle = '#f8fafc';
  ctx.fill();
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = accent;
  ctx.font = `800 10.5px ${fontStack}`;
  ctx.fillText('THÔNG TIN LÔ HÀNG / SHIPMENT', shipX + 16, y + 14);
  ctx.fillStyle = '#0f172a';
  ctx.font = `700 13px ${fontStack}`;
  ctx.fillText(
    wrapText(ctx, `${quote.shipment.commodity || 'General Cargo'}`, cardW - 32, 1)[0] || '',
    shipX + 16,
    y + 33
  );
  ctx.fillStyle = '#475569';
  ctx.font = `400 11.5px ${fontStack}`;
  ctx.fillText(
    `Quy cách: ${quote.shipment.quantity} × ${quote.shipment.containerType}`,
    shipX + 16,
    y + 54
  );
  ctx.fillText(
    `GW: ${formatNumber(quote.shipment.grossWeightKg)} KGS  •  CBM: ${formatNumber(quote.shipment.volumeCbm)}  •  CW: ${formatNumber(quote.shipment.chargeableWeight)}`,
    shipX + 16,
    y + 72
  );
  ctx.fillText(
    `Hãng vận chuyển: ${quote.shipment.carrier || 'Theo lịch tàu/bay'}  •  Incoterm: ${quote.terms.incoterm}`,
    shipX + 16,
    y + 90
  );

  y += infoBoxH + 22;

  // Table header
  const cols = {
    idx: padX + 20,
    desc: padX + 46,
    qty: padX + 462,
    unit: padX + 520,
    price: padX + 615,
    vat: padX + 688,
    total: baseWidth - padX - 14,
  };

  drawRoundRect(ctx, padX, y, contentW, 36, 6);
  ctx.fillStyle = primary;
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.font = `700 11px ${fontStack}`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  ctx.fillText('#', cols.idx, y + 18);
  ctx.textAlign = 'left';
  ctx.fillText('HẠNG MỤC CHI PHÍ (DESCRIPTION)', cols.desc, y + 18);
  ctx.textAlign = 'right';
  ctx.fillText('SL', cols.qty, y + 18);
  ctx.textAlign = 'center';
  ctx.fillText('ĐVT', cols.unit, y + 18);
  ctx.textAlign = 'right';
  ctx.fillText('ĐƠN GIÁ', cols.price, y + 18);
  ctx.textAlign = 'center';
  ctx.fillText('VAT', cols.vat, y + 18);
  ctx.textAlign = 'right';
  ctx.fillText(`THÀNH TIỀN (${currency})`, cols.total, y + 18);
  y += 36;

  let renderedCount = 0;
  for (const grp of grouped) {
    const legStyle = LEG_HEX[grp.leg];
    const subtotalVal = isVnd
      ? grp.items.reduce((s, i) => s + i.amountVnd, 0)
      : grp.items.reduce((s, i) => s + i.amountUsd, 0);

    // Group header
    ctx.fillStyle = legStyle.bg;
    ctx.fillRect(padX, y, contentW, groupHeaderH);
    if (styles.showLegAccentBars) {
      ctx.fillStyle = legStyle.bar;
      ctx.fillRect(padX, y, 4, groupHeaderH);
    }
    ctx.fillStyle = legStyle.text;
    ctx.font = `800 11px ${fontStack}`;
    ctx.textAlign = 'left';
    ctx.fillText(
      template?.sections.charges.groupBy === 'NONE'
        ? 'CHI TIẾT CƯỚC PHÍ & PHỤ PHÍ'
        : `${LEG_THEME[grp.leg].shortCode} · ${legStyle.label}`,
      padX + 14,
      y + groupHeaderH / 2
    );
    ctx.textAlign = 'right';
    ctx.font = `800 11.5px ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.fillText(isVnd ? formatVND(subtotalVal) : formatUSD(subtotalVal), cols.total, y + groupHeaderH / 2);
    y += groupHeaderH;

    for (let i = 0; i < grp.items.length; i++) {
      if (renderedCount >= maxRenderedRows) break;
      const item = grp.items[i];
      const isAlt = i % 2 === 1;
      ctx.fillStyle = isAlt ? '#f8fafc' : '#ffffff';
      ctx.fillRect(padX, y, contentW, rowH);
      if (styles.showLegAccentBars) {
        ctx.fillStyle = legStyle.bar;
        ctx.globalAlpha = 0.5;
        ctx.fillRect(padX, y, 3, rowH);
        ctx.globalAlpha = 1;
      }
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(padX, y + rowH);
      ctx.lineTo(baseWidth - padX, y + rowH);
      ctx.stroke();

      ctx.fillStyle = '#64748b';
      ctx.font = `500 11px ${fontStack}`;
      ctx.textAlign = 'center';
      ctx.fillText(String(renderedCount + 1), cols.idx, y + rowH / 2);

      ctx.textAlign = 'left';
      ctx.fillStyle = '#0f172a';
      ctx.font = `600 11.5px ${fontStack}`;
      const descText = wrapText(ctx, item.description, 385, 1)[0] || '';
      ctx.fillText(descText, cols.desc, y + rowH / 2 - (item.note ? 5 : 0));
      if (item.note) {
        ctx.fillStyle = '#64748b';
        ctx.font = `italic 400 9.5px ${fontStack}`;
        ctx.fillText(wrapText(ctx, item.note, 385, 1)[0] || '', cols.desc, y + rowH / 2 + 8);
      }

      ctx.textAlign = 'right';
      ctx.fillStyle = '#1e293b';
      ctx.font = `600 11.5px ui-monospace, SFMono-Regular, Menlo, monospace`;
      ctx.fillText(formatNumber(item.quantity), cols.qty, y + rowH / 2);

      ctx.textAlign = 'center';
      ctx.font = `500 10.5px ${fontStack}`;
      ctx.fillStyle = '#475569';
      ctx.fillText(item.unit, cols.unit, y + rowH / 2);

      ctx.textAlign = 'right';
      ctx.font = `500 11px ui-monospace, SFMono-Regular, Menlo, monospace`;
      ctx.fillStyle = '#334155';
      ctx.fillText(
        item.currency === 'USD' ? formatUSD(item.unitPrice) : formatVND(item.unitPrice, ''),
        cols.price,
        y + rowH / 2
      );

      ctx.textAlign = 'center';
      ctx.fillStyle = '#64748b';
      ctx.font = `500 10.5px ${fontStack}`;
      ctx.fillText(`${item.vatRate}%`, cols.vat, y + rowH / 2);

      ctx.textAlign = 'right';
      ctx.fillStyle = '#0f172a';
      ctx.font = `700 11.5px ui-monospace, SFMono-Regular, Menlo, monospace`;
      ctx.fillText(
        isVnd ? formatVND(item.amountVnd) : formatUSD(item.amountUsd),
        cols.total,
        y + rowH / 2
      );

      y += rowH;
      renderedCount++;
    }
  }

  if (quote.items.length > maxRenderedRows) {
    ctx.fillStyle = '#f1f5f9';
    ctx.fillRect(padX, y, contentW, overflowNoteH);
    ctx.fillStyle = '#475569';
    ctx.font = `italic 500 11px ${fontStack}`;
    ctx.textAlign = 'center';
    ctx.fillText(
      `+ ${quote.items.length - maxRenderedRows} hạng mục phí khác — Vui lòng xem bản PDF đầy đủ.`,
      baseWidth / 2,
      y + overflowNoteH / 2
    );
    y += overflowNoteH;
  }

  // Totals Section
  y += 20;
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';

  // Left: Exchange rate & Words
  ctx.fillStyle = '#64748b';
  ctx.font = `italic 500 11.5px ${fontStack}`;
  ctx.fillText(
    `Tỷ giá áp dụng: 1 USD = ${formatExchangeRate(quote.exchangeRate)} VND`,
    padX,
    y + 10
  );
  if (styles.showAmountInWords) {
    ctx.fillStyle = '#334155';
    ctx.font = `600 11px ${fontStack}`;
    ctx.fillText('Số tiền bằng chữ (VND):', padX, y + 34);
    ctx.fillStyle = '#0f172a';
    ctx.font = `italic 500 11.5px ${fontStack}`;
    const wordLines = wrapText(ctx, numberToVietnameseWords(Math.round(quote.grandTotalVnd)), 460, 2);
    wordLines.forEach((line, idx) => ctx.fillText(line, padX, y + 52 + idx * 17));
  }

  // Right: Totals Card
  const totW = 350;
  const totX = baseWidth - padX - totW;
  drawRoundRect(ctx, totX, y, totW, totalsH, 10);
  ctx.fillStyle = lightBg;
  ctx.fill();
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = '#475569';
  ctx.font = `500 12px ${fontStack}`;
  ctx.fillText('Cộng trước VAT (Subtotal)', totX + 18, y + 16);
  ctx.textAlign = 'right';
  ctx.font = `600 12px ui-monospace, SFMono-Regular, Menlo, monospace`;
  ctx.fillText(
    isVnd ? formatVND(quote.subtotalVnd) : formatUSD(quote.subtotalUsd),
    totX + totW - 18,
    y + 16
  );

  ctx.textAlign = 'left';
  ctx.font = `500 12px ${fontStack}`;
  ctx.fillText('Thuế GTGT (VAT)', totX + 18, y + 38);
  ctx.textAlign = 'right';
  ctx.font = `600 12px ui-monospace, SFMono-Regular, Menlo, monospace`;
  ctx.fillText(
    isVnd ? formatVND(quote.vatTotalVnd) : formatUSD(quote.vatTotalUsd),
    totX + totW - 18,
    y + 38
  );

  ctx.strokeStyle = '#cbd5e1';
  ctx.beginPath();
  ctx.moveTo(totX + 18, y + 60);
  ctx.lineTo(totX + totW - 18, y + 60);
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = primary;
  ctx.font = `800 13px ${fontStack}`;
  ctx.fillText(`TỔNG CỘNG (${currency})`, totX + 18, y + 72);
  ctx.textAlign = 'right';
  ctx.font = `800 18px ui-monospace, SFMono-Regular, Menlo, monospace`;
  ctx.fillText(
    isVnd ? formatVND(quote.grandTotalVnd) : formatUSD(quote.grandTotalUsd),
    totX + totW - 18,
    y + 69
  );
  ctx.fillStyle = '#64748b';
  ctx.font = `500 11px ui-monospace, SFMono-Regular, Menlo, monospace`;
  ctx.fillText(
    `≈ ${isVnd ? formatUSD(quote.grandTotalUsd) : formatVND(quote.grandTotalVnd)}`,
    totX + totW - 18,
    y + 93
  );

  // Terms & Bank + QR
  y += totalsH + 20;
  const qrBoxSize = styles.showQrCode ? 104 : 0;
  const termsLeftW = contentW - (qrBoxSize ? qrBoxSize + 24 : 0);

  drawRoundRect(ctx, padX, y, termsLeftW, termsH, 10);
  ctx.fillStyle = '#f8fafc';
  ctx.fill();
  ctx.strokeStyle = '#e2e8f0';
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = primary;
  ctx.font = `800 11px ${fontStack}`;
  ctx.fillText('ĐIỀU KHOẢN & CHUYỂN KHOẢN', padX + 16, y + 14);

  ctx.fillStyle = '#334155';
  ctx.font = `500 11px ${fontStack}`;
  ctx.fillText(
    wrapText(ctx, `Thanh toán: ${quote.terms.paymentTerm || 'Theo thỏa thuận'}`, termsLeftW - 32, 1)[0] || '',
    padX + 16,
    y + 34
  );
  const exclLines = wrapText(
    ctx,
    (quote.terms.exclusionsNotes || '').replace(/\n+/g, ' • '),
    termsLeftW - 32,
    2
  );
  ctx.fillStyle = '#64748b';
  exclLines.forEach((line, idx) => ctx.fillText(line, padX + 16, y + 54 + idx * 16));

  const bankStr =
    quote.terms.bankAccountInfo ||
    (quote.company.bankName
      ? `${quote.company.bankName} • STK: ${quote.company.bankAccountNo} • ${quote.company.bankAccountHolder}`
      : '');
  if (bankStr) {
    ctx.fillStyle = '#0f172a';
    ctx.font = `600 10.5px ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.fillText(wrapText(ctx, `TKNH: ${bankStr.replace(/\n+/g, ' ')}`, termsLeftW - 32, 1)[0] || '', padX + 16, y + 96);
  }

  if (styles.showQrCode) {
    const qrX = baseWidth - padX - qrBoxSize;
    drawRoundRect(ctx, qrX, y + 6, qrBoxSize, qrBoxSize + 14, 10);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.strokeStyle = '#cbd5e1';
    ctx.stroke();

    try {
      const payload = buildQuotationQrPayload(quote, currency, styles.qrMode);
      const qrDataUrl = await QRCode.toDataURL(payload, { width: 200, margin: 1, errorCorrectionLevel: 'M' });
      const qrImg = await loadImage(qrDataUrl);
      if (qrImg) {
        ctx.drawImage(qrImg, qrX + 8, y + 12, qrBoxSize - 16, qrBoxSize - 16);
      }
    } catch {
      // Ignore QR fallback safely
    }
    ctx.fillStyle = '#64748b';
    ctx.font = `700 9px ${fontStack}`;
    ctx.textAlign = 'center';
    ctx.fillText(
      styles.qrMode === 'BANK_PAYMENT' ? 'QUÉT CK' : styles.qrMode === 'CONTACT_CARD' ? 'LIÊN HỆ' : 'MÃ BÁO GIÁ',
      qrX + qrBoxSize / 2,
      y + qrBoxSize + 4
    );
    ctx.textAlign = 'left';
  }

  // Footer contact strip
  y += termsH + 18;
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(padX, y, contentW, 1);
  y += 14;

  ctx.fillStyle = '#0f172a';
  ctx.font = `700 12px ${fontStack}`;
  ctx.fillText(
    `Phụ trách: ${quote.company.salesRepName || 'Sales Executive'}${quote.company.salesRepTitle ? ` (${quote.company.salesRepTitle})` : ''}`,
    padX,
    y + 4
  );
  ctx.fillStyle = '#475569';
  ctx.font = `500 11px ${fontStack}`;
  ctx.fillText(
    [quote.company.salesRepPhone && `Tel/Zalo: ${quote.company.salesRepPhone}`, quote.company.salesRepEmail && `Email: ${quote.company.salesRepEmail}`]
      .filter(Boolean)
      .join('  •  '),
    padX,
    y + 24
  );
  ctx.textAlign = 'right';
  ctx.fillStyle = '#94a3b8';
  ctx.font = `italic 500 10px ${fontStack}`;
  ctx.fillText(
    template?.sections.footer.customFooterText || 'LogiQuote Enterprise Quotation',
    baseWidth - padX,
    y + 16
  );
  ctx.textAlign = 'left';

  // Watermark overlay (subtle rotated text)
  const wmOpt = WATERMARK_OPTIONS.find((w) => w.value === styles.watermark);
  const wmText = styles.customWatermarkText || (wmOpt ? wmOpt.text : '');
  if (wmText && styles.watermark !== 'NONE') {
    ctx.save();
    ctx.translate(baseWidth / 2, totalHeight / 2);
    ctx.rotate(-0.42);
    ctx.globalAlpha = 0.08;
    ctx.fillStyle = wmOpt?.colorHex || '#64748b';
    ctx.font = `900 96px ${fontStack}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(wmText.toUpperCase(), 0, 0);
    ctx.restore();
  }

  // Trigger PNG download
  const dataUrl = canvas.toDataURL('image/png');
  const link = document.createElement('a');
  link.download = `${quote.quoteNumber}_Quotation_${currency}.png`;
  link.href = dataUrl;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
