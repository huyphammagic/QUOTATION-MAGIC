import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  Anchor,
  ArrowRight,
  Building2,
  Clock,
  Plane,
  ShieldCheck,
  Ship,
  Truck,
} from 'lucide-react';
import { ChargeLocation, LineItem, QuoteCurrency, QuoteData } from '../../types/logistics';
import { QuotationTemplate } from '../../types/quotationDocument';
import {
  buildQuotationQrPayload,
  QR_MODE_OPTIONS,
  resolveTemplateStyles,
  WATERMARK_OPTIONS,
} from '../../data/quotationThemes';
import { formatExchangeRate, formatNumber, formatUSD, formatVND } from '../../utils/formatters';
import { getItemLocation, LEG_ORDERED_LIST, LEG_THEME } from '../../utils/legTheme';
import { numberToVietnameseWords } from '../../utils/numberToWords';

export interface QuotationA4SheetProps {
  quote: QuoteData;
  currency: QuoteCurrency;
  template?: QuotationTemplate | null;
  className?: string;
}

const LEG_HEX: Record<ChargeLocation, { bar: string; bg: string; text: string }> = {
  POL: { bar: '#059669', bg: '#ecfdf5', text: '#065f46' },
  FREIGHT: { bar: '#1d4ed8', bg: '#eff6ff', text: '#1e40af' },
  POD: { bar: '#7c3aed', bg: '#f5f3ff', text: '#5b21b6' },
  OTHER: { bar: '#d97706', bg: '#fffbeb', text: '#92400e' },
};

const CATEGORY_TITLES: Record<string, string> = {
  FREIGHT: 'CƯỚC VẬN CHUYỂN (FREIGHT)',
  LOCAL_CHARGE: 'PHÍ TẠI CẢNG (LOCAL CHARGES)',
  SURCHARGE: 'PHỤ PHÍ (SURCHARGES)',
  CUSTOMS: 'THỦ TỤC HẢI QUAN (CUSTOMS)',
  TRUCKING: 'VẬN TẢI NỘI ĐỊA (TRUCKING)',
  HANDLING: 'BỐC XẾP & KHO BÃI (HANDLING)',
  OTHER: 'DỊCH VỤ KHÁC (OTHER)',
};

function getModeIcon(mode: QuoteData['shipment']['mode']) {
  if (mode === 'AIR_FREIGHT') return <Plane className="w-3.5 h-3.5" />;
  if (mode === 'INLAND_TRUCKING') return <Truck className="w-3.5 h-3.5" />;
  if (mode === 'SEA_FCL' || mode === 'SEA_LCL') return <Ship className="w-3.5 h-3.5" />;
  return <Anchor className="w-3.5 h-3.5" />;
}

export const QuotationA4Sheet: React.FC<QuotationA4SheetProps> = React.memo(
  ({ quote, currency, template, className = '' }) => {
    const styles = useMemo(() => resolveTemplateStyles(template), [template]);
    const isVnd = currency === 'VND';
    const [qrDataUrl, setQrDataUrl] = useState<string>('');

    const sec = template?.sections;
    const groupBy = sec?.charges.groupBy || 'LOCATION';
    const isCompact = styles.fontSizeScale === 'compact';
    const isSpacious = styles.fontSizeScale === 'spacious';

    const radiusCls =
      styles.borderRadiusStyle === 'sharp'
        ? 'rounded-none'
        : styles.borderRadiusStyle === 'soft'
        ? 'rounded-2xl'
        : 'rounded-lg';

    const fontStyleClass =
      styles.fontFamily === 'times'
        ? 'font-serif'
        : styles.fontFamily === 'courier'
        ? 'font-mono'
        : 'font-sans';

    const padClass = isCompact
      ? 'p-5 sm:p-6 space-y-3 text-[10.5px] leading-snug'
      : isSpacious
      ? 'p-8 sm:p-10 space-y-6 text-[12px] leading-relaxed'
      : 'p-6 sm:p-8 space-y-4.5 text-[11px] leading-normal';

    const cellPad = isCompact ? 'px-1.5 py-1' : isSpacious ? 'px-2.5 py-2.5' : 'px-2 py-1.5';

    // Generate QR Code lazily when enabled or quote/currency/mode changes
    const qrPayload = useMemo(
      () => (styles.showQrCode ? buildQuotationQrPayload(quote, currency, styles.qrMode) : ''),
      [quote, currency, styles.showQrCode, styles.qrMode]
    );

    useEffect(() => {
      if (!qrPayload) {
        setQrDataUrl('');
        return;
      }
      let cancelled = false;
      QRCode.toDataURL(qrPayload, {
        width: 180,
        margin: 1,
        color: { dark: '#0f172a', light: '#ffffff' },
        errorCorrectionLevel: 'M',
      })
        .then((url) => {
          if (!cancelled) setQrDataUrl(url);
        })
        .catch(() => {
          if (!cancelled) setQrDataUrl('');
        });
      return () => {
        cancelled = true;
      };
    }, [qrPayload]);

    // Group line items cleanly
    const groupedSections = useMemo(() => {
      if (groupBy === 'NONE') {
        return quote.items.length > 0
          ? [{ key: 'ALL', title: 'CHI TIẾT CƯỚC PHÍ & PHỤ PHÍ', leg: 'FREIGHT' as ChargeLocation, items: quote.items }]
          : [];
      }
      if (groupBy === 'CATEGORY') {
        const map = new Map<string, LineItem[]>();
        quote.items.forEach((item) => {
          const cat = item.category || 'OTHER';
          const list = map.get(cat) || [];
          list.push(item);
          map.set(cat, list);
        });
        return Array.from(map.entries()).map(([cat, items]) => ({
          key: cat,
          title: CATEGORY_TITLES[cat] || cat,
          leg: getItemLocation(items[0]),
          items,
        }));
      }
      const locTitles: Record<ChargeLocation, string> = {
        POL: `1. ĐẦU XUẤT · POL (${quote.shipment.pol || 'ORIGIN'})`,
        FREIGHT: `2. CƯỚC CHẶNG CHÍNH · ${(quote.shipment?.mode || 'SEA_FCL').replace('_', ' ')}`,
        POD: `3. ĐẦU NHẬP · POD (${quote.shipment.pod || 'DESTINATION'})`,
        OTHER: '4. PHÍ DỊCH VỤ KHÁC · OTHER',
      };
      return LEG_ORDERED_LIST.map((leg) => ({
        key: leg,
        title: locTitles[leg],
        leg,
        items: quote.items.filter((i) => getItemLocation(i) === leg),
      })).filter((g) => g.items.length > 0);
    }, [quote.items, quote.shipment.pol, quote.shipment.pod, quote.shipment.mode, groupBy]);

    const wmOpt = WATERMARK_OPTIONS.find((w) => w.value === styles.watermark);
    const wmText = styles.customWatermarkText?.trim() || (wmOpt ? wmOpt.text : '');
    const qrCaption = QR_MODE_OPTIONS.find((q) => q.value === styles.qrMode)?.caption || 'Quét mã QR';

    const showUnitCol = sec?.charges.showUnitColumn !== false;
    const showVatCol = sec?.charges.showVatColumn !== false;
    const showCurrCol = sec?.charges.showCurrencyColumn !== false;
    const showNotes = sec?.charges.showNotes !== false;
    const showBorders = styles.showBorders;
    const tableBorderCls =
      styles.tableTheme === 'plain' || !showBorders ? 'border-b border-slate-200' : 'border border-slate-200';

    const companyInitials = (quote.company.shortName || quote.company.name || 'LQ')
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0])
      .join('')
      .toUpperCase();

    const bankInfoText =
      quote.terms.bankAccountInfo ||
      (quote.company.bankName
        ? `Ngân hàng: ${quote.company.bankName}\nSố TK: ${quote.company.bankAccountNo}\nChủ TK: ${quote.company.bankAccountHolder}${
            quote.company.bankSwiftCode ? `\nSWIFT: ${quote.company.bankSwiftCode}` : ''
          }`
        : '');

    const titleVi = sec?.header.titleVi || 'BẢNG BÁO GIÁ DỊCH VỤ LOGISTICS';
    const titleEn = sec?.header.titleEn || 'FREIGHT & LOGISTICS QUOTATION';

    // Count columns dynamically for colSpan
    let totalCols = 6; // #, Desc, SL, UnitPrice, PrimaryTotal, SecondaryTotal
    if (showUnitCol) totalCols++;
    if (showVatCol) totalCols++;
    if (showCurrCol) totalCols++;

    return (
      <div
        className={`relative w-full max-w-[794px] mx-auto bg-white text-slate-800 shadow-lg border border-slate-200 overflow-hidden print:shadow-none print:border-0 print:max-w-none print:rounded-none ${radiusCls} ${fontStyleClass} ${className}`}
      >
        {/* Top Brand Accent Strip */}
        {styles.headerStyle === 'gradient' ? (
          <div
            className="h-2.5 w-full"
            style={{
              background: `linear-gradient(90deg, ${styles.primaryColor} 0%, ${styles.accentColor} 100%)`,
            }}
          />
        ) : styles.headerStyle === 'minimal' ? (
          <div className="h-1 w-full" style={{ backgroundColor: styles.primaryColor }} />
        ) : (
          <div className="h-2 w-full flex">
            <div className="flex-1" style={{ backgroundColor: styles.primaryColor }} />
            <div className="w-28" style={{ backgroundColor: styles.accentColor }} />
          </div>
        )}

        {/* Watermark Overlay */}
        {wmText && styles.watermark !== 'NONE' && (
          <div
            aria-hidden="true"
            className="pointer-events-none select-none absolute inset-0 flex items-center justify-center z-10 overflow-hidden"
          >
            <div
              className="font-black uppercase tracking-[0.22em] -rotate-[24deg] whitespace-nowrap"
              style={{
                fontSize: 'clamp(42px, 7vw, 76px)',
                color: wmOpt?.colorHex || '#64748b',
                opacity: 0.085,
              }}
            >
              {wmText}
            </div>
          </div>
        )}

        {/* Document Canvas */}
        <div className={`relative z-20 ${padClass}`}>
          {/* 1. Balanced 3-Part Corporate Header */}
          <header
            className={`pb-3.5 border-b ${
              styles.headerStyle === 'minimal' ? 'border-slate-300' : 'border-slate-200'
            } flex flex-col sm:flex-row justify-between items-start gap-4`}
          >
            <div className="flex items-start gap-3 flex-1 min-w-0">
              {sec?.header.showLogo !== false && (
                styles.logoDataUrl ? (
                  <img
                    src={styles.logoDataUrl}
                    alt="Company logo"
                    className={`object-contain shrink-0 ${isCompact ? 'h-10 max-w-[96px]' : 'h-12 max-w-[118px]'}`}
                  />
                ) : (
                  <div
                    className={`shrink-0 flex items-center justify-center text-white font-black tracking-tight shadow-xs ${radiusCls} ${
                      isCompact ? 'w-10 h-10 text-sm' : 'w-12 h-12 text-base'
                    }`}
                    style={{ backgroundColor: styles.primaryColor }}
                  >
                    {companyInitials || <Building2 className="w-5 h-5" />}
                  </div>
                )
              )}

              <div className="min-w-0 space-y-0.5">
                <h1
                  className={`font-extrabold uppercase tracking-tight leading-tight ${
                    isCompact ? 'text-sm' : isSpacious ? 'text-lg' : 'text-base'
                  }`}
                  style={{ color: styles.primaryColor }}
                >
                  {quote.company.name}
                </h1>
                {sec?.header.showEnglishName !== false && quote.company.englishName && (
                  <p className="text-[10.5px] text-slate-500 italic leading-tight">{quote.company.englishName}</p>
                )}
                <div className="text-[10px] text-slate-600 pt-0.5 space-y-0.5">
                  {quote.company.address && <p>{quote.company.address}</p>}
                  {sec?.header.showContact !== false && (
                    <p className="flex flex-wrap gap-x-2 gap-y-0.5">
                      {sec?.header.showTaxId !== false && quote.company.taxId && (
                        <span>
                          MST: <strong className="font-mono text-slate-800">{quote.company.taxId}</strong>
                        </span>
                      )}
                      {quote.company.phone && <span>Tel: {quote.company.phone}</span>}
                      {quote.company.email && <span>Email: {quote.company.email}</span>}
                      {quote.company.website && <span>Web: {quote.company.website}</span>}
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* Right Reference Metadata Card */}
            <div
              className={`shrink-0 min-w-[196px] border px-3 py-2 text-left sm:text-right ${radiusCls}`}
              style={{
                backgroundColor: styles.headerStyle === 'minimal' ? '#ffffff' : styles.lightBgColor,
                borderColor: styles.headerStyle === 'minimal' ? '#d4d4d8' : '#cbd5e1',
              }}
            >
              <div className="text-[9px] font-bold uppercase tracking-wider text-slate-500">
                Mã báo giá / Quote Ref
              </div>
              <div className="font-mono font-extrabold text-[13px] tracking-tight" style={{ color: styles.primaryColor }}>
                {quote.quoteNumber}
              </div>
              <div className="mt-1 space-y-0.5 text-[10px] text-slate-600">
                <div>Ngày lập: <span className="font-semibold text-slate-800 tabular-nums">{quote.createdDate}</span></div>
                <div className="text-amber-700 font-semibold">
                  Hiệu lực: <span className="tabular-nums">{quote.terms.validityDate}</span>
                </div>
              </div>
              <div className="mt-1.5 pt-1 border-t border-slate-200/80 flex items-center sm:justify-end gap-1.5">
                <span
                  className="inline-flex items-center px-1.5 py-0.5 text-[9.5px] font-bold text-white rounded-sm"
                  style={{ backgroundColor: isVnd ? '#047857' : styles.accentColor }}
                >
                  {isVnd ? 'VND' : 'USD'}
                </span>
                <span className="text-[9.5px] text-slate-500 font-mono tabular-nums">
                  1 USD = {formatExchangeRate(quote.exchangeRate)}
                </span>
              </div>
            </div>
          </header>

          {/* 2. Title Section */}
          <div className={`text-center ${isCompact ? 'py-0.5' : 'py-1'}`}>
            <h2
              className={`font-extrabold uppercase tracking-wide ${
                isCompact ? 'text-[15px]' : isSpacious ? 'text-[22px]' : 'text-[18px]'
              }`}
              style={{ color: styles.primaryColor }}
            >
              {titleVi}
            </h2>
            <p className="text-[10px] text-slate-500 tracking-[0.08em] uppercase font-medium">
              {titleEn}
            </p>
          </div>

          {/* 3. Signature Route Strip */}
          {styles.showRouteStrip && (
            <div
              className={`px-4 py-2.5 text-white flex flex-wrap items-center justify-between gap-3 ${radiusCls}`}
              style={{
                background:
                  styles.headerStyle === 'minimal'
                    ? styles.primaryColor
                    : `linear-gradient(100deg, ${styles.primaryColor} 0%, ${styles.accentColor} 140%)`,
              }}
            >
              <div className="min-w-0 flex-1">
                <div className="text-[8.5px] uppercase tracking-wider text-white/70 font-bold">
                  Cảng đi / Origin (POL)
                </div>
                <div className="font-bold text-[12px] truncate">{quote.shipment.pol || 'Origin Port'}</div>
              </div>

              <div className="flex flex-col items-center justify-center px-2 shrink-0">
                <div className="flex items-center gap-1.5 text-[9.5px] font-semibold text-white/95">
                  {getModeIcon(quote.shipment.mode)}
                  <span>{(quote.shipment?.mode || 'SEA_FCL').replace('_', ' ')}</span>
                  <span className="opacity-60">•</span>
                  <span>{quote.shipment.containerType}</span>
                </div>
                <div className="flex items-center gap-1.5 mt-0.5 w-full min-w-[110px]">
                  <span className="h-[1.5px] flex-1 bg-white/45" />
                  <ArrowRight className="w-3.5 h-3.5 text-white shrink-0" />
                </div>
                <div className="flex items-center gap-2 text-[9px] text-white/80 mt-0.5">
                  {quote.shipment.transitTime && (
                    <span className="inline-flex items-center gap-0.5">
                      <Clock className="w-2.5 h-2.5" />
                      T/T: {quote.shipment.transitTime}
                    </span>
                  )}
                  {quote.shipment.freeTime && (
                    <span className="inline-flex items-center gap-0.5">
                      <ShieldCheck className="w-2.5 h-2.5" />
                      FT: {quote.shipment.freeTime}
                    </span>
                  )}
                </div>
              </div>

              <div className="min-w-0 flex-1 text-left sm:text-right">
                <div className="text-[8.5px] uppercase tracking-wider text-white/70 font-bold flex items-center sm:justify-end gap-1.5">
                  <span>Cảng đích / Dest (POD)</span>
                  <span className="px-1.5 py-0.2 bg-white/20 rounded-sm text-white text-[8.5px]">
                    {quote.terms.incoterm} 2020
                  </span>
                </div>
                <div className="font-bold text-[12px] truncate">{quote.shipment.pod || 'Destination Port'}</div>
              </div>
            </div>
          )}

          {/* 4. Customer & Shipment 2-Column Info Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* Customer Box */}
            <div
              className={`border border-slate-200 ${isCompact ? 'p-2.5' : 'p-3'} ${radiusCls}`}
              style={{ backgroundColor: styles.lightBgColor }}
            >
              <div
                className="font-bold uppercase tracking-wider text-[9.5px] pb-1 mb-1.5 border-b border-slate-200/90"
                style={{ color: styles.primaryColor }}
              >
                Kính gửi / Customer Information
              </div>
              <p className="font-bold text-slate-900 text-[11.5px] leading-snug">
                {quote.customer.companyName || 'Khách hàng'}
              </p>
              <div className="mt-1 space-y-0.5 text-[10.5px] text-slate-600">
                {sec?.customer.showContactPerson !== false && (
                  <p>
                    Người nhận: <span className="font-semibold text-slate-800">{quote.customer.contactPerson || quote.customer.customerName || 'N/A'}</span>
                  </p>
                )}
                {sec?.customer.showTaxId !== false && (
                  <p>
                    MST: <span className="font-mono text-slate-800">{quote.customer.taxId || 'N/A'}</span>
                  </p>
                )}
                {sec?.customer.showPhoneEmail !== false && (
                  <p className="break-words">
                    Liên hệ: {quote.customer.phone || 'N/A'} {quote.customer.email ? `• ${quote.customer.email}` : ''}
                  </p>
                )}
                {sec?.customer.showAddress !== false && quote.customer.address && (
                  <p className="leading-snug">Đ/C: {quote.customer.address}</p>
                )}
              </div>
            </div>

            {/* Shipment Box */}
            <div
              className={`border border-slate-200 ${isCompact ? 'p-2.5' : 'p-3'} ${radiusCls}`}
              style={{ backgroundColor: styles.lightBgColor }}
            >
              <div
                className="font-bold uppercase tracking-wider text-[9.5px] pb-1 mb-1.5 border-b border-slate-200/90"
                style={{ color: styles.primaryColor }}
              >
                Chi tiết lô hàng / Shipment Details
              </div>
              <p className="font-bold text-slate-900 text-[11.5px] leading-snug">
                {quote.shipment.commodity || 'General Cargo'}
              </p>
              <div className="mt-1 space-y-0.5 text-[10.5px] text-slate-600">
                <p>
                  Quy cách:{' '}
                  <span className="font-semibold text-slate-800">
                    {quote.shipment.quantity} × {quote.shipment.containerType}
                  </span>
                  {quote.shipment.carrier ? ` • ${quote.shipment.carrier}` : ''}
                </p>
                <p className="tabular-nums">
                  {[
                    sec?.shipment.showGrossWeight !== false && `GW: ${formatNumber(quote.shipment.grossWeightKg)} KGS`,
                    sec?.shipment.showVolumeCbm !== false && `CBM: ${formatNumber(quote.shipment.volumeCbm)}`,
                    sec?.shipment.showChargeableWeight !== false && `CW: ${formatNumber(quote.shipment.chargeableWeight)}`,
                  ]
                    .filter(Boolean)
                    .join(' • ')}
                </p>
                {!styles.showRouteStrip && (
                  <p>
                    Tuyến: <span className="font-semibold text-slate-800">{quote.shipment.pol} → {quote.shipment.pod}</span>
                  </p>
                )}
                {(sec?.shipment.showTransitTime !== false && quote.shipment.transitTime) ||
                (sec?.shipment.showFreeTime !== false && quote.shipment.freeTime) ? (
                  <p>
                    {[
                      sec?.shipment.showTransitTime !== false && quote.shipment.transitTime
                        ? `Transit: ${quote.shipment.transitTime}`
                        : '',
                      sec?.shipment.showFreeTime !== false && quote.shipment.freeTime
                        ? `Free time: ${quote.shipment.freeTime}`
                        : '',
                    ]
                      .filter(Boolean)
                      .join(' • ')}
                  </p>
                ) : null}
              </div>
            </div>
          </div>

          {/* 5. Line Items Table with 4-Leg Semantic Accents */}
          <div className="overflow-x-auto">
            <table className={`w-full border-collapse text-left ${isCompact ? 'text-[10px]' : 'text-[10.5px]'}`}>
              <thead>
                <tr className="text-white font-bold uppercase tracking-wide text-[9.5px]" style={{ backgroundColor: styles.primaryColor }}>
                  <th className={`${cellPad} text-center w-8`}>#</th>
                  <th className={`${cellPad}`}>Hạng mục chi phí / Description</th>
                  <th className={`${cellPad} text-right w-10`}>SL</th>
                  {showUnitCol && <th className={`${cellPad} text-center w-14`}>ĐVT</th>}
                  <th className={`${cellPad} text-right w-20`}>Đơn giá</th>
                  {showCurrCol && <th className={`${cellPad} text-center w-11`}>Tiền</th>}
                  {showVatCol && <th className={`${cellPad} text-center w-11`}>VAT</th>}
                  <th
                    className={`${cellPad} text-right w-24`}
                    style={{ backgroundColor: isVnd ? '#047857' : styles.accentColor }}
                  >
                    Thành tiền ({isVnd ? 'VND' : 'USD'})
                  </th>
                  <th className={`${cellPad} text-right w-24 opacity-90 font-medium`}>
                    Quy đổi ({isVnd ? 'USD' : 'VND'})
                  </th>
                </tr>
              </thead>
              <tbody>
                {groupedSections.length === 0 ? (
                  <tr>
                    <td colSpan={totalCols} className="p-6 text-center text-slate-400 italic border border-slate-200">
                      Chưa có hạng mục chi phí nào trong báo giá.
                    </td>
                  </tr>
                ) : (
                  groupedSections.map((group) => {
                    const hex = LEG_HEX[group.leg];
                    const subUsd = group.items.reduce((a, i) => a + i.amountUsd, 0);
                    const subVnd = group.items.reduce((a, i) => a + i.amountVnd, 0);
                    return (
                      <React.Fragment key={group.key}>
                        {/* Group Banner Row */}
                        <tr style={{ backgroundColor: hex.bg }}>
                          <td
                            colSpan={totalCols - 2}
                            className={`${cellPad} font-extrabold uppercase tracking-wide text-[9.5px] border-y border-slate-200`}
                            style={{
                              color: hex.text,
                              borderLeft: styles.showLegAccentBars ? `3px solid ${hex.bar}` : undefined,
                            }}
                          >
                            {groupBy === 'LOCATION' && (
                              <span className="font-mono opacity-75 mr-1.5">{LEG_THEME[group.leg].shortCode}</span>
                            )}
                            {group.title}
                          </td>
                          <td
                            className={`${cellPad} text-right font-mono font-bold tabular-nums border-y border-slate-200`}
                            style={{ color: hex.text }}
                          >
                            {isVnd ? formatVND(subVnd) : formatUSD(subUsd)}
                          </td>
                          <td className={`${cellPad} text-right font-mono text-slate-500 tabular-nums border-y border-slate-200`}>
                            {isVnd ? formatUSD(subUsd) : formatVND(subVnd)}
                          </td>
                        </tr>

                        {/* Line Item Rows */}
                        {group.items.map((item, idx) => {
                          const isStriped = styles.tableTheme === 'striped' && idx % 2 === 1;
                          return (
                            <tr
                              key={item.id}
                              style={{ backgroundColor: isStriped ? '#f8fafc' : '#ffffff' }}
                            >
                              <td
                                className={`${cellPad} text-center font-mono text-slate-500 tabular-nums ${tableBorderCls}`}
                                style={{
                                  borderLeft: styles.showLegAccentBars ? `3px solid ${hex.bar}80` : undefined,
                                }}
                              >
                                {idx + 1}
                              </td>
                              <td className={`${cellPad} ${tableBorderCls}`}>
                                <div className="flex items-baseline gap-1.5 flex-wrap">
                                  <span className="font-semibold text-slate-900 break-words">{item.description}</span>
                                  {item.code && (
                                    <span className="text-[9px] font-mono text-slate-400 uppercase">{item.code}</span>
                                  )}
                                </div>
                                {showNotes && item.note && (
                                  <div className="text-[9.5px] text-slate-500 italic leading-snug mt-0.5 break-words">
                                    {item.note}
                                  </div>
                                )}
                              </td>
                              <td className={`${cellPad} text-right font-mono font-semibold tabular-nums ${tableBorderCls}`}>
                                {formatNumber(item.quantity)}
                              </td>
                              {showUnitCol && (
                                <td className={`${cellPad} text-center text-slate-600 ${tableBorderCls}`}>
                                  {item.unit}
                                </td>
                              )}
                              <td className={`${cellPad} text-right font-mono tabular-nums text-slate-700 ${tableBorderCls}`}>
                                {item.currency === 'USD' ? formatUSD(item.unitPrice) : formatVND(item.unitPrice, '')}
                              </td>
                              {showCurrCol && (
                                <td className={`${cellPad} text-center font-mono font-semibold text-slate-600 ${tableBorderCls}`}>
                                  {item.currency}
                                </td>
                              )}
                              {showVatCol && (
                                <td className={`${cellPad} text-center text-slate-600 tabular-nums ${tableBorderCls}`}>
                                  {item.vatRate}%
                                </td>
                              )}
                              <td
                                className={`${cellPad} text-right font-mono font-bold text-slate-900 tabular-nums ${tableBorderCls}`}
                                style={{ backgroundColor: isVnd ? '#ecfdf540' : `${styles.lightBgColor}` }}
                              >
                                {isVnd ? formatVND(item.amountVnd) : formatUSD(item.amountUsd)}
                              </td>
                              <td className={`${cellPad} text-right font-mono text-slate-500 tabular-nums ${tableBorderCls}`}>
                                {isVnd ? formatUSD(item.amountUsd) : formatVND(item.amountVnd)}
                              </td>
                            </tr>
                          );
                        })}
                      </React.Fragment>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* 6. Financial Summary Row */}
          <div className="flex flex-col sm:flex-row justify-between items-stretch gap-4 pt-1 break-inside-avoid">
            {/* Left: Exchange Rate & Amount in Words */}
            <div className="flex-1 space-y-1.5 text-[10px] text-slate-600">
              {sec?.totals.showExchangeRateNote !== false && (
                <p>
                  <span className="font-semibold text-slate-700">Tỷ giá áp dụng:</span> 1 USD ={' '}
                  <strong className="font-mono text-slate-900">{formatExchangeRate(quote.exchangeRate)} VND</strong>
                  <span className="text-slate-400"> (Tham chiếu bán ra VCB ngày lập báo giá)</span>
                </p>
              )}
              {styles.showAmountInWords && (
                <div
                  className={`p-2 border border-dashed border-slate-300 bg-slate-50/70 ${radiusCls}`}
                >
                  <span className="font-bold text-slate-700">Số tiền bằng chữ (VND): </span>
                  <span className="italic text-slate-800">
                    {numberToVietnameseWords(Math.round(quote.grandTotalVnd || 0))}
                  </span>
                </div>
              )}
            </div>

            {/* Right: Tabular Grand Total Box */}
            <div
              className={`w-full sm:w-80 shrink-0 border p-3 space-y-1.5 ${radiusCls}`}
              style={{ backgroundColor: styles.lightBgColor, borderColor: '#cbd5e1' }}
            >
              {sec?.totals.showSubtotal !== false && (
                <div className="flex justify-between text-slate-600">
                  <span>Cộng trước VAT (Subtotal):</span>
                  <span className="font-mono font-semibold tabular-nums text-slate-800">
                    {isVnd ? formatVND(quote.subtotalVnd) : formatUSD(quote.subtotalUsd)}
                  </span>
                </div>
              )}
              {sec?.totals.showVat !== false && (
                <div className="flex justify-between text-slate-600">
                  <span>Thuế GTGT (VAT):</span>
                  <span className="font-mono font-semibold tabular-nums text-slate-800">
                    {isVnd ? formatVND(quote.vatTotalVnd) : formatUSD(quote.vatTotalUsd)}
                  </span>
                </div>
              )}
              <div
                className="border-t pt-2 flex justify-between items-baseline"
                style={{ borderColor: styles.primaryColor }}
              >
                <span className="font-extrabold uppercase tracking-tight text-[11px]" style={{ color: styles.primaryColor }}>
                  Tổng cộng ({isVnd ? 'VND' : 'USD'})
                </span>
                <span
                  className={`font-mono font-extrabold tabular-nums ${isCompact ? 'text-sm' : 'text-base'}`}
                  style={{ color: isVnd ? '#047857' : styles.primaryColor }}
                >
                  {isVnd ? formatVND(quote.grandTotalVnd) : formatUSD(quote.grandTotalUsd)}
                </span>
              </div>
              {sec?.totals.showEquivalent !== false && (
                <div className="text-right text-[10px] font-mono text-slate-500 tabular-nums">
                  ≈ {isVnd ? formatUSD(quote.grandTotalUsd) : formatVND(quote.grandTotalVnd)}
                </div>
              )}
            </div>
          </div>

          {/* 7. 2-Column Terms + Bank & QR Code */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 pt-2 border-t border-slate-200 break-inside-avoid">
            {/* Terms & Exclusions */}
            <div className={styles.showQrCode || (sec?.terms.showBankInfo !== false && bankInfoText) ? 'sm:col-span-7 space-y-1' : 'sm:col-span-12 space-y-1'}>
              <div className="font-bold uppercase tracking-wider text-[9.5px]" style={{ color: styles.primaryColor }}>
                Điều khoản & Quy định / Terms & Conditions
              </div>
              {sec?.terms.showIncoterm !== false && (
                <p className="text-[10px] text-slate-700">
                  • Incoterm: <strong>{quote.terms.incoterm} 2020</strong>
                </p>
              )}
              {sec?.terms.showPaymentTerm !== false && quote.terms.paymentTerm && (
                <p className="text-[10px] text-slate-700">
                  • Thanh toán: {quote.terms.paymentTerm}
                </p>
              )}
              {sec?.terms.showExclusions !== false && quote.terms.exclusionsNotes && (
                <div className="text-[9.5px] text-slate-600 whitespace-pre-wrap leading-snug pt-0.5">
                  {quote.terms.exclusionsNotes}
                </div>
              )}
            </div>

            {/* Bank Info + QR Code */}
            {(styles.showQrCode || (sec?.terms.showBankInfo !== false && bankInfoText)) && (
              <div
                className={`sm:col-span-5 flex items-start gap-2.5 p-2.5 border border-slate-200 ${radiusCls}`}
                style={{ backgroundColor: styles.lightBgColor }}
              >
                {sec?.terms.showBankInfo !== false && bankInfoText && (
                  <div className="flex-1 min-w-0 space-y-0.5">
                    <div className="font-bold uppercase tracking-wider text-[9px]" style={{ color: styles.primaryColor }}>
                      Thông tin chuyển khoản
                    </div>
                    <div className="font-mono text-[9.5px] text-slate-700 whitespace-pre-wrap leading-snug break-words">
                      {bankInfoText}
                    </div>
                  </div>
                )}
                {styles.showQrCode && qrDataUrl && (
                  <div className="shrink-0 flex flex-col items-center">
                    <div className="p-1 bg-white border border-slate-200 rounded-md">
                      <img
                        src={qrDataUrl}
                        alt="Quotation QR code"
                        className={isCompact ? 'w-14 h-14' : 'w-16 h-16'}
                      />
                    </div>
                    <span className="text-[8.5px] font-semibold text-slate-500 mt-0.5 text-center">
                      {qrCaption}
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* 8. Dual Signature & Brand Kit Stamp Block */}
          {(sec?.signature.showCustomerSignature !== false || sec?.signature.showCompanySignature !== false) && (
            <div className={`grid grid-cols-2 gap-6 text-center border-t border-slate-200 break-inside-avoid ${isCompact ? 'pt-3' : 'pt-4'}`}>
              {sec?.signature.showCustomerSignature !== false && (
                <div className="flex flex-col items-center">
                  <div className="font-bold uppercase text-[10px] tracking-wide text-slate-800">
                    Đại diện khách hàng
                  </div>
                  <div className="text-[9px] text-slate-400 italic">Customer Acceptance (Ký, đóng dấu)</div>
                  <div className={isCompact ? 'h-14' : 'h-20'} />
                  <div className="w-40 border-b border-slate-300 mb-1" />
                  <div className="font-semibold text-[10.5px] text-slate-700">
                    {quote.customer.contactPerson || quote.customer.customerName || 'Đại diện có thẩm quyền'}
                  </div>
                  <div className="text-[9px] text-slate-400">Ngày: ..... / ..... / 202...</div>
                </div>
              )}

              {sec?.signature.showCompanySignature !== false && (
                <div className="flex flex-col items-center relative">
                  <div className="font-bold uppercase text-[10px] tracking-wide" style={{ color: styles.primaryColor }}>
                    Đại diện đơn vị báo giá
                  </div>
                  <div className="text-[9px] text-slate-500 truncate max-w-[220px]">
                    {quote.company.shortName || quote.company.name}
                  </div>
                  <div className={`relative w-44 flex items-center justify-center ${isCompact ? 'h-14' : 'h-20'}`}>
                    {styles.stampDataUrl && (
                      <img
                        src={styles.stampDataUrl}
                        alt="Company stamp"
                        className="absolute left-3 h-16 w-16 object-contain opacity-90 pointer-events-none select-none"
                      />
                    )}
                    {styles.signatureDataUrl && (
                      <img
                        src={styles.signatureDataUrl}
                        alt="Sales signature"
                        className="relative z-10 h-14 max-w-[140px] object-contain pointer-events-none select-none"
                      />
                    )}
                  </div>
                  <div className="w-44 border-b border-slate-300 mb-1" />
                  <div className="font-bold text-[11px] text-slate-900">
                    {quote.company.salesRepName || 'Đại diện kinh doanh'}
                  </div>
                  {quote.company.salesRepTitle && (
                    <div className="text-[9.5px] text-slate-600">{quote.company.salesRepTitle}</div>
                  )}
                  <div className="text-[9px] text-slate-500">
                    {[
                      quote.company.salesRepPhone && `Tel/Zalo: ${quote.company.salesRepPhone}`,
                      quote.company.salesRepEmail,
                    ]
                      .filter(Boolean)
                      .join(' • ')}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 9. Document Footer */}
          <footer className="pt-2 border-t border-slate-200 flex items-center justify-between gap-2 text-[9px] text-slate-400">
            <span className="italic truncate">
              {sec?.footer.customFooterText || 'Báo giá có hiệu lực khi có xác nhận chính thức. Cước phí có thể thay đổi theo phụ phí hãng tàu.'}
            </span>
            {sec?.footer.showPageNumbers !== false && (
              <span className="font-mono shrink-0">Trang 1 / 1</span>
            )}
          </footer>
        </div>
      </div>
    );
  }
);

QuotationA4Sheet.displayName = 'QuotationA4Sheet';
