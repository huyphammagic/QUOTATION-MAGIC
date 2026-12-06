import React, { useState, useEffect, useMemo } from 'react';
import { 
  ShipmentRecord, 
  ShipmentStatus, 
  ShipmentServiceMode 
} from '../../types/shipment';
import { CompanyProfile, CustomerInfo, QuoteData } from '../../types/logistics';
import { 
  getShipments, 
  getShipmentSummaryStats, 
  updateShipment 
} from '../../services/shipment/shipmentService';
import { ShipmentDisbursementService } from '../../services/shipment/shipmentDisbursementService';
import { ShipmentPaymentService } from '../../services/shipment/shipmentPaymentService';
import { CreateShipmentModal } from './CreateShipmentModal';
import { ShipmentDetailModal } from './ShipmentDetailModal';
import { 
  Package, 
  Plus, 
  Search, 
  Filter, 
  RefreshCw, 
  Ship, 
  Plane, 
  Truck, 
  FileCheck2, 
  Layers, 
  Clock, 
  Calendar, 
  CheckCircle2, 
  AlertCircle, 
  Anchor, 
  ChevronRight, 
  ExternalLink,
  Kanban,
  ListFilter,
  ArrowUpDown,
  Building2,
  ShieldAlert,
  Compass,
  Box,
  Sparkles,
  Wallet,
  CreditCard
} from 'lucide-react';
import { RouteParticleBeamMap } from './simulation/RouteParticleBeamMap';
import { ContainerCargoSimulator } from './simulation/ContainerCargoSimulator';

interface ShipmentOperationalWorkspaceProps {
  companyId: string;
  customers?: CustomerInfo[];
  allQuotes?: QuoteData[];
  companyProfile?: CompanyProfile;
  onOpenQuotation?: (quoteId: string) => void;
  onOpenCarrierInvoiceAudit?: (shipmentId?: string) => void;
  onOpenDebitNote?: (quote: QuoteData) => void;
  onOpenPaymentHub?: (quoteId: string) => void;
  onOpenExpenseFundingHub?: () => void;
  currentUser?: { uid: string; displayName?: string; email?: string };
  activeLanguage?: 'vi' | 'en';
}

const STATUS_MAP: Record<ShipmentStatus, { vi: string; en: string; color: string }> = {
  DRAFT: { vi: 'Bản nháp', en: 'Draft', color: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300' },
  BOOKING_REQUESTED: { vi: 'Chờ Booking', en: 'Booking Req', color: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300' },
  BOOKED: { vi: 'Đã có Booking', en: 'Booked', color: 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300' },
  IN_TRANSIT: { vi: 'Đang vận chuyển', en: 'In Transit', color: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300' },
  ARRIVED: { vi: 'Đã đến cảng', en: 'Arrived', color: 'bg-cyan-100 text-cyan-800 dark:bg-cyan-950/60 dark:text-cyan-300' },
  CUSTOMS_CLEARANCE: { vi: 'Hải quan', en: 'Customs', color: 'bg-purple-100 text-purple-800 dark:bg-purple-950/60 dark:text-purple-300' },
  DELIVERING: { vi: 'Đang giao kho', en: 'Delivering', color: 'bg-orange-100 text-orange-800 dark:bg-orange-950/60 dark:text-orange-300' },
  DELIVERED: { vi: 'Đã giao hàng', en: 'Delivered', color: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300' },
  COMPLETED: { vi: 'Hoàn tất hồ sơ', en: 'Completed', color: 'bg-emerald-200 text-emerald-900 dark:bg-emerald-900/80 dark:text-emerald-200' },
  CANCELLED: { vi: 'Đã hủy', en: 'Cancelled', color: 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300' },
};

export const ShipmentOperationalWorkspace: React.FC<ShipmentOperationalWorkspaceProps> = ({
  companyId,
  customers = [],
  allQuotes = [],
  companyProfile,
  onOpenQuotation,
  onOpenCarrierInvoiceAudit,
  onOpenDebitNote,
  onOpenPaymentHub,
  onOpenExpenseFundingHub,
  currentUser = { uid: 'user_default', displayName: 'Logistics Operator' },
  activeLanguage = 'vi',
}) => {
  const [shipments, setShipments] = useState<ShipmentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedStatus, setSelectedStatus] = useState<ShipmentStatus | 'ALL'>('ALL');
  const [selectedMode, setSelectedMode] = useState<ShipmentServiceMode | 'ALL'>('ALL');
  const [onlyUnbilledAdvances, setOnlyUnbilledAdvances] = useState(false);
  const [onlyOutstandingPayments, setOnlyOutstandingPayments] = useState(false);
  const [disbursementVersion, setDisbursementVersion] = useState(0);
  const [paymentVersion, setPaymentVersion] = useState(0);
  const [viewMode, setViewMode] = useState<'list' | 'kanban' | 'simulation'>('list');
  const [simShipmentId, setSimShipmentId] = useState<string | null>(null);
  const [simViewTab, setSimViewTab] = useState<'route' | 'cargo'>('route');

  // Modals
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [selectedShipment, setSelectedShipment] = useState<ShipmentRecord | null>(null);
  const [detailInitialTab, setDetailInitialTab] = useState<'overview' | 'financial'>('overview');
  const [detailInitialFinancialSection, setDetailInitialFinancialSection] = useState<'payments' | 'disbursements'>('payments');

  // Stats
  const [stats, setStats] = useState({
    totalActive: 0,
    inTransit: 0,
    arrivingSoon: 0,
    customsPending: 0,
    delivered: 0,
  });

  const fetchShipmentData = async () => {
    try {
      setLoading(true);
      const [res, statsRes] = await Promise.all([
        getShipments(companyId, {
          status: selectedStatus,
          serviceMode: selectedMode,
          searchQuery,
          pageLimit: 50,
        }),
        getShipmentSummaryStats(companyId),
      ]);
      setShipments(res.shipments);
      setStats(statsRes);
    } catch (err) {
      console.error('Error loading shipments:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchShipmentData();
  }, [companyId, selectedStatus, selectedMode]);

  useEffect(() => {
    const bumpDisb = () => setDisbursementVersion(v => v + 1);
    const bumpPay = () => setPaymentVersion(v => v + 1);
    const bumpBoth = () => {
      setDisbursementVersion(v => v + 1);
      setPaymentVersion(v => v + 1);
    };
    const unsubDisbFirestore = ShipmentDisbursementService.subscribeToDisbursementsSync(() => bumpDisb());
    const unsubPayFirestore = ShipmentPaymentService.subscribeToPaymentsSync(() => bumpPay());
    window.addEventListener('shipment-disbursements-updated', bumpDisb);
    window.addEventListener('shipment-payments-updated', bumpPay);
    window.addEventListener('cloud-vault-module-updated', bumpBoth);
    return () => {
      unsubDisbFirestore();
      unsubPayFirestore();
      window.removeEventListener('shipment-disbursements-updated', bumpDisb);
      window.removeEventListener('shipment-payments-updated', bumpPay);
      window.removeEventListener('cloud-vault-module-updated', bumpBoth);
    };
  }, [companyId]);

  const disbursementMap = useMemo(() => {
    return ShipmentDisbursementService.getDisbursementMapByShipment(shipments);
  }, [shipments, disbursementVersion]);

  const paymentMap = useMemo(() => {
    return ShipmentPaymentService.getPaymentMapByShipment(shipments, allQuotes);
  }, [shipments, allQuotes, paymentVersion, disbursementVersion]);

  const workspaceDisbursementTotals = useMemo(() => {
    const all = ShipmentDisbursementService.getAllDisbursements(companyId);
    const summary = ShipmentDisbursementService.computeDisbursementSummary(all);
    let shipmentsWithUnbilledCount = 0;
    let attentionShipmentsCount = 0;
    disbursementMap.forEach((m) => {
      if (m.unbilledCount > 0) shipmentsWithUnbilledCount++;
      if (m.needsAttentionAlert) attentionShipmentsCount++;
    });
    return { summary, shipmentsWithUnbilledCount, attentionShipmentsCount };
  }, [disbursementMap, disbursementVersion, companyId]);

  const workspacePaymentTotals = useMemo(() => {
    let totalReceivableVnd = 0;
    let totalPaidVnd = 0;
    let outstandingVnd = 0;
    let pendingVerifyCount = 0;
    let shipmentsWithBalanceCount = 0;
    let alertCount = 0;
    let totalReceiptsCount = 0;

    paymentMap.forEach((m) => {
      totalReceivableVnd += m.totalReceivableVnd;
      totalPaidVnd += m.totalPaidVnd;
      outstandingVnd += m.outstandingBalanceVnd;
      pendingVerifyCount += m.pendingVerifyCount;
      totalReceiptsCount += m.totalPaymentsCount;
      if (m.outstandingBalanceVnd > 1000) shipmentsWithBalanceCount++;
      if (m.needsPaymentAlert) alertCount++;
    });

    return {
      totalReceivableVnd,
      totalPaidVnd,
      outstandingVnd,
      pendingVerifyCount,
      shipmentsWithBalanceCount,
      alertCount,
      totalReceiptsCount,
    };
  }, [paymentMap, paymentVersion, disbursementVersion]);

  const openShipmentModal = (
    s: ShipmentRecord,
    tab: 'overview' | 'financial' = 'overview',
    financialSection: 'payments' | 'disbursements' = 'payments'
  ) => {
    setDetailInitialTab(tab);
    setDetailInitialFinancialSection(financialSection);
    setSelectedShipment(s);
  };

  const handleCreated = (newShipment: ShipmentRecord) => {
    setShipments(prev => [newShipment, ...prev]);
    openShipmentModal(newShipment, 'overview');
    fetchShipmentData();
  };

  const handleUpdated = (updated: ShipmentRecord) => {
    setShipments(prev => prev.map(s => s.id === updated.id ? updated : s));
    setSelectedShipment(updated);
  };

  // Filtered in memory for instant responsiveness
  const filteredShipments = useMemo(() => {
    return shipments.filter(s => {
      if (selectedStatus !== 'ALL' && s.status !== selectedStatus) return false;
      if (selectedMode !== 'ALL' && s.serviceMode !== selectedMode) return false;
      if (onlyUnbilledAdvances) {
        const m = disbursementMap.get(s.id);
        if (!m || m.unbilledCount === 0) return false;
      }
      if (onlyOutstandingPayments) {
        const pm = paymentMap.get(s.id);
        if (!pm || pm.outstandingBalanceVnd <= 1000) return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchNumber = s.shipmentNumber.toLowerCase().includes(q);
        const matchQuote = s.quotationNumber?.toLowerCase().includes(q);
        const matchCustomer = s.customerName?.toLowerCase().includes(q);
        const matchBl = s.blAwbNumber?.toLowerCase().includes(q);
        const matchBooking = s.bookingNumber?.toLowerCase().includes(q);
        const matchCont = s.containers?.some(c => c.containerNumber.toLowerCase().includes(q));
        if (!matchNumber && !matchQuote && !matchCustomer && !matchBl && !matchBooking && !matchCont) {
          return false;
        }
      }
      return true;
    });
  }, [shipments, selectedStatus, selectedMode, onlyUnbilledAdvances, onlyOutstandingPayments, disbursementMap, paymentMap, searchQuery]);

  const activeSimShipment = useMemo(() => {
    if (simShipmentId) {
      const found = filteredShipments.find(s => s.id === simShipmentId);
      if (found) return found;
    }
    return filteredShipments[0] || null;
  }, [filteredShipments, simShipmentId]);

  const getModeIcon = (mode: ShipmentServiceMode) => {
    switch (mode) {
      case 'AIR': return <Plane className="w-4 h-4 text-sky-500" />;
      case 'TRUCKING': return <Truck className="w-4 h-4 text-amber-500" />;
      case 'CUSTOMS': return <FileCheck2 className="w-4 h-4 text-emerald-500" />;
      case 'SEA_LCL': return <Layers className="w-4 h-4 text-indigo-500" />;
      default: return <Ship className="w-4 h-4 text-blue-500" />;
    }
  };

  return (
    <div className="p-4 sm:p-6 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-blue-600 text-white shadow-xs">
              <Package className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
                {activeLanguage === 'vi' ? 'Không Gian Điều Hành Lô Hàng (Shipments)' : 'Shipment Operations Workspace'}
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {activeLanguage === 'vi' 
                  ? 'Theo dõi vòng đời vận hành từ Báo giá → Booking → Vận tải → Hải quan → Giao hàng'
                  : 'Manage operational lifecycle from Quote → Booking → Transport → Customs → POD'
                }
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={fetchShipmentData}
            title={activeLanguage === 'vi' ? 'Tải lại danh sách' : 'Refresh'}
            className="p-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors shadow-2xs"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>

          {onOpenExpenseFundingHub && (
            <button
              type="button"
              onClick={onOpenExpenseFundingHub}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-violet-200 dark:border-violet-800/70 bg-violet-50/70 dark:bg-violet-950/40 text-violet-800 dark:text-violet-200 hover:bg-violet-100 dark:hover:bg-violet-900/60 text-xs font-semibold shadow-2xs transition-all cursor-pointer"
            >
              <Wallet className="w-4 h-4 text-violet-600 dark:text-violet-400" />
              <span>{activeLanguage === 'vi' ? 'Quỹ Chi: Công Ty / Cá Nhân' : 'Company & Personal Funds'}</span>
              {workspaceDisbursementTotals.summary.pendingReimburseCount > 0 && (
                <span className="px-1.5 py-0.2 rounded bg-rose-600 text-white text-[10px] font-bold">
                  {workspaceDisbursementTotals.summary.pendingReimburseCount}
                </span>
              )}
            </button>
          )}

          {onOpenCarrierInvoiceAudit && (
            <button
              type="button"
              onClick={() => onOpenCarrierInvoiceAudit()}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900/60 text-xs font-semibold shadow-2xs transition-all cursor-pointer"
            >
              <ShieldAlert className="w-4 h-4 text-rose-600 dark:text-rose-400" />
              <span>{activeLanguage === 'vi' ? 'Đối Soát Cước Hãng Tàu' : 'Carrier Invoice Audit'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-sm transition-all"
          >
            <Plus className="w-4 h-4" />
            <span>{activeLanguage === 'vi' ? 'Tạo Lô Hàng Mới' : 'New Shipment'}</span>
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400 block mb-1">
            {activeLanguage === 'vi' ? 'Đang Xử Lý' : 'Active Shipments'}
          </span>
          <span className="text-2xl font-bold font-mono text-slate-900 dark:text-slate-100">
            {stats.totalActive}
          </span>
        </div>

        <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs">
          <span className="text-xs font-medium text-indigo-600 dark:text-indigo-400 block mb-1">
            {activeLanguage === 'vi' ? 'Đang Vận Chuyển' : 'In Transit'}
          </span>
          <span className="text-2xl font-bold font-mono text-indigo-600 dark:text-indigo-400">
            {stats.inTransit}
          </span>
        </div>

        <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs">
          <span className="text-xs font-medium text-cyan-600 dark:text-cyan-400 block mb-1">
            {activeLanguage === 'vi' ? 'Cập Cảng Đích' : 'Arrived at POD'}
          </span>
          <span className="text-2xl font-bold font-mono text-cyan-600 dark:text-cyan-400">
            {stats.arrivingSoon}
          </span>
        </div>

        <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs">
          <span className="text-xs font-medium text-purple-600 dark:text-purple-400 block mb-1">
            {activeLanguage === 'vi' ? 'Hải Quan' : 'Customs'}
          </span>
          <span className="text-2xl font-bold font-mono text-purple-600 dark:text-purple-400">
            {stats.customsPending}
          </span>
        </div>

        <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs col-span-2 sm:col-span-1">
          <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400 block mb-1">
            {activeLanguage === 'vi' ? 'Đã Giao / Xong' : 'Delivered & POD'}
          </span>
          <span className="text-2xl font-bold font-mono text-emerald-600 dark:text-emerald-400">
            {stats.delivered}
          </span>
        </div>
      </div>

      {/* Company-wide Financial Control Strips: Customer Payments & Disbursements */}
      {(shipments.length > 0 || workspaceDisbursementTotals.summary.totalCount > 0) && (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
          {/* Strip 1: Customer Collections & Receivables */}
          <div className={`p-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
            workspacePaymentTotals.alertCount > 0
              ? 'bg-emerald-50/40 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-800/70'
              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
          }`}>
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0 bg-emerald-100/80 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400">
                <CreditCard className="w-4.5 h-4.5" />
              </div>
              <div className="text-xs min-w-0">
                <div className="font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2 flex-wrap">
                  <span>{activeLanguage === 'vi' ? 'Thu Tiền Khách Hàng (Toàn Bộ Lô)' : 'Customer Collections'}</span>
                  {workspacePaymentTotals.alertCount > 0 && (
                    <span className="px-2 py-0.5 rounded bg-amber-100 dark:bg-amber-900/70 text-amber-800 dark:text-amber-200 text-[11px] font-semibold">
                      {workspacePaymentTotals.alertCount} lô cần kiểm tra thanh toán
                    </span>
                  )}
                </div>
                <div className="text-[11px] text-slate-600 dark:text-slate-400 font-mono tabular-nums mt-0.5 flex flex-wrap gap-x-3">
                  <span>Phải thu: <strong className="text-slate-800 dark:text-slate-200">{workspacePaymentTotals.totalReceivableVnd.toLocaleString()} đ</strong></span>
                  <span className="text-emerald-700 dark:text-emerald-400">Đã thu: <strong>{workspacePaymentTotals.totalPaidVnd.toLocaleString()} đ</strong></span>
                  <span className="text-amber-700 dark:text-amber-300">Còn nợ: <strong>{workspacePaymentTotals.outstandingVnd.toLocaleString()} đ</strong></span>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setOnlyOutstandingPayments(v => !v)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer shrink-0 ${
                onlyOutstandingPayments
                  ? 'bg-emerald-600 text-white border-emerald-600'
                  : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-emerald-500'
              }`}
            >
              {onlyOutstandingPayments
                ? `Đang lọc khách còn nợ (${workspacePaymentTotals.shipmentsWithBalanceCount})`
                : `Khách còn nợ tiền (${workspacePaymentTotals.shipmentsWithBalanceCount})`}
            </button>
          </div>

          {/* Strip 2: Customer Advances / Disbursements */}
          {workspaceDisbursementTotals.summary.totalCount > 0 && (
            <div className={`p-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
              workspaceDisbursementTotals.attentionShipmentsCount > 0
                ? 'bg-amber-50/70 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800/70'
                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
            }`}>
              <div className="flex items-center gap-3 min-w-0">
                <div className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                  workspaceDisbursementTotals.attentionShipmentsCount > 0
                    ? 'bg-amber-100 dark:bg-amber-900/60 text-amber-700 dark:text-amber-300'
                    : 'bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400'
                }`}>
                  <Wallet className="w-4.5 h-4.5" />
                </div>
                <div className="text-xs min-w-0">
                  <div className="font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2 flex-wrap">
                    <span>{activeLanguage === 'vi' ? 'Chi Phí Ứng Trước (Chi Hộ)' : 'Advance Disbursements'}</span>
                    {workspaceDisbursementTotals.attentionShipmentsCount > 0 && (
                      <span className="px-2 py-0.5 rounded bg-amber-100 dark:bg-amber-900/70 text-amber-800 dark:text-amber-200 text-[11px] font-semibold">
                        {workspaceDisbursementTotals.attentionShipmentsCount} lô cần xuất D/N
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-600 dark:text-slate-400 font-mono tabular-nums mt-0.5 flex flex-wrap gap-x-3">
                    <span>Đã ứng: <strong className="text-slate-800 dark:text-slate-200">{workspaceDisbursementTotals.summary.totalDisbursedVnd.toLocaleString()} đ</strong></span>
                    <span className="text-sky-700 dark:text-sky-400">TK Cty: <strong>{workspaceDisbursementTotals.summary.companyFundedVnd.toLocaleString()} đ</strong></span>
                    <span className="text-violet-700 dark:text-violet-400">TK Cá nhân: <strong>{workspaceDisbursementTotals.summary.personalFundedVnd.toLocaleString()} đ</strong></span>
                    {workspaceDisbursementTotals.summary.pendingReimburseCount > 0 && (
                      <span className="text-rose-700 dark:text-rose-400">Chờ hoàn CN: <strong>{workspaceDisbursementTotals.summary.pendingReimburseVnd.toLocaleString()} đ</strong></span>
                    )}
                    <span className="text-amber-700 dark:text-amber-300">Chưa D/N: <strong>{workspaceDisbursementTotals.summary.unbilledVnd.toLocaleString()} đ</strong></span>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setOnlyUnbilledAdvances(v => !v)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer shrink-0 ${
                  onlyUnbilledAdvances
                    ? 'bg-amber-600 text-white border-amber-600'
                    : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-amber-400'
                }`}
              >
                {onlyUnbilledAdvances
                  ? `Đang lọc chi hộ (${workspaceDisbursementTotals.shipmentsWithUnbilledCount})`
                  : `Chưa xuất D/N (${workspaceDisbursementTotals.shipmentsWithUnbilledCount})`}
              </button>
            </div>
          )}
        </div>
      )}

      {/* Filter & View Toolbar */}
      <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-3 flex-1 flex-wrap sm:flex-nowrap">
          {/* Search bar */}
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={activeLanguage === 'vi' ? 'Tìm mã lô hàng, khách hàng, B/L, cont, booking...' : 'Search shipment, client, B/L, container...'}
              className="w-full text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 pl-9 pr-3 py-2 text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-blue-500 placeholder-slate-400"
            />
          </div>

          {/* Mode filter */}
          <select
            value={selectedMode}
            onChange={(e) => setSelectedMode(e.target.value as ShipmentServiceMode | 'ALL')}
            className="text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-slate-800 dark:text-slate-200 focus:ring-2 focus:ring-blue-500"
          >
            <option value="ALL">{activeLanguage === 'vi' ? 'Tất cả phương thức' : 'All Modes'}</option>
            <option value="SEA_FCL">Đường Biển FCL</option>
            <option value="SEA_LCL">Đường Biển LCL</option>
            <option value="AIR">Hàng Không Air</option>
            <option value="TRUCKING">Đường Bộ (Trucking)</option>
            <option value="CUSTOMS">Thủ Tục Hải Quan</option>
          </select>

          {/* Status filter */}
          <select
            value={selectedStatus}
            onChange={(e) => setSelectedStatus(e.target.value as ShipmentStatus | 'ALL')}
            className="text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-slate-800 dark:text-slate-200 focus:ring-2 focus:ring-blue-500"
          >
            <option value="ALL">{activeLanguage === 'vi' ? 'Tất cả trạng thái' : 'All Statuses'}</option>
            {Object.entries(STATUS_MAP).map(([k, val]) => (
              <option key={k} value={k}>
                {activeLanguage === 'vi' ? val.vi : val.en}
              </option>
            ))}
          </select>
        </div>

        {/* View Switch */}
        <div className="flex items-center gap-1 self-end lg:self-center border border-slate-200 dark:border-slate-800 rounded-lg p-0.5 bg-slate-50 dark:bg-slate-800/60">
          <button
            type="button"
            onClick={() => setViewMode('list')}
            className={`flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-semibold transition-colors ${
              viewMode === 'list'
                ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-2xs'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-800'
            }`}
          >
            <ListFilter className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{activeLanguage === 'vi' ? 'Danh Sách' : 'List'}</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('kanban')}
            className={`flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-semibold transition-colors ${
              viewMode === 'kanban'
                ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-2xs'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-800'
            }`}
          >
            <Kanban className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Kanban</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('simulation')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
              viewMode === 'simulation'
                ? 'bg-cyan-500 text-slate-950 font-bold shadow-2xs'
                : 'text-slate-500 dark:text-slate-400 hover:text-cyan-500'
            }`}
          >
            <Compass className={`w-3.5 h-3.5 ${viewMode === 'simulation' ? 'text-slate-950 animate-spin-slow' : 'text-cyan-500'}`} />
            <span className="hidden sm:inline">{activeLanguage === 'vi' ? 'Mô Phỏng 3D / Hải Trình' : '3D Sim & Radar'}</span>
          </button>
        </div>
      </div>

      {/* Main View: List or Kanban */}
      {filteredShipments.length === 0 ? (
        <div className="p-12 text-center rounded-2xl border border-dashed border-slate-300 dark:border-slate-800 bg-white/50 dark:bg-slate-900/50 space-y-3">
          <Package className="w-12 h-12 text-slate-300 dark:text-slate-700 mx-auto" />
          <h3 className="text-base font-semibold text-slate-700 dark:text-slate-300">
            {activeLanguage === 'vi' ? 'Không tìm thấy lô hàng nào' : 'No shipments found'}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            {activeLanguage === 'vi' 
              ? 'Tạo lô hàng mới trực tiếp hoặc chuyển đổi nhanh từ báo giá đã được duyệt.'
              : 'Create a new shipment or convert directly from an approved quotation.'
            }
          </p>
          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-sm transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>{activeLanguage === 'vi' ? 'Khởi tạo lô hàng ngay' : 'Create Shipment Now'}</span>
          </button>
        </div>
      ) : viewMode === 'list' ? (
        /* TABLE VIEW */
        <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xs">
          <table className="w-full text-left text-xs text-slate-600 dark:text-slate-300">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-700 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800 font-semibold">
              <tr>
                <th className="px-4 py-3">{activeLanguage === 'vi' ? 'Mã Lô Hàng' : 'Shipment No.'}</th>
                <th className="px-4 py-3">{activeLanguage === 'vi' ? 'Khách Hàng' : 'Customer'}</th>
                <th className="px-4 py-3">{activeLanguage === 'vi' ? 'Dịch Vụ' : 'Mode'}</th>
                <th className="px-4 py-3">{activeLanguage === 'vi' ? 'Tuyến Vận Chuyển' : 'Route'}</th>
                <th className="px-4 py-3">{activeLanguage === 'vi' ? 'Hãng Vận Tải' : 'Carrier / Vessel'}</th>
                <th className="px-4 py-3">{activeLanguage === 'vi' ? 'Lịch Trình (ETD/ETA)' : 'Schedule'}</th>
                <th className="px-4 py-3">{activeLanguage === 'vi' ? 'Containers / Kiện' : 'Cargo / Cont'}</th>
                <th className="px-4 py-3">{activeLanguage === 'vi' ? 'Khách Thanh Toán' : 'Payments'}</th>
                <th className="px-4 py-3">{activeLanguage === 'vi' ? 'Chi Hộ / Ứng Trước' : 'Disbursements'}</th>
                <th className="px-4 py-3">{activeLanguage === 'vi' ? 'Trạng Thái' : 'Status'}</th>
                <th className="px-4 py-3 text-right">{activeLanguage === 'vi' ? 'Chi Tiết' : 'Action'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredShipments.map((s) => {
                const statusMeta = STATUS_MAP[s.status] || STATUS_MAP.DRAFT;
                const disb = disbursementMap.get(s.id);
                const pay = paymentMap.get(s.id);
                return (
                  <tr 
                    key={s.id} 
                    onClick={() => openShipmentModal(s, 'overview')}
                    className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 cursor-pointer transition-colors"
                  >
                    <td className="px-4 py-3">
                      <div className="font-mono font-bold text-blue-600 dark:text-blue-400">
                        {s.shipmentNumber}
                      </div>
                      {s.quotationNumber && (
                        <span className="text-2xs text-slate-400 font-mono">
                          Ref: {s.quotationNumber}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 font-semibold text-slate-900 dark:text-slate-100 max-w-[180px] truncate">
                      {s.customerName}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1.5">
                        {getModeIcon(s.serviceMode)}
                        <span className="font-medium text-slate-700 dark:text-slate-300">
                          {s.serviceMode}
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-3 max-w-[200px]">
                      <div className="truncate text-slate-800 dark:text-slate-200 font-medium">
                        {s.origin} → {s.destination}
                      </div>
                      <span className="text-2xs px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500">
                        {s.incoterm || 'FOB'}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="text-slate-800 dark:text-slate-200 font-medium">
                        {s.carrierName || '—'}
                      </div>
                      {s.vesselFlightName && (
                        <div className="text-2xs text-slate-500">
                          {s.vesselFlightName} {s.voyageFlightNumber ? `(${s.voyageFlightNumber})` : ''}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="text-2xs text-slate-500">
                        ETD: <span className="font-medium text-slate-700 dark:text-slate-300">{s.etdActual || s.etdPlanned || '—'}</span>
                      </div>
                      <div className="text-2xs text-slate-500">
                        ETA: <span className="font-medium text-slate-700 dark:text-slate-300">{s.etaActual || s.etaPlanned || '—'}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      {s.containers && s.containers.length > 0 ? (
                        <span className="font-semibold text-blue-600 dark:text-blue-400">
                          {s.containers.length} Conts
                        </span>
                      ) : (
                        <span>{s.packageQuantity || 1} {s.packageType || 'Pkgs'}</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {pay && (pay.totalPaymentsCount > 0 || pay.totalReceivableVnd > 0) ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openShipmentModal(s, 'financial', 'payments');
                          }}
                          className={`text-left px-2 py-1 rounded-lg border text-[11px] font-mono tabular-nums cursor-pointer transition ${
                            pay.releaseGateStatus === 'READY_TO_RELEASE'
                              ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                              : pay.releaseGateStatus === 'PARTIAL_HOLD'
                              ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200'
                              : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300'
                          }`}
                        >
                          {pay.releaseGateStatus === 'READY_TO_RELEASE'
                            ? `Thu đủ ${pay.totalPaidVnd.toLocaleString()}đ`
                            : pay.totalPaidVnd > 0
                            ? `Đã thu ${pay.collectionRatePercent}% (Nợ ${pay.outstandingBalanceVnd.toLocaleString()}đ)`
                            : `Chưa thu (Nợ ${pay.outstandingBalanceVnd.toLocaleString()}đ)`}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openShipmentModal(s, 'financial', 'payments');
                          }}
                          className="text-[11px] text-slate-400 hover:text-emerald-600 cursor-pointer"
                        >
                          + Ghi thu tiền
                        </button>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {disb && disb.totalCount > 0 ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openShipmentModal(s, 'financial', 'disbursements');
                          }}
                          className={`text-left px-2 py-1 rounded-lg border text-[11px] font-mono tabular-nums cursor-pointer transition ${
                            disb.unbilledCount > 0
                              ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200'
                              : disb.billedPendingCount > 0
                              ? 'bg-blue-50 dark:bg-blue-950/40 border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300'
                              : 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                          }`}
                        >
                          {disb.unbilledCount > 0
                            ? `${disb.unbilledCount} chưa D/N (${disb.unbilledVnd.toLocaleString()}đ)`
                            : disb.billedPendingCount > 0
                            ? `Chờ thu ${disb.pendingPaymentVnd.toLocaleString()}đ`
                            : `Thu đủ ${disb.recoveredVnd.toLocaleString()}đ`}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openShipmentModal(s, 'financial', 'disbursements');
                          }}
                          className="text-[11px] text-slate-400 hover:text-blue-600 cursor-pointer"
                        >
                          + Ghi chi hộ
                        </button>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span className={`px-2.5 py-1 rounded-full text-2xs font-semibold ${statusMeta.color}`}>
                        {activeLanguage === 'vi' ? statusMeta.vi : statusMeta.en}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openShipmentModal(s, 'overview');
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-blue-50 hover:text-blue-600 dark:hover:bg-blue-950 dark:hover:text-blue-400 transition-colors"
                      >
                        {activeLanguage === 'vi' ? 'Xem' : 'View'}
                        <ChevronRight className="w-3 h-3" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : viewMode === 'kanban' ? (
        /* KANBAN BOARD VIEW */
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 overflow-x-auto pb-4">
          {[
            { 
              titleVi: 'Khởi Tạo & Chờ Booking', 
              titleEn: 'Booking Stage', 
              statuses: ['DRAFT', 'BOOKING_REQUESTED', 'BOOKED'], 
              color: 'border-blue-400 bg-blue-50/30 dark:bg-blue-950/20' 
            },
            { 
              titleVi: 'Đang Vận Chuyển', 
              titleEn: 'In Transit', 
              statuses: ['IN_TRANSIT'], 
              color: 'border-indigo-400 bg-indigo-50/30 dark:bg-indigo-950/20' 
            },
            { 
              titleVi: 'Đến Nơi & Hải Quan', 
              titleEn: 'Arrived & Customs', 
              statuses: ['ARRIVED', 'CUSTOMS_CLEARANCE'], 
              color: 'border-purple-400 bg-purple-50/30 dark:bg-purple-950/20' 
            },
            { 
              titleVi: 'Giao Hàng & Hoàn Tất', 
              titleEn: 'Delivery & Closed', 
              statuses: ['DELIVERING', 'DELIVERED', 'COMPLETED'], 
              color: 'border-emerald-400 bg-emerald-50/30 dark:bg-emerald-950/20' 
            },
          ].map(col => {
            const items = filteredShipments.filter(s => col.statuses.includes(s.status));
            return (
              <div 
                key={col.titleEn}
                className="flex flex-col rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40 p-3 min-h-[500px]"
              >
                <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800 mb-3">
                  <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200">
                    {activeLanguage === 'vi' ? col.titleVi : col.titleEn}
                  </h4>
                  <span className="px-2 py-0.5 rounded-full text-2xs font-bold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300">
                    {items.length}
                  </span>
                </div>

                <div className="space-y-3 flex-1 overflow-y-auto">
                  {items.map(s => {
                    const statusMeta = STATUS_MAP[s.status] || STATUS_MAP.DRAFT;
                    const disb = disbursementMap.get(s.id);
                    const pay = paymentMap.get(s.id);
                    return (
                      <div
                        key={s.id}
                        onClick={() => openShipmentModal(s, 'overview')}
                        className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs hover:border-blue-400 dark:hover:border-blue-600 cursor-pointer transition-all space-y-2"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-mono font-bold text-xs text-blue-600 dark:text-blue-400">
                            {s.shipmentNumber}
                          </span>
                          <span className={`px-2 py-0.5 rounded text-3xs font-semibold ${statusMeta.color}`}>
                            {activeLanguage === 'vi' ? statusMeta.vi : statusMeta.en}
                          </span>
                        </div>

                        <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {s.customerName}
                        </p>

                        <div className="text-2xs text-slate-500 truncate flex items-center gap-1">
                          {getModeIcon(s.serviceMode)}
                          <span>{s.origin} → {s.destination}</span>
                        </div>

                        {pay && (pay.totalPaymentsCount > 0 || pay.totalReceivableVnd > 0) && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openShipmentModal(s, 'financial', 'payments');
                            }}
                            className={`w-full text-left px-2 py-1 rounded-md border text-[11px] font-mono tabular-nums cursor-pointer ${
                              pay.releaseGateStatus === 'READY_TO_RELEASE'
                                ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                                : pay.releaseGateStatus === 'PARTIAL_HOLD'
                                ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200'
                                : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300'
                            }`}
                          >
                            {pay.releaseGateStatus === 'READY_TO_RELEASE'
                              ? `Thu tiền: Đủ (${pay.totalPaidVnd.toLocaleString()}đ)`
                              : `Thu ${pay.collectionRatePercent}% • Nợ ${pay.outstandingBalanceVnd.toLocaleString()}đ`}
                          </button>
                        )}

                        {disb && disb.totalCount > 0 && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openShipmentModal(s, 'financial', 'disbursements');
                            }}
                            className={`w-full text-left px-2 py-1 rounded-md border text-[11px] font-mono tabular-nums cursor-pointer ${
                              disb.unbilledCount > 0
                                ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200'
                                : disb.billedPendingCount > 0
                                ? 'bg-blue-50 dark:bg-blue-950/40 border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300'
                                : 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                            }`}
                          >
                            {disb.unbilledCount > 0
                              ? `Chi hộ: ${disb.unbilledCount} chưa D/N (${disb.unbilledVnd.toLocaleString()}đ)`
                              : disb.billedPendingCount > 0
                              ? `Chi hộ chờ thu: ${disb.pendingPaymentVnd.toLocaleString()}đ`
                              : `Chi hộ thu đủ: ${disb.recoveredVnd.toLocaleString()}đ`}
                          </button>
                        )}

                        <div className="flex items-center justify-between pt-1 text-2xs text-slate-400 border-t border-slate-100 dark:border-slate-800">
                          <span>{s.containers?.length || 1} {s.serviceMode === 'SEA_FCL' ? 'Cont' : 'Pkg'}</span>
                          <span>ETA: {s.etaActual || s.etaPlanned || '—'}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* SIMULATION & RADAR VIEW (EFFECTS 3 & 4) */
        <div className="space-y-6">
          {activeSimShipment ? (
            <>
              {/* Simulation Header & Fast Selector */}
              <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="p-2.5 rounded-xl bg-gradient-to-br from-cyan-500 to-blue-600 text-slate-950 font-bold shadow-md shadow-cyan-500/20">
                    <Compass className="w-5 h-5 text-slate-950 animate-spin-slow" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-sm font-bold text-slate-900 dark:text-slate-100">
                        {activeSimShipment.shipmentNumber}
                      </span>
                      <span className="text-xs px-2 py-0.5 rounded-full bg-cyan-100 text-cyan-800 dark:bg-cyan-950/60 dark:text-cyan-300 font-semibold">
                        {activeSimShipment.serviceMode}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {activeSimShipment.customerName} • {activeSimShipment.origin} ➔ {activeSimShipment.destination}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-3 flex-wrap">
                  {/* Selector for other shipments */}
                  <div className="flex items-center gap-2">
                    <label className="text-xs text-slate-500 dark:text-slate-400 font-medium hidden sm:inline">
                      {activeLanguage === 'vi' ? 'Chọn lô hàng:' : 'Select shipment:'}
                    </label>
                    <select
                      value={activeSimShipment.id}
                      onChange={(e) => setSimShipmentId(e.target.value)}
                      className="text-xs font-semibold rounded-lg px-3 py-2 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200 focus:ring-2 focus:ring-cyan-500 cursor-pointer"
                    >
                      {filteredShipments.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.shipmentNumber} - {s.customerName} ({s.origin} ➔ {s.destination})
                        </option>
                      ))}
                    </select>
                  </div>

                  <button
                    type="button"
                    onClick={() => setSelectedShipment(activeSimShipment)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-semibold transition cursor-pointer"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>{activeLanguage === 'vi' ? 'Mở Chi Tiết Lô Hàng' : 'View Full Details'}</span>
                  </button>
                </div>
              </div>

              {/* Sub Mode Toggle Bar */}
              <div className="p-3 bg-slate-900 dark:bg-slate-950 rounded-2xl border border-slate-800 flex flex-wrap items-center justify-between gap-3 shadow-lg">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSimViewTab('route')}
                    className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                      simViewTab === 'route'
                        ? 'bg-cyan-500 text-slate-950 shadow-md shadow-cyan-500/20'
                        : 'text-slate-400 hover:text-white bg-slate-800/80 hover:bg-slate-800'
                    }`}
                  >
                    <Compass className="w-4 h-4" />
                    {activeLanguage === 'vi' ? 'Hiệu Ứng 4: Tia Hạt Hải Trình POL ➔ POD (Great-Circle Beam)' : 'Route Particle Beam Map'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSimViewTab('cargo')}
                    className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                      simViewTab === 'cargo'
                        ? 'bg-amber-400 text-slate-950 shadow-md shadow-amber-400/20'
                        : 'text-slate-400 hover:text-white bg-slate-800/80 hover:bg-slate-800'
                    }`}
                  >
                    <Box className="w-4 h-4" />
                    {activeLanguage === 'vi' ? 'Hiệu Ứng 3: Mô Phỏng Tải Trọng Cont / Air Cargo 3D' : '3D Cargo Load Simulator'}
                  </button>
                </div>

                <div className="text-2xs text-slate-400 font-mono hidden md:flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-cyan-400 animate-ping" />
                  <span>Real-time Geodesic Arc & Stowage Computing Engine</span>
                </div>
              </div>

              {/* Active Simulation Content */}
              {simViewTab === 'route' ? (
                <RouteParticleBeamMap
                  pol={activeSimShipment.origin}
                  pod={activeSimShipment.destination}
                  mode={activeSimShipment.serviceMode}
                  transitTimeDays={activeSimShipment.transitTimeDays}
                  carrier={activeSimShipment.carrierName}
                  etd={activeSimShipment.etdPlanned || activeSimShipment.etdActual}
                  eta={activeSimShipment.etaPlanned || activeSimShipment.etaActual}
                />
              ) : (
                <ContainerCargoSimulator
                  containerType={activeSimShipment.containers?.[0]?.containerType || (activeSimShipment.serviceMode === 'AIR' ? 'PMC' : "40'HC")}
                  quantity={activeSimShipment.containers?.length || 1}
                  grossWeightKg={activeSimShipment.grossWeightKg || 18500}
                  volumeCbm={activeSimShipment.volumeCbm || 52}
                  commodity={activeSimShipment.commodity || 'Điện tử & Thiết bị viễn thông'}
                />
              )}
            </>
          ) : (
            <div className="p-12 text-center rounded-2xl border border-slate-800 bg-slate-900/40 text-slate-400 text-xs">
              {activeLanguage === 'vi' ? 'Chưa có lô hàng nào để kích hoạt mô phỏng hải trình.' : 'No active shipment selected for simulation.'}
            </div>
          )}
        </div>
      )}

      {/* MODAL: CREATE SHIPMENT */}
      {showCreateModal && (
        <CreateShipmentModal
          isOpen={showCreateModal}
          onClose={() => setShowCreateModal(false)}
          onCreated={handleCreated}
          companyId={companyId}
          customers={customers}
          currentUser={currentUser}
          activeLanguage={activeLanguage}
        />
      )}

      {/* MODAL: SHIPMENT DETAIL */}
      {selectedShipment && (
        <ShipmentDetailModal
          shipment={selectedShipment}
          isOpen={!!selectedShipment}
          onClose={() => setSelectedShipment(null)}
          onUpdated={handleUpdated}
          onOpenQuotation={onOpenQuotation}
          onOpenCarrierInvoiceAudit={onOpenCarrierInvoiceAudit}
          onOpenDebitNote={onOpenDebitNote}
          onOpenPaymentHub={onOpenPaymentHub}
          onOpenFundingHub={onOpenExpenseFundingHub}
          quotes={allQuotes}
          companyProfile={companyProfile}
          initialTab={detailInitialTab}
          initialFinancialSection={detailInitialFinancialSection}
          currentUser={currentUser}
          activeLanguage={activeLanguage}
        />
      )}
    </div>
  );
};
