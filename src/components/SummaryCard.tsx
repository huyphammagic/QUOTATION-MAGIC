import React, { useState, useEffect, useRef } from 'react';
import { QuoteData, QuoteCurrency } from '../types/logistics';
import { formatUSD, formatVND, formatPercent } from '../utils/formatters';
import { RollingNumberTicker } from './common/RollingNumberTicker';
import { 
  FileDown, 
  FileSpreadsheet, 
  Save, 
  Eye, 
  Calculator, 
  RefreshCw, 
  TrendingUp, 
  Send,
  Sparkles,
  AlertTriangle,
  CheckCircle2,
  ShieldAlert,
  AlertOctagon,
  Lock,
  BarChart3,
  Receipt,
  FileText
} from 'lucide-react';

interface SummaryCardProps {
  quote: QuoteData;
  onExchangeRateChange: (rate: number) => void;
  onCurrencyChange?: (currency: QuoteCurrency) => void;
  onSaveQuote: () => void;
  onExportPdf: (currency?: QuoteCurrency) => void;
  onExportExcel: (currency?: QuoteCurrency) => void;
  onOpenPreview: () => void;
  onOpenGeneratePdf?: () => void;
  onOpenSendModal?: () => void;
  onOpenProfitIntelligence?: () => void;
  onOpenFreightRateBenchmarking?: () => void;
  onOpenDebitNote?: () => void;
  onOpenStatementOfAccount?: () => void;
  onOpenExchangeRateModal?: () => void;
  isSaving?: boolean;
  hasUnsavedChanges?: boolean;
  isSplitView?: boolean;
}

export const SummaryCard: React.FC<SummaryCardProps> = ({
  quote,
  onExchangeRateChange,
  onCurrencyChange,
  onSaveQuote,
  onExportPdf,
  onExportExcel,
  onOpenPreview,
  onOpenGeneratePdf,
  onOpenSendModal,
  onOpenProfitIntelligence,
  onOpenFreightRateBenchmarking,
  onOpenDebitNote,
  onOpenStatementOfAccount,
  onOpenExchangeRateModal,
  isSaving = false,
  hasUnsavedChanges = false,
  isSplitView = false,
}) => {
  const margin = quote.overallMarginPercent || 0;
  const markup = quote.markupPercent || 0;
  const targetMargin = quote.targetMarginPercent || 20;
  const minMargin = quote.minimumMarginPercent || 15;
  const activeCurrency: QuoteCurrency = quote.quoteCurrency || 'USD';
  const isVnd = activeCurrency === 'VND';

  const isBelowMinimum = margin < minMargin;
  const isBelowTarget = margin < targetMargin;

  // Hiệu ứng 5: Ánh quang nhận diện biến động Lợi nhuận & Doanh thu
  const [metricDiffGlow, setMetricDiffGlow] = useState<'emerald' | 'amber' | null>(null);
  const prevProfitRef = useRef<number>(quote.totalProfitUsd || 0);

  useEffect(() => {
    const currentProfit = quote.totalProfitUsd || 0;
    if (Math.abs(currentProfit - prevProfitRef.current) > 0.05) {
      const glow = currentProfit >= prevProfitRef.current ? 'emerald' : 'amber';
      setMetricDiffGlow(glow);
      const timer = setTimeout(() => setMetricDiffGlow(null), 1800);
      prevProfitRef.current = currentProfit;
      return () => clearTimeout(timer);
    }
  }, [quote.totalProfitUsd, quote.grandTotalUsd]);

  const exchangeRate = Number(quote.exchangeRate) > 0 ? Number(quote.exchangeRate) : 25400;
  const minSafeSellPrice = isVnd 
    ? (quote.minimumSafeSellPriceVnd || (quote.minimumSellPriceUsd ? quote.minimumSellPriceUsd * exchangeRate : 0))
    : (quote.minimumSafeSellPriceUsd || quote.minimumSellPriceUsd || 0);

  const currentSellingPrice = isVnd ? (quote.subtotalVnd || 0) : (quote.subtotalUsd || 0);
  const isBelowSafeFloor = minSafeSellPrice > 0 && currentSellingPrice < minSafeSellPrice;

  const riskLevel = quote.priceRiskLevel || (
    (quote.totalProfitUsd && quote.totalProfitUsd < 0)
      ? 'LOSS' 
      : isBelowMinimum 
      ? 'LOW_MARGIN' 
      : isBelowTarget 
      ? 'NORMAL' 
      : 'SAFE'
  );

  const renderRiskBadge = () => {
    switch (riskLevel) {
      case 'SAFE':
        return (
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-400">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
            An toàn
          </span>
        );
      case 'LOW_MARGIN':
        return (
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-400">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0" />
            Lãi mỏng (&lt;{minMargin}%)
          </span>
        );
      case 'LOSS':
        return (
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-400">
            <span className="w-1.5 h-1.5 rounded-full bg-rose-400 shrink-0" />
            Cảnh báo lỗ gộp
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400">
            <span className="w-1.5 h-1.5 rounded-full bg-slate-400 shrink-0" />
            Bình thường
          </span>
        );
    }
  };

    const ledGlowClass = margin >= 15 
      ? 'margin-led-bar-emerald' 
      : margin >= 8 
      ? 'margin-led-bar-amber' 
      : 'margin-led-bar-rose';

    return (
      <div id="summary-card" className="bg-[#0B1324] text-white p-5 sm:p-6 rounded-2xl border border-white/[0.08] shadow-xl space-y-4 relative overflow-hidden card-specular-glow">
        
        {/* Top Margin Indicator Bar */}
        <div className={`h-[3px] rounded-t-2xl w-[calc(100%+2.5rem)] sm:w-[calc(100%+3rem)] -mt-5 sm:-mt-6 -mx-5 sm:-mx-6 mb-3 ${ledGlowClass} transition-all duration-500`} />
        
        {/* Top Header Row */}
        <div className="flex flex-wrap items-center justify-between border-b border-white/[0.08] pb-3.5 gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 rounded-lg bg-[#111C33] border border-white/[0.08] flex items-center justify-center text-blue-400 shrink-0">
            <Calculator className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-xs font-bold text-white tracking-wider uppercase">
                Tổng Hợp Doanh Thu & Lợi Nhuận
              </h3>
              <span className="text-slate-600">·</span>
              {renderRiskBadge()}
            </div>
            <span className="text-[11px] text-slate-400">
              Tỷ giá quy đổi: 1 USD = {exchangeRate.toLocaleString()} VND
            </span>
          </div>
        </div>
        
        {/* Currency Switcher & Rate */}
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center bg-[#070D1A] p-1 rounded-xl border border-white/[0.08]">
            <button
              type="button"
              onClick={() => onCurrencyChange?.('USD')}
              className={`press-physics-subtle px-3 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                !isVnd
                  ? 'bg-[#172542] text-white shadow-xs'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              $ USD
            </button>
            <button
              type="button"
              onClick={() => onCurrencyChange?.('VND')}
              className={`press-physics-subtle px-3 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                isVnd
                  ? 'bg-[#172542] text-white shadow-xs'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              ₫ VND
            </button>
          </div>

          <div className="flex items-center space-x-2 text-xs text-slate-400 bg-[#070D1A] px-3 py-1 rounded-xl border border-white/[0.08]">
            <button
              type="button"
              onClick={onOpenExchangeRateModal}
              className="press-physics-subtle flex items-center gap-1.5 text-[10px] text-emerald-400 hover:text-emerald-300 font-semibold cursor-pointer"
              title="Xem chi tiết tỷ giá USD realtime từ Vietcombank & cài đặt tự động đồng bộ"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 inline-block shrink-0"></span>
              Live VCB
            </button>
            <span className="text-[11px] text-slate-600">·</span>
            <span className="text-[11px] text-slate-400">Tỷ giá:</span>
            <input
              type="number"
              value={quote.exchangeRate}
              onChange={(e) => onExchangeRateChange(Number(e.target.value) || 25400)}
              className="w-16 bg-[#111C33] text-slate-100 font-mono font-bold text-right px-1.5 py-0.5 rounded border border-white/10 text-xs focus:outline-none focus:border-blue-500 tabular-nums"
              title="Tỷ giá USD/VND đang áp dụng cho báo giá này"
            />
            <span className="text-[10px] text-slate-500">₫</span>
            {onOpenExchangeRateModal && (
              <button
                type="button"
                onClick={onOpenExchangeRateModal}
                className="press-physics-subtle p-0.5 text-slate-400 hover:text-blue-400 transition-colors cursor-pointer"
                title="Mở Trung tâm Quản lý Tỷ giá USD Realtime"
              >
                <RefreshCw className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Main Grid: 4 Metric Cards + Grand Total + Actions (Adaptive for Split Mode vs Stacked Mode) */}
      {isSplitView ? (
        <div className="space-y-3">
          {/* 1. Grand Total Maritime Hero Card */}
          <div className={`p-4 rounded-xl bg-gradient-to-b from-[#15223D] to-[#0B1324] border border-blue-500/35 shadow-sm flex flex-col justify-center items-center text-center space-y-1 relative overflow-hidden cosmic-card-sheen ${
            metricDiffGlow === 'emerald'
              ? 'diff-luminescence-emerald ring-2 ring-emerald-400/80'
              : metricDiffGlow === 'amber'
              ? 'diff-luminescence-amber ring-2 ring-amber-400/80'
              : ''
          }`}>
            <span className="text-[10px] font-bold text-blue-300 uppercase tracking-widest flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-blue-400" />
              Tổng thanh toán ({isVnd ? 'VNĐ' : 'USD'})
            </span>
            <div className={`${
              isVnd ? 'text-2xl sm:text-3xl' : 'text-3xl'
            } font-extrabold text-white font-mono tracking-tight tabular-nums whitespace-nowrap`}>
              <RollingNumberTicker 
                value={isVnd ? (quote.grandTotalVnd || 0) : (quote.grandTotalUsd || 0)}
                prefix={isVnd ? '' : '$'}
                suffix={isVnd ? ' ₫' : ''}
                decimals={isVnd ? 0 : 2}
              />
            </div>
            <div className="text-xs text-slate-400 font-mono tabular-nums whitespace-nowrap">
              ≈ {isVnd ? formatUSD(quote.grandTotalUsd) : formatVND(quote.grandTotalVnd)}
            </div>
            {isBelowSafeFloor && (
              <div className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-rose-400">
                <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                <span>Dưới giá sàn an toàn</span>
              </div>
            )}
          </div>

          {/* 2. 4 Key Financial Metrics (2x2 Grid) */}
          <div className="grid grid-cols-2 gap-2 text-xs">
            {/* Doanh thu bán */}
            <div className="bg-[#111C33] p-2.5 rounded-xl border border-white/[0.07] flex flex-col justify-between">
              <span className="text-slate-400 text-[10px] font-medium uppercase tracking-wider block">Doanh thu</span>
              <div className="font-bold text-white text-sm font-mono tracking-tight tabular-nums mt-0.5 truncate">
                <RollingNumberTicker 
                  value={isVnd ? (quote.subtotalVnd || 0) : (quote.subtotalUsd || 0)}
                  prefix={isVnd ? '' : '$'}
                  suffix={isVnd ? ' ₫' : ''}
                  decimals={isVnd ? 0 : 2}
                />
              </div>
              <div className="text-[10px] text-slate-500 font-mono mt-0.5 truncate">
                {isVnd ? `~ ${formatUSD(quote.subtotalUsd)}` : `~ ${formatVND(quote.subtotalVnd)}`}
              </div>
            </div>

            {/* Giá vốn */}
            <div className="bg-[#111C33] p-2.5 rounded-xl border border-white/[0.07] flex flex-col justify-between">
              <span className="text-slate-400 text-[10px] font-medium uppercase tracking-wider block">Giá vốn</span>
              <div className="font-bold text-slate-300 text-sm font-mono tracking-tight tabular-nums mt-0.5 truncate">
                <RollingNumberTicker 
                  value={isVnd ? (quote.totalCostVnd || 0) : (quote.totalCostUsd || 0)}
                  prefix={isVnd ? '' : '$'}
                  suffix={isVnd ? ' ₫' : ''}
                  decimals={isVnd ? 0 : 2}
                />
              </div>
              <div className="text-[10px] text-slate-500 font-mono mt-0.5 truncate">
                {isVnd ? `~ ${formatUSD(quote.totalCostUsd || 0)}` : `~ ${formatVND(quote.totalCostVnd || 0)}`}
              </div>
            </div>

            {/* Lợi nhuận gộp */}
            <div className={`bg-[#111C33] p-2.5 rounded-xl border border-white/[0.07] flex flex-col justify-between ${
              metricDiffGlow === 'emerald'
                ? 'ring-1 ring-emerald-400/80'
                : metricDiffGlow === 'amber'
                ? 'ring-1 ring-amber-400/80'
                : ''
            }`}>
              <div className="flex items-center justify-between">
                <span className="text-slate-400 text-[10px] font-medium uppercase tracking-wider">Lợi nhuận</span>
                <TrendingUp className="w-3 h-3 text-emerald-400 shrink-0" />
              </div>
              <div className={`font-bold text-sm font-mono tracking-tight tabular-nums mt-0.5 truncate ${
                (quote.totalProfitUsd || 0) < 0 ? 'text-rose-400' : 'text-emerald-400'
              }`}>
                <RollingNumberTicker 
                  value={isVnd ? (quote.totalProfitVnd || 0) : (quote.totalProfitUsd || 0)}
                  prefix={(quote.totalProfitUsd || 0) >= 0 ? (isVnd ? '+' : '+$') : (isVnd ? '' : '$')}
                  suffix={isVnd ? ' ₫' : ''}
                  decimals={isVnd ? 0 : 2}
                />
              </div>
              <div className="text-[10px] text-slate-500 font-mono mt-0.5 truncate">
                Markup: {formatPercent(markup, 1)}
              </div>
            </div>

            {/* Margin % & VAT */}
            <div className="bg-[#111C33] p-2.5 rounded-xl border border-white/[0.07] flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-slate-400 text-[10px] font-medium uppercase tracking-wider">Margin</span>
                <span className="text-[10px] font-mono font-bold">{renderRiskBadge()}</span>
              </div>
              <div className={`font-bold text-sm font-mono tracking-tight mt-0.5 tabular-nums ${
                isBelowMinimum ? 'text-rose-400' : isBelowTarget ? 'text-amber-400' : 'text-emerald-400'
              }`}>
                {formatPercent(margin, 1)}
              </div>
              <div className="text-[10px] font-mono mt-0.5 text-slate-500 truncate">
                VAT: {isVnd ? formatVND(quote.vatTotalVnd) : formatUSD(quote.vatTotalUsd)}
              </div>
            </div>
          </div>

          {/* 3. Action Buttons */}
          <div className="space-y-2 pt-1">
            <button
              type="button"
              onClick={onSaveQuote}
              disabled={isSaving}
              className={`press-physics w-full flex items-center justify-center space-x-2 font-bold text-xs py-2 px-3 rounded-xl transition-all cursor-pointer ${
                hasUnsavedChanges
                  ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold shadow-xs'
                  : 'bg-white hover:bg-slate-100 text-slate-900 shadow-xs'
              }`}
            >
              {isSaving ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0 text-slate-800" />
                  <span className="truncate">Đang Lưu Lên Cloud...</span>
                </>
              ) : (
                <>
                  <Save className={`w-3.5 h-3.5 ${hasUnsavedChanges ? 'text-slate-950' : 'text-slate-900'} shrink-0`} />
                  <span className="truncate">
                    {hasUnsavedChanges ? 'Lưu Báo Giá (Chưa Lưu)' : 'Lưu Báo Giá Lên Cloud'}
                  </span>
                </>
              )}
            </button>

            {onOpenSendModal && (
              <button
                type="button"
                onClick={onOpenSendModal}
                className="press-physics-subtle w-full flex items-center justify-center space-x-2 bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs py-2 px-3 rounded-xl transition-colors cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Gửi Khách Hàng (Email & Link)</span>
              </button>
            )}

            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={onOpenPreview}
                className="press-physics-subtle flex items-center justify-center space-x-1 bg-[#16233F] hover:bg-[#1D2D50] text-slate-200 text-xs py-1.5 px-2 rounded-lg border border-white/10 transition-colors cursor-pointer"
                title="Xem trước A4"
              >
                <Eye className="w-3 h-3" />
                <span>Xem</span>
              </button>

              <button
                type="button"
                onClick={() => onOpenGeneratePdf ? onOpenGeneratePdf() : onExportPdf(activeCurrency)}
                className="press-physics-subtle flex items-center justify-center space-x-1 bg-[#16233F] hover:bg-[#1D2D50] text-slate-200 text-xs py-1.5 px-2 rounded-lg border border-white/10 transition-colors cursor-pointer"
                title={`Xuất file PDF (${activeCurrency})`}
              >
                <FileDown className="w-3 h-3 text-blue-400" />
                <span>PDF</span>
              </button>

              <button
                type="button"
                onClick={() => onExportExcel(activeCurrency)}
                className="press-physics-subtle flex items-center justify-center space-x-1 bg-[#16233F] hover:bg-[#1D2D50] text-slate-200 text-xs py-1.5 px-2 rounded-lg border border-white/10 transition-colors cursor-pointer"
                title={`Xuất Excel (${activeCurrency})`}
              >
                <FileSpreadsheet className="w-3 h-3 text-emerald-400" />
                <span>Excel</span>
              </button>
            </div>

            {(onOpenDebitNote || onOpenStatementOfAccount) && (
              <div className={`grid gap-1.5 ${onOpenDebitNote && onOpenStatementOfAccount ? 'grid-cols-2' : 'grid-cols-1'}`}>
                {onOpenDebitNote && (
                  <button
                    type="button"
                    onClick={onOpenDebitNote}
                    className="press-physics-subtle w-full flex items-center justify-center space-x-1.5 bg-[#16233F] hover:bg-[#1D2D50] text-blue-200 border border-blue-500/30 font-bold text-xs py-1.5 px-2.5 rounded-xl transition-colors cursor-pointer"
                    title="Lập Debit Note (Giấy Báo Nợ) gửi khách hàng kèm mã VietQR"
                  >
                    <Receipt className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                    <span className="truncate">Debit Note</span>
                  </button>
                )}
                {onOpenStatementOfAccount && (
                  <button
                    type="button"
                    onClick={onOpenStatementOfAccount}
                    className="press-physics-subtle w-full flex items-center justify-center space-x-1.5 bg-[#16233F] hover:bg-[#1D2D50] text-teal-200 border border-teal-500/35 font-bold text-xs py-1.5 px-2.5 rounded-xl transition-colors cursor-pointer"
                    title="Xem Bảng đối chiếu công nợ (Statement of Account - SOA) của khách hàng hiện tại"
                  >
                    <FileText className="w-3.5 h-3.5 text-teal-400 shrink-0" />
                    <span className="truncate">Công Nợ SOA</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      ) : (
        /* Main Grid: 4 Metric Cards (Left) + Grand Total (Center) + Actions (Right) */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-stretch">
        
        {/* Left 5 Cols: Financial Metrics */}
        <div className="lg:col-span-5 grid grid-cols-2 gap-2.5 text-xs">
          
          {/* 1. Doanh thu bán (Subtotal) */}
          <div className="bg-[#111C33] p-3.5 rounded-xl border border-white/[0.07] flex flex-col justify-between cosmic-card-sheen card-hover-lift transition-all">
            <div>
              <span className="text-slate-400 text-[11px] font-medium uppercase tracking-wider block">Doanh thu bán</span>
              <div className="font-bold text-white text-base sm:text-lg font-mono tracking-tight tabular-nums mt-1 whitespace-nowrap">
                <RollingNumberTicker 
                  value={isVnd ? (quote.subtotalVnd || 0) : (quote.subtotalUsd || 0)}
                  prefix={isVnd ? '' : '$'}
                  suffix={isVnd ? ' ₫' : ''}
                  decimals={isVnd ? 0 : 2}
                />
              </div>
            </div>
            <div className="text-[11px] text-slate-500 font-mono mt-1.5 whitespace-nowrap">
              {isVnd ? `~ ${formatUSD(quote.subtotalUsd)}` : `~ ${formatVND(quote.subtotalVnd)}`}
            </div>
          </div>

          {/* 2. Giá vốn (Cost) */}
          <div className="bg-[#111C33] p-3.5 rounded-xl border border-white/[0.07] flex flex-col justify-between cosmic-card-sheen card-hover-lift transition-all">
            <div>
              <span className="text-slate-400 text-[11px] font-medium uppercase tracking-wider block">Giá vốn (Cost)</span>
              <div className="font-bold text-slate-300 text-base sm:text-lg font-mono tracking-tight tabular-nums mt-1 whitespace-nowrap">
                <RollingNumberTicker 
                  value={isVnd ? (quote.totalCostVnd || 0) : (quote.totalCostUsd || 0)}
                  prefix={isVnd ? '' : '$'}
                  suffix={isVnd ? ' ₫' : ''}
                  decimals={isVnd ? 0 : 2}
                />
              </div>
            </div>
            <div className="text-[11px] text-slate-500 font-mono mt-1.5 whitespace-nowrap">
              {isVnd ? `~ ${formatUSD(quote.totalCostUsd || 0)}` : `~ ${formatVND(quote.totalCostVnd || 0)}`}
            </div>
          </div>

          {/* 3. Lợi Nhuận Gộp (Profit) */}
          <div className={`bg-[#111C33] p-3.5 rounded-xl border border-white/[0.07] flex flex-col justify-between cosmic-card-sheen card-hover-lift transition-all ${
            metricDiffGlow === 'emerald'
              ? 'diff-luminescence-emerald ring-1 ring-emerald-400/80'
              : metricDiffGlow === 'amber'
              ? 'diff-luminescence-amber ring-1 ring-amber-400/80'
              : ''
          }`}>
            <div className="flex items-center justify-between">
              <span className="text-slate-400 text-[11px] font-medium uppercase tracking-wider">Lợi nhuận gộp</span>
              <TrendingUp className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            </div>
            <div className={`font-bold text-base sm:text-lg font-mono tracking-tight tabular-nums mt-1 whitespace-nowrap ${
              (quote.totalProfitUsd || 0) < 0 ? 'text-rose-400' : 'text-emerald-400'
            }`}>
              <RollingNumberTicker 
                value={isVnd ? (quote.totalProfitVnd || 0) : (quote.totalProfitUsd || 0)}
                prefix={(quote.totalProfitUsd || 0) >= 0 ? (isVnd ? '+' : '+$') : (isVnd ? '' : '$')}
                suffix={isVnd ? ' ₫' : ''}
                decimals={isVnd ? 0 : 2}
              />
            </div>
            <div className="text-[11px] text-slate-500 font-mono mt-1.5 whitespace-nowrap">
              Markup: {formatPercent(markup, 1)}
            </div>
          </div>

          {/* 4. Margin % & VAT */}
          <div className="bg-[#111C33] p-3.5 rounded-xl border border-white/[0.07] flex flex-col justify-between cosmic-card-sheen card-hover-lift transition-all">
            <div className="flex items-center justify-between">
              <span className="text-slate-400 text-[11px] font-medium uppercase tracking-wider">Biên lợi nhuận</span>
              <span className={`text-[11px] font-mono font-bold whitespace-nowrap ${
                isBelowMinimum 
                  ? 'text-rose-400' 
                  : isBelowTarget 
                  ? 'text-amber-400' 
                  : 'text-emerald-400'
              }`}>
                {renderRiskBadge()}
              </span>
            </div>
            <div className={`font-bold text-base sm:text-lg font-mono tracking-tight mt-1 tabular-nums whitespace-nowrap ${
              isBelowMinimum 
                ? 'text-rose-400' 
                : isBelowTarget 
                ? 'text-amber-400' 
                : 'text-emerald-400'
            }`}>
              {formatPercent(margin, 1)}
            </div>
            <div className="flex items-center justify-between text-[11px] font-mono mt-1.5 text-slate-500 whitespace-nowrap">
              <span>VAT: {isVnd ? formatVND(quote.vatTotalVnd) : formatUSD(quote.vatTotalUsd)}</span>
            </div>
          </div>

        </div>

        {/* Center 4 Cols: Grand Total Maritime Hero Card */}
        <div className={`lg:col-span-4 p-4 sm:p-5 rounded-xl bg-gradient-to-b from-[#15223D] to-[#0B1324] border border-blue-500/35 shadow-sm flex flex-col justify-center items-center text-center space-y-1.5 relative overflow-hidden cosmic-card-sheen card-hover-lift transition-all ${
          metricDiffGlow === 'emerald'
            ? 'diff-luminescence-emerald ring-2 ring-emerald-400/80'
            : metricDiffGlow === 'amber'
            ? 'diff-luminescence-amber ring-2 ring-amber-400/80'
            : ''
        }`}>
          <span className="text-[11px] font-bold text-blue-300 uppercase tracking-widest flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-blue-400" />
            Tổng thanh toán ({isVnd ? 'VNĐ' : 'USD'})
          </span>
          <div className={`${
            isVnd ? 'text-xl sm:text-2xl lg:text-3xl' : 'text-2xl sm:text-3xl lg:text-4xl'
          } font-extrabold text-white font-mono tracking-tight tabular-nums whitespace-nowrap`}>
            <RollingNumberTicker 
              value={isVnd ? (quote.grandTotalVnd || 0) : (quote.grandTotalUsd || 0)}
              prefix={isVnd ? '' : '$'}
              suffix={isVnd ? ' ₫' : ''}
              decimals={isVnd ? 0 : 2}
            />
          </div>
          <div className="text-xs text-slate-400 font-mono tabular-nums whitespace-nowrap">
            ≈ {isVnd ? formatUSD(quote.grandTotalUsd) : formatVND(quote.grandTotalVnd)}
          </div>
          {isBelowSafeFloor && (
            <div className="mt-1.5 inline-flex items-center gap-1.5 text-[11px] font-semibold text-rose-400">
              <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
              <span>Dưới mức giá sàn an toàn</span>
            </div>
          )}
        </div>

        {/* Right 3 Cols: Primary Actions */}
        <div className="lg:col-span-3 flex flex-col justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={onSaveQuote}
            disabled={isSaving}
            className={`press-physics w-full flex items-center justify-center space-x-2 font-bold text-xs py-2 px-3 rounded-xl transition-all cursor-pointer ${
              hasUnsavedChanges
                ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold shadow-xs'
                : 'bg-white hover:bg-slate-100 text-slate-900 shadow-xs'
            }`}
            title={hasUnsavedChanges ? "Có thay đổi chưa lưu - Bấm để lưu báo giá lên Cloud" : "Lưu Báo Giá Lên Cloud"}
          >
            {isSaving ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin shrink-0 text-slate-800" />
                <span className="truncate">Đang Lưu Lên Cloud...</span>
              </>
            ) : (
              <>
                <Save className={`w-4 h-4 ${hasUnsavedChanges ? 'text-slate-950' : 'text-slate-900'} shrink-0`} />
                <span className="truncate">
                  {hasUnsavedChanges ? 'Lưu Báo Giá (Chưa Lưu)' : 'Lưu Báo Giá Lên Cloud'}
                </span>
                {hasUnsavedChanges && (
                  <span className="w-1.5 h-1.5 rounded-full bg-slate-950 shrink-0" />
                )}
              </>
            )}
          </button>

          {onOpenFreightRateBenchmarking && (
            <button
              type="button"
              onClick={onOpenFreightRateBenchmarking}
              className="press-physics-subtle w-full flex items-center justify-center space-x-1.5 bg-[#16233F] hover:bg-[#1D2D50] text-blue-200 border border-blue-500/30 font-bold text-xs py-1.5 px-3 rounded-xl transition-colors cursor-pointer"
              title="Đối soát cước thị trường & Tối ưu tỷ lệ chốt đơn (Phase 72)"
            >
              <BarChart3 className="w-3.5 h-3.5 text-blue-400" />
              <span>Đối Soát Cước & Tối Ưu Lãi (P.72)</span>
            </button>
          )}

          {onOpenSendModal && (
            <button
              type="button"
              onClick={onOpenSendModal}
              className="press-physics-subtle w-full flex items-center justify-center space-x-2 bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs py-2 px-3 rounded-xl transition-colors cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Gửi Khách Hàng (Email & Link)</span>
            </button>
          )}

          {(onOpenDebitNote || onOpenStatementOfAccount) && (
            <div className={`grid gap-1.5 ${onOpenDebitNote && onOpenStatementOfAccount ? 'grid-cols-2' : 'grid-cols-1'}`}>
              {onOpenDebitNote && (
                <button
                  type="button"
                  onClick={onOpenDebitNote}
                  className="press-physics-subtle w-full flex items-center justify-center space-x-1.5 bg-[#16233F] hover:bg-[#1D2D50] text-blue-200 border border-blue-500/30 font-bold text-xs py-1.5 px-2.5 rounded-xl transition-colors cursor-pointer"
                  title="Lập Debit Note (Giấy Báo Nợ) gửi khách hàng kèm mã VietQR"
                >
                  <Receipt className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                  <span className="truncate">Debit Note</span>
                </button>
              )}
              {onOpenStatementOfAccount && (
                <button
                  type="button"
                  onClick={onOpenStatementOfAccount}
                  className="press-physics-subtle w-full flex items-center justify-center space-x-1.5 bg-[#16233F] hover:bg-[#1D2D50] text-teal-200 border border-teal-500/35 font-bold text-xs py-1.5 px-2.5 rounded-xl transition-colors cursor-pointer"
                  title="Xem Bảng đối chiếu công nợ (Statement of Account - SOA) của khách hàng hiện tại"
                >
                  <FileText className="w-3.5 h-3.5 text-teal-400 shrink-0" />
                  <span className="truncate">Công Nợ SOA</span>
                </button>
              )}
            </div>
          )}

          {/* Quick Preview & Export buttons */}
          <div className="grid grid-cols-3 gap-1.5">
            <button
              type="button"
              onClick={onOpenPreview}
              className="press-physics-subtle flex items-center justify-center space-x-1 bg-[#16233F] hover:bg-[#1D2D50] text-slate-200 text-xs py-1.5 px-2 rounded-lg border border-white/10 transition-colors cursor-pointer"
              title="Xem trước A4"
            >
              <Eye className="w-3 h-3" />
              <span>Xem</span>
            </button>

            <button
              type="button"
              onClick={() => onOpenGeneratePdf ? onOpenGeneratePdf() : onExportPdf(activeCurrency)}
              className="press-physics-subtle flex items-center justify-center space-x-1 bg-[#16233F] hover:bg-[#1D2D50] text-slate-200 text-xs py-1.5 px-2 rounded-lg border border-white/10 transition-colors cursor-pointer"
              title={`Xuất file PDF (${activeCurrency})`}
            >
              <FileDown className="w-3 h-3 text-blue-400" />
              <span>PDF</span>
            </button>

            <button
              type="button"
              onClick={() => onExportExcel(activeCurrency)}
              className="press-physics-subtle flex items-center justify-center space-x-1 bg-[#16233F] hover:bg-[#1D2D50] text-slate-200 text-xs py-1.5 px-2 rounded-lg border border-white/10 transition-colors cursor-pointer"
              title={`Xuất Excel (${activeCurrency})`}
            >
              <FileSpreadsheet className="w-3 h-3 text-emerald-400" />
              <span>Excel</span>
            </button>
          </div>
        </div>

      </div>
      )}

    </div>
  );
};
