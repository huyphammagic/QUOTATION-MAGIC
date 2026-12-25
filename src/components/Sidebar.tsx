import React, { useState, useEffect, useMemo, useRef } from 'react';
import { CompanyProfile, QuoteData } from '../types/logistics';
import { UserRole, ROLE_PERMISSIONS } from '../types/analytics';
import { NavigationLanguage, NAVIGATION_I18N } from '../i18n/navigation';
import { 
  loadSavedPinnedFavorites, 
  persistPinnedFavorites,
  loadSavedExpandedGroups,
  persistExpandedGroups,
  loadSavedSidebarCollapsed,
  persistSidebarCollapsed,
  loadSavedSidebarMinimalMode,
  persistSidebarMinimalMode,
} from '../utils/userPreferences';
import { subscribeToUserPreferences } from '../services/firebase/firestoreService';
import { updateUiPreferences } from '../services/firebase/cloudStorageVaultService';
import { 
  ChevronDown, 
  ChevronRight, 
  Building2, 
  ShieldCheck, 
  UserCheck, 
  CreditCard, 
  Settings, 
  FileText, 
  Plus, 
  Printer, 
  Users, 
  Receipt, 
  Database, 
  Ship, 
  Sparkles,
  Layers,
  History,
  Layout,
  Mail,
  Send,
  Calendar, 
  LayoutDashboard,
  TrendingUp, 
  Sliders, 
  Search, 
  Star, 
  PanelLeftClose, 
  PanelLeftOpen, 
  FileCheck2, 
  Anchor, 
  Box, 
  Lock, 
  Compass, 
  CheckCircle2, 
  Clock,
  CalendarCheck2, 
  ChevronLeft, 
  Package, 
  Radar, 
  SlidersHorizontal,
  X,
  FileCheck,
  Check,
  Award,
  Inbox,
  Swords,
  Flame,
  Scale,
  Dna,
  ShieldAlert,
  Calculator,
  BarChart3,
  Target,
  Eye,
  EyeOff,
  LayoutGrid,
  Zap,
  Briefcase,
  ArrowUp,
  Landmark,
  Banknote,
  BookOpen,
  Route,
  CircleDollarSign,
  ScanText,
  FileSignature,
  Columns3,
  Timer,
  Activity,
  Map as MapIcon,
  Trophy,
  Tags,
  WandSparkles,
  Radio
} from 'lucide-react';

export interface SidebarProps {
  company: CompanyProfile;
  savedQuotes: QuoteData[];
  customersCount?: number;
  surchargesCount?: number;
  rateMastersCount?: number;
  chargeMastersCount?: number;
  contractsCount?: number;
  shipmentsCount?: number;
  exchangeRate: number;
  lastAutoSaveTime: string | null;
  isAutoSaving?: boolean;
  isOpenMobile: boolean;
  onCloseMobile: () => void;
  onNewQuote: () => void;
  onOpenSavedQuotes: (filter?: string) => void;
  onOpenCompanyProfile: (tab?: 'directory' | 'profile' | 'branding' | 'sales' | 'bank' | 'preview' | 'financial') => void;
  onOpenCustomers: () => void;
  onOpenSurchargeCatalog: () => void;
  onOpenMasterRateHub?: (tab?: 'RATES' | 'CHARGES' | 'SUPPLIERS' | 'APPROVAL' | 'REQUESTS' | 'EXPIRING' | 'AUDIT') => void;
  onOpenRateSearch?: () => void;
  onOpenSmartAssistant?: () => void;
  onOpenDataBackup: () => void;
  onOpenPreview?: () => void;
  onOpenDocumentHistory?: () => void;
  onOpenTemplateBuilder?: () => void;
  onOpenGeneratePdf?: () => void;
  onOpenSendModal?: () => void;
  onOpenCommunication?: () => void;
  onOpenDocumentCenter?: () => void;
  onOpenSmartQuotationWorkspace?: () => void;
  onOpenEmailTemplates?: () => void;
  onOpenFollowUps?: () => void;
  onOpenOpportunityRadar?: () => void;
  onOpenDecisionWorkspace?: () => void;
  onOpenDashboard?: (tab?: string) => void;
  onOpenContracts?: () => void;
  onOpenProfitIntelligence?: () => void;
  onOpenPricingPolicies?: () => void;
  onOpenMasterDataReference?: (type: 'PORT' | 'CONTAINER_TYPE' | 'INCOTERM' | 'PAYMENT_TERM') => void;
  onSelectTransportMode?: (mode: 'SEA_FCL' | 'SEA_LCL' | 'AIR_FREIGHT' | 'INLAND_TRUCKING' | 'CUSTOMS_CLEARANCE') => void;
  onOpenShipmentWorkspace?: () => void;
  onOpenControlTower?: () => void;
  onOpenActionCenter?: () => void;
  onOpenEngagementRadar?: () => void;
  onOpenDealCloser?: () => void;
  onOpenRfqInbox?: () => void;
  onOpenCompetitorRadar?: () => void;
  onOpenCustomerReengagement?: () => void;
  onOpenValiditySurcharge?: () => void;
  onOpenDemDetPort?: () => void;
  onOpenGoldenHourRadar?: () => void;
  onOpenConcessionGuard?: () => void;
  onOpenEnterpriseTender?: () => void;
  onOpenCustomerDna?: () => void;
  onOpenCarrierInvoiceAudit?: () => void;
  onOpenQuotationPayments?: (quoteId?: string) => void;
  onOpenDocumentParser?: () => void;
  onOpenHsCodeTariff?: () => void;
  onOpenFreightRateBenchmarking?: () => void;
  onOpenDebitNoteManagement?: () => void;
  onOpenMultiOptionQuote?: () => void;
  onOpenExchangeRateHub?: () => void;
  onOpenRoutePresets?: () => void;
  onOpenCustomer360?: () => void;
  onOpenSmartSurcharge?: () => void;
  onOpenExpenseFundingHub?: () => void;
  onOpenPayrollStudio?: () => void;
  onOpenAttendanceOvertime?: () => void;
  onOpenFeeLibrary?: () => void;
  pendingPersonalReimburseCount?: number;
  smartSurchargesCount?: number;
  dormantCustomersCount?: number;
  activeEngagementsCount?: number;
  exceptionsCount?: number;
  deadlinesCount?: number;
  currentUserRole?: UserRole;
  onRoleChange?: (role: UserRole) => void;
  language?: NavigationLanguage;
  onLanguageChange?: (lang: NavigationLanguage) => void;
  activeRouteId?: string;
  onOpenIntegrityDashboard?: () => void;
  onAccessDenied?: (moduleName: string, requiredRoleDesc: string) => void;
  onOpenAuthModal?: () => void;
}

export type SidebarGroupKey = 
  | 'commercial'   // 1. Báo Giá & Bán Hàng (Commercial & Sales)
  | 'pricing'      // 2. Biểu Cước & Định Giá (Pricing & AI)
  | 'operations'   // 3. Điều Hành & Lô Hàng (Operations)
  | 'finance'      // 4. Tài Chính, Công Nợ & Chi Ngoài (Finance & AR)
  | 'crm_hr'       // 5. Khách Hàng & Nhân Sự (CRM & HR)
  | 'system';      // 6. Báo Cáo & Hệ Thống (BI & System)

type SidebarLensKey = 'ALL' | 'SALES' | 'PRICING' | 'OPS' | 'FINANCE' | 'MANAGER';

const SIDEBAR_LENS_STORAGE_KEY = 'logistics_sidebar_lens_v1';

const loadSavedSidebarLens = (): SidebarLensKey => {
  try {
    const raw = window.localStorage.getItem(SIDEBAR_LENS_STORAGE_KEY);
    if (
      raw === 'ALL' ||
      raw === 'SALES' ||
      raw === 'PRICING' ||
      raw === 'OPS' ||
      raw === 'FINANCE' ||
      raw === 'MANAGER'
    ) {
      return raw;
    }
  } catch {
    // Ignore storage access errors
  }
  return 'ALL';
};

export interface NavItem {
  id: string;
  label: string;
  icon: React.FC<{ className?: string; strokeWidth?: number }>;
  group: SidebarGroupKey;
  subGroup?: string;
  action: () => void;
  badge?: string | number | null;
  badgeTone?: 'default' | 'amber' | 'emerald' | 'rose' | 'sky';
  isCta?: boolean;
  shortcut?: string;
  restricted?: boolean;
  requiredRoleDesc?: string;
  isCore?: boolean;
}

export const Sidebar: React.FC<SidebarProps> = ({
  company,
  savedQuotes,
  customersCount = 0,
  surchargesCount = 0,
  rateMastersCount = 0,
  chargeMastersCount = 0,
  contractsCount = 0,
  exchangeRate,
  lastAutoSaveTime,
  isAutoSaving,
  isOpenMobile,
  onCloseMobile,
  onNewQuote,
  onOpenSavedQuotes,
  onOpenCompanyProfile,
  onOpenCustomers,
  onOpenSurchargeCatalog,
  onOpenMasterRateHub,
  onOpenRateSearch,
  onOpenSmartAssistant,
  onOpenDataBackup,
  onOpenPreview,
  onOpenDocumentHistory,
  onOpenTemplateBuilder,
  onOpenDocumentCenter,
  onOpenSmartQuotationWorkspace,
  onOpenEmailTemplates,
  onOpenFollowUps,
  onOpenOpportunityRadar,
  onOpenDecisionWorkspace,
  onOpenDashboard,
  onOpenContracts,
  onOpenProfitIntelligence,
  onOpenPricingPolicies,
  onOpenMasterDataReference,
  onOpenShipmentWorkspace,
  onOpenControlTower,
  onOpenActionCenter,
  onOpenEngagementRadar,
  onOpenDealCloser,
  onOpenRfqInbox,
  onOpenCompetitorRadar,
  onOpenCustomerReengagement,
  onOpenValiditySurcharge,
  onOpenDemDetPort,
  onOpenGoldenHourRadar,
  onOpenConcessionGuard,
  onOpenEnterpriseTender,
  onOpenCustomerDna,
  onOpenCarrierInvoiceAudit,
  onOpenQuotationPayments,
  onOpenDocumentParser,
  onOpenHsCodeTariff,
  onOpenFreightRateBenchmarking,
  onOpenDebitNoteManagement,
  onOpenMultiOptionQuote,
  onOpenExchangeRateHub,
  onOpenRoutePresets,
  onOpenCustomer360,
  onOpenSmartSurcharge,
  onOpenExpenseFundingHub,
  onOpenPayrollStudio,
  onOpenAttendanceOvertime,
  onOpenFeeLibrary,
  pendingPersonalReimburseCount = 0,
  smartSurchargesCount = 0,
  dormantCustomersCount = 3,
  activeEngagementsCount = 0,
  shipmentsCount = 0,
  exceptionsCount = 0,
  deadlinesCount = 0,
  currentUserRole = 'ADMIN',
  onRoleChange,
  language = 'vi',
  onLanguageChange,
  activeRouteId = 'quotation_workbench',
  onOpenIntegrityDashboard,
  onAccessDenied,
  onOpenAuthModal,
}) => {
  const [isCollapsed, setIsCollapsed] = useState<boolean>(() => loadSavedSidebarCollapsed());
  const [isMinimalMode, setIsMinimalMode] = useState<boolean>(() => loadSavedSidebarMinimalMode());
  const [searchQuery, setSearchQuery] = useState('');
  const [activeRole, setActiveRole] = useState<UserRole>(currentUserRole);
  const [activeLang, setActiveLang] = useState<NavigationLanguage>(language);
  const [showRoleSelector, setShowRoleSelector] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const toggleMinimalMode = () => {
    const next = !isMinimalMode;
    setIsMinimalMode(next);
    persistSidebarMinimalMode(next);
  };

  useEffect(() => {
    setActiveRole(currentUserRole);
  }, [currentUserRole]);

  useEffect(() => {
    setActiveLang(language);
  }, [language]);

  const t = NAVIGATION_I18N[activeLang];

  // Pinned favorites
  const [pinnedIds, setPinnedIds] = useState<string[]>(() => loadSavedPinnedFavorites());

  const [sidebarLens, setSidebarLens] = useState<SidebarLensKey>(() => loadSavedSidebarLens());
  const [expandedSubGroups, setExpandedSubGroups] = useState<Record<string, boolean>>({});

  const handleLensChange = (nextLens: SidebarLensKey) => {
    setSidebarLens(nextLens);
    try {
      window.localStorage.setItem(SIDEBAR_LENS_STORAGE_KEY, nextLens);
    } catch {
      // Ignore storage access errors
    }
    // Auto-open the most relevant groups when switching department lens
    const lensOpenMap: Record<SidebarLensKey, Record<string, boolean>> = {
      ALL: { commercial: true, pricing: false, operations: false, finance: false, crm_hr: false, system: false },
      SALES: { commercial: true, pricing: false, operations: false, finance: false, crm_hr: true, system: false },
      PRICING: { commercial: false, pricing: true, operations: false, finance: false, crm_hr: false, system: false },
      OPS: { commercial: false, pricing: false, operations: true, finance: true, crm_hr: false, system: false },
      FINANCE: { commercial: false, pricing: false, operations: false, finance: true, crm_hr: true, system: false },
      MANAGER: { commercial: true, pricing: false, operations: true, finance: true, crm_hr: false, system: true },
    };
    const nextExpanded = lensOpenMap[nextLens];
    setExpandedGroups(nextExpanded);
    persistExpandedGroups(nextExpanded);
  };

  const toggleSubGroup = (subKey: string) => {
    setExpandedSubGroups((prev) => ({
      ...prev,
      [subKey]: !prev[subKey],
    }));
  };

  // Default expanded groups: ultra-clean start for 6 workflows
  const [expandedGroups, setExpandedGroups] = useState<{ [key: string]: boolean }>(() => {
    const saved = loadSavedExpandedGroups();
    if (Object.keys(saved).length > 0) {
      return {
        commercial: saved.commercial ?? true,
        pricing: saved.pricing ?? false,
        operations: saved.operations ?? false,
        finance: saved.finance ?? false,
        crm_hr: saved.crm_hr ?? saved.crm ?? false,
        system: saved.system ?? false,
      };
    }
    return {
      commercial: true,
      pricing: false,
      operations: false,
      finance: false,
      crm_hr: false,
      system: false,
    };
  });

  // Keep latest pinnedIds in a ref to compare cleanly inside async listeners without updater side effects
  const pinnedIdsRef = useRef<string[]>(pinnedIds);
  useEffect(() => {
    pinnedIdsRef.current = pinnedIds;
  }, [pinnedIds]);

  // Listen for favorite and UI preference updates across Cloud Vault & Firestore
  useEffect(() => {
    const areArraysEqual = (a: string[], b: string[]) =>
      a.length === b.length && a.every((val, idx) => val === b[idx]);

    const handleFavoritesChanged = (e: any) => {
      if (Array.isArray(e.detail)) {
        const nextPinned = e.detail as string[];
        setPinnedIds(current => (areArraysEqual(current, nextPinned) ? current : nextPinned));
      }
    };

    const handleVaultHydratedOrUpdated = (e: any) => {
      if (!e.detail || e.detail.key === 'ui_preferences' || Array.isArray(e.detail.updatedKeys)) {
        const savedPinned = loadSavedPinnedFavorites();
        setPinnedIds(current => (areArraysEqual(current, savedPinned) ? current : savedPinned));

        const savedExpanded = loadSavedExpandedGroups();
        if (Object.keys(savedExpanded).length > 0) {
          setExpandedGroups(current => {
            const changed = Object.keys(savedExpanded).some(k => current[k] !== savedExpanded[k]);
            return changed ? { ...current, ...savedExpanded } : current;
          });
        }

        const savedMinimal = loadSavedSidebarMinimalMode();
        setIsMinimalMode(current => (current === savedMinimal ? current : savedMinimal));
      }
    };

    window.addEventListener('logistics_pinned_favorites_changed', handleFavoritesChanged);
    window.addEventListener('cloud-vault-module-updated', handleVaultHydratedOrUpdated);
    window.addEventListener('cloud-vault-hydrated', handleVaultHydratedOrUpdated);

    const unsubCloud = subscribeToUserPreferences((prefs) => {
      if (!prefs) return;
      if (Array.isArray(prefs.pinnedNavIds)) {
        const nextPinned = prefs.pinnedNavIds;
        if (!areArraysEqual(pinnedIdsRef.current, nextPinned)) {
          pinnedIdsRef.current = nextPinned;
          setPinnedIds(nextPinned);
          updateUiPreferences({ pinnedNavIds: nextPinned });
        }
      }
      if (prefs.sidebarMinimalMode !== undefined) {
        const nextMinimal = prefs.sidebarMinimalMode;
        setIsMinimalMode(current => (current === nextMinimal ? current : nextMinimal));
      }
      if (prefs.expandedGroups) {
        const nextExpanded = prefs.expandedGroups;
        setExpandedGroups(prev => {
          const changed = Object.keys(nextExpanded).some(k => prev[k] !== nextExpanded[k]);
          return changed ? { ...prev, ...nextExpanded } : prev;
        });
      }
    });

    return () => {
      window.removeEventListener('logistics_pinned_favorites_changed', handleFavoritesChanged);
      window.removeEventListener('cloud-vault-module-updated', handleVaultHydratedOrUpdated);
      window.removeEventListener('cloud-vault-hydrated', handleVaultHydratedOrUpdated);
      unsubCloud();
    };
  }, []);

  const toggleGroup = (groupKey: string) => {
    const next = {
      ...expandedGroups,
      [groupKey]: !expandedGroups[groupKey],
    };
    setExpandedGroups(next);
    persistExpandedGroups(next);
  };

  // 3. Scrolling Physics & Auto-Scroll-Into-View Engine
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const [canScrollUp, setCanScrollUp] = useState(false);
  const [canScrollDown, setCanScrollDown] = useState(false);

  const checkScrollEdges = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const hasOverflow = el.scrollHeight > el.clientHeight;
    setCanScrollUp(hasOverflow && el.scrollTop > 12);
    setCanScrollDown(hasOverflow && el.scrollTop + el.clientHeight < el.scrollHeight - 12);
  };

  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    checkScrollEdges();
    el.addEventListener('scroll', checkScrollEdges, { passive: true });
    window.addEventListener('resize', checkScrollEdges);
    return () => {
      el.removeEventListener('scroll', checkScrollEdges);
      window.removeEventListener('resize', checkScrollEdges);
    };
  }, [expandedGroups, isMinimalMode, searchQuery]);

  // Auto-expand workflow group and smoothly scroll active route into view with physics
  useEffect(() => {
    if (activeRouteId) {
      const activeItem = allNavItems.find(i => i.id === activeRouteId);
      if (activeItem && activeItem.group) {
        const targetGroup = activeItem.group;
        if (!expandedGroups[targetGroup]) {
          const next = { ...expandedGroups, [targetGroup]: true };
          setExpandedGroups(next);
          persistExpandedGroups(next);
        }
        if (activeItem.subGroup) {
          const subKey = `${targetGroup}::${activeItem.subGroup}`;
          setExpandedSubGroups((prev) => (prev[subKey] ? prev : { ...prev, [subKey]: true }));
        }
      }

      // Smooth auto-scroll target after group expansion render
      const timer = setTimeout(() => {
        const container = scrollContainerRef.current;
        if (!container) return;
        const activeEl = container.querySelector(`[data-nav-id="${activeRouteId}"]`);
        if (activeEl) {
          activeEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
        checkScrollEdges();
      }, 140);
      return () => clearTimeout(timer);
    }
  }, [activeRouteId]);

  const handleAction = (callback: () => void) => {
    callback();
    if (isOpenMobile) {
      onCloseMobile();
    }
  };

  const togglePin = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    const next = pinnedIds.includes(id)
      ? pinnedIds.filter(item => item !== id)
      : [...pinnedIds, id];
    setPinnedIds(next);
    persistPinnedFavorites(next);
  };

  const toggleSidebarCollapse = (val?: boolean) => {
    const next = typeof val === 'boolean' ? val : !isCollapsed;
    setIsCollapsed(next);
    persistSidebarCollapsed(next);
  };

  // Keyboard shortcut Ctrl+K to search
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (isCollapsed) setIsCollapsed(false);
        searchInputRef.current?.focus();
      }
      if (e.key === 'Escape') {
        if (isOpenMobile) onCloseMobile();
        if (searchQuery) setSearchQuery('');
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpenMobile, onCloseMobile, isCollapsed, searchQuery]);

  // Real-time status counters
  const pendingApprovalCount = useMemo(() => {
    return savedQuotes.filter(q => q.status === 'PENDING_APPROVAL').length;
  }, [savedQuotes]);

  const draftsCount = useMemo(() => {
    return savedQuotes.filter(q => q.status === 'DRAFT').length;
  }, [savedQuotes]);

  const sentCount = useMemo(() => {
    return savedQuotes.filter(q => q.status === 'SENT' || q.status === 'ISSUED').length;
  }, [savedQuotes]);

  const permissions = ROLE_PERMISSIONS[activeRole] || [];
  const canViewProfitability = permissions.includes('profitability.view');
  const isAdminOrManager = activeRole === 'ADMIN' || activeRole === 'SALES_MANAGER';

  // Navigation Items - 6 Logical Workflow-Centric Groups (2-Tier Collapsible Sub-Folders)
  const subLabels = {
    commDeal: activeLang === 'vi' ? 'Chốt deal & trạng thái' : 'Deals & Status',
    commDocs: activeLang === 'vi' ? 'Mẫu in & lưu trữ' : 'Templates & Archive',
    priceAi: activeLang === 'vi' ? 'Định giá & đối soát AI' : 'AI Pricing & Audit',
    priceStrategy: activeLang === 'vi' ? 'Chiến lược giá & sàn lãi' : 'Margin & Strategy',
    opsDocs: activeLang === 'vi' ? 'Chứng từ & vận tải' : 'Docs & Freight Files',
    finDisb: activeLang === 'vi' ? 'Chi ngoài & đối soát' : 'Disbursement & Audit',
    crmRadar: activeLang === 'vi' ? 'Chăm sóc & cơ hội' : 'Follow-up & Radar',
    hrPayroll: activeLang === 'vi' ? 'Nhân sự & tiền lương' : 'HR & Payroll',
    sysBi: activeLang === 'vi' ? 'Báo cáo & KPIs (BI)' : 'Analytics & KPIs',
    sysMaster: activeLang === 'vi' ? 'Danh mục dữ liệu nền' : 'Master Data Catalog',
    sysAdmin: activeLang === 'vi' ? 'Cài đặt & bảo mật' : 'Settings & Security',
  };

  const allNavItems: NavItem[] = [
    // =========================================================================
    // 01. BÁO GIÁ & BÁN HÀNG (COMMERCIAL & SALES)
    // =========================================================================
    {
      id: 'smart_quotation_workspace',
      label: activeLang === 'vi' ? 'Bàn Làm Việc Báo Giá' : 'Quotation Workbench',
      icon: Sparkles,
      group: 'commercial',
      action: () => onOpenSmartQuotationWorkspace && onOpenSmartQuotationWorkspace(),
      isCore: true,
    },
    {
      id: 'quotations_all',
      label: activeLang === 'vi' ? 'Tất Cả Báo Giá' : 'All Quotations',
      icon: FileText,
      group: 'commercial',
      action: () => onOpenSavedQuotes('ALL'),
      badge: savedQuotes.length > 0 ? savedQuotes.length : null,
      badgeTone: 'default',
      isCore: true,
    },
    {
      id: 'rfq_inbox',
      label: activeLang === 'vi' ? 'Hộp Thư RFQ AI (5s)' : 'Smart RFQ Inbox (5s)',
      icon: Inbox,
      group: 'commercial',
      action: () => onOpenRfqInbox && onOpenRfqInbox(),
      badge: 'AI',
      badgeTone: 'emerald',
      isCore: true,
    },
    {
      id: 'route_presets_hub',
      label: activeLang === 'vi' ? 'Gói Mẫu Tuyến Trọn Gói' : 'Route & Service Presets',
      icon: Route,
      group: 'commercial',
      action: () => onOpenRoutePresets && onOpenRoutePresets(),
      badge: '1-Click',
      badgeTone: 'emerald',
      isCore: true,
    },
    // Sub-group: Chốt deal & trạng thái
    {
      id: 'deal_closing_accelerator',
      label: activeLang === 'vi' ? 'Trợ Lý Chốt Deal' : 'Deal Closer Suite',
      icon: Trophy,
      group: 'commercial',
      subGroup: subLabels.commDeal,
      action: () => onOpenDealCloser && onOpenDealCloser(),
      badgeTone: 'amber',
      isCore: true,
    },
    {
      id: 'golden_hour_radar',
      label: activeLang === 'vi' ? 'Bắt Nhịp Giờ Vàng' : 'Golden Hour Closer',
      icon: Timer,
      group: 'commercial',
      subGroup: subLabels.commDeal,
      action: () => onOpenGoldenHourRadar && onOpenGoldenHourRadar(),
      isCore: false,
    },
    {
      id: 'customer_reengagement',
      label: activeLang === 'vi' ? 'Đánh Thức Khách Cũ' : 'Shipper Re-engagement',
      icon: UserCheck,
      group: 'commercial',
      subGroup: subLabels.commDeal,
      action: () => onOpenCustomerReengagement && onOpenCustomerReengagement(),
      badge: dormantCustomersCount > 0 ? dormantCustomersCount : undefined,
      badgeTone: 'amber',
      isCore: false,
    },
    {
      id: 'multi_option_quotation',
      label: activeLang === 'vi' ? 'Báo Giá Đa Phương Án' : 'Multi-Option Matrix',
      icon: Columns3,
      group: 'commercial',
      subGroup: subLabels.commDeal,
      action: () => onOpenMultiOptionQuote && onOpenMultiOptionQuote(),
      isCore: false,
    },
    {
      id: 'quotations_draft',
      label: activeLang === 'vi' ? 'Bản Nháp' : 'Draft Quotes',
      icon: Clock,
      group: 'commercial',
      subGroup: subLabels.commDeal,
      action: () => onOpenSavedQuotes('DRAFT'),
      badge: draftsCount > 0 ? draftsCount : null,
      badgeTone: 'default',
      isCore: false,
    },
    {
      id: 'quotations_pending',
      label: activeLang === 'vi' ? 'Chờ Phê Duyệt' : 'Pending Approval',
      icon: CheckCircle2,
      group: 'commercial',
      subGroup: subLabels.commDeal,
      action: () => onOpenSavedQuotes('PENDING_APPROVAL'),
      badge: pendingApprovalCount > 0 ? pendingApprovalCount : null,
      badgeTone: pendingApprovalCount > 0 ? 'amber' : 'default',
      isCore: pendingApprovalCount > 0,
    },
    {
      id: 'quotations_sent',
      label: activeLang === 'vi' ? 'Đã Gửi Khách Hàng' : 'Sent Quotations',
      icon: Send,
      group: 'commercial',
      subGroup: subLabels.commDeal,
      action: () => onOpenSavedQuotes('SENT'),
      badge: sentCount > 0 ? sentCount : null,
      badgeTone: 'emerald',
      isCore: false,
    },
    // Sub-group: Mẫu in & lưu trữ
    {
      id: 'quotation_preview',
      label: activeLang === 'vi' ? 'Xem Trước Bản In (A4)' : 'Print Preview (A4)',
      icon: Printer,
      group: 'commercial',
      subGroup: subLabels.commDocs,
      action: () => onOpenPreview && onOpenPreview(),
      isCore: true,
    },
    {
      id: 'quotation_templates',
      label: activeLang === 'vi' ? 'Mẫu Thiết Kế Báo Giá' : 'Quotation Templates',
      icon: Layout,
      group: 'commercial',
      subGroup: subLabels.commDocs,
      action: () => onOpenTemplateBuilder && onOpenTemplateBuilder(),
      isCore: false,
    },
    {
      id: 'quotation_email_templates',
      label: activeLang === 'vi' ? 'Mẫu Email Gửi Khách' : 'Email Templates',
      icon: Mail,
      group: 'commercial',
      subGroup: subLabels.commDocs,
      action: () => onOpenEmailTemplates && onOpenEmailTemplates(),
      isCore: false,
    },
    {
      id: 'quotation_snapshots',
      label: activeLang === 'vi' ? 'Lịch Sử Snapshots' : 'Document Snapshots',
      icon: History,
      group: 'commercial',
      subGroup: subLabels.commDocs,
      action: () => onOpenDocumentHistory && onOpenDocumentHistory(),
      isCore: false,
    },

    // =========================================================================
    // 02. BIỂU CƯỚC & ĐỊNH GIÁ (PRICING & AI)
    // =========================================================================
    {
      id: 'pricing_rates',
      label: activeLang === 'vi' ? 'Biểu Cước Master Rates' : 'Master Rates Hub',
      icon: Database,
      group: 'pricing',
      action: () => onOpenMasterRateHub && onOpenMasterRateHub('RATES'),
      badge: rateMastersCount > 0 ? rateMastersCount : null,
      isCore: true,
    },
    {
      id: 'exchange_rate_hub',
      label: activeLang === 'vi' ? 'Tỷ Giá USD Realtime' : 'Live USD Exchange Rate',
      icon: CircleDollarSign,
      group: 'pricing',
      action: () => onOpenExchangeRateHub && onOpenExchangeRateHub(),
      badge: 'VCB',
      badgeTone: 'emerald',
      isCore: true,
    },
    {
      id: 'pricing_search',
      label: activeLang === 'vi' ? 'Tra Cứu Cước Nhanh' : 'Rate Search',
      icon: Search,
      group: 'pricing',
      action: () => onOpenRateSearch && onOpenRateSearch(),
      isCore: true,
    },
    {
      id: 'master_fee_library',
      label: activeLang === 'vi' ? 'Thư Viện Phí Chuẩn (215)' : 'Master Fee Library',
      icon: BookOpen,
      group: 'pricing',
      action: () => onOpenFeeLibrary && onOpenFeeLibrary(),
      isCore: true,
    },
    {
      id: 'pricing_contracts',
      label: activeLang === 'vi' ? 'Hợp Đồng Cước Hãng Tàu' : 'Contracts Hub',
      icon: FileSignature,
      group: 'pricing',
      action: () => onOpenContracts && onOpenContracts(),
      badge: contractsCount > 0 ? contractsCount : null,
      isCore: false,
    },
    // Sub-group: Định giá & đối soát AI
    {
      id: 'pricing_smart',
      label: activeLang === 'vi' ? 'Trợ Lý Ghép Giá AI' : 'Smart Rate Assistant',
      icon: WandSparkles,
      group: 'pricing',
      subGroup: subLabels.priceAi,
      action: () => onOpenSmartAssistant && onOpenSmartAssistant(),
      isCore: false,
    },
    {
      id: 'competitor_radar',
      label: activeLang === 'vi' ? 'Benchmark Đối Thủ (AI)' : 'Competitor Radar',
      icon: Swords,
      group: 'pricing',
      subGroup: subLabels.priceAi,
      action: () => onOpenCompetitorRadar && onOpenCompetitorRadar(),
      isCore: true,
    },
    {
      id: 'freight_rate_benchmarking',
      label: activeLang === 'vi' ? 'Đối Soát Cước & Lãi P.72' : 'Freight Benchmark P.72',
      icon: BarChart3,
      group: 'pricing',
      subGroup: subLabels.priceAi,
      action: () => onOpenFreightRateBenchmarking && onOpenFreightRateBenchmarking(),
      badge: 'P.72',
      badgeTone: 'sky',
      isCore: true,
    },
    {
      id: 'smart_surcharges',
      label: activeLang === 'vi' ? 'Phụ Phí Tuyến & Mùa (AI)' : 'Smart Surcharges (AI)',
      icon: Tags,
      group: 'pricing',
      subGroup: subLabels.priceAi,
      action: () => onOpenSmartSurcharge && onOpenSmartSurcharge(),
      badge: smartSurchargesCount > 0 ? `${smartSurchargesCount}` : 'Auto',
      badgeTone: 'sky',
      isCore: true,
    },
    {
      id: 'validity_surcharge_radar',
      label: activeLang === 'vi' ? 'Hiệu Lực & GRI/PSS' : 'Validity & GRI Radar',
      icon: Flame,
      group: 'pricing',
      subGroup: subLabels.priceAi,
      action: () => onOpenValiditySurcharge && onOpenValiditySurcharge(),
      isCore: false,
    },
    {
      id: 'customs_tariff_ai',
      label: activeLang === 'vi' ? 'Tra Mã HS & Thuế AI' : 'AI HS Code & Tariff',
      icon: Calculator,
      group: 'pricing',
      subGroup: subLabels.priceAi,
      action: () => onOpenHsCodeTariff && onOpenHsCodeTariff(),
      isCore: false,
    },
    // Sub-group: Chiến lược giá & sàn lãi
    {
      id: 'pricing_profit',
      label: activeLang === 'vi' ? 'Lợi Nhuận What-If' : 'Profit Intelligence',
      icon: TrendingUp,
      group: 'pricing',
      subGroup: subLabels.priceStrategy,
      action: () => onOpenProfitIntelligence && onOpenProfitIntelligence(),
      restricted: !canViewProfitability,
      requiredRoleDesc: 'RBAC',
      isCore: false,
    },
    {
      id: 'pricing_policies',
      label: activeLang === 'vi' ? 'Chính Sách & Sàn Lãi' : 'Pricing Policies',
      icon: Sliders,
      group: 'pricing',
      subGroup: subLabels.priceStrategy,
      action: () => onOpenPricingPolicies && onOpenPricingPolicies(),
      restricted: !isAdminOrManager,
      requiredRoleDesc: 'Manager',
      isCore: false,
    },
    {
      id: 'concession_guard',
      label: activeLang === 'vi' ? 'Đổi Trác Điều Khoản' : 'Concession Guard',
      icon: Scale,
      group: 'pricing',
      subGroup: subLabels.priceStrategy,
      action: () => onOpenConcessionGuard && onOpenConcessionGuard(),
      isCore: false,
    },
    {
      id: 'enterprise_tender_engine',
      label: activeLang === 'vi' ? 'Đấu Thầu Nhà Máy' : 'Factory Tender Matrix',
      icon: Building2,
      group: 'pricing',
      subGroup: subLabels.priceStrategy,
      action: () => onOpenEnterpriseTender && onOpenEnterpriseTender(),
      isCore: false,
    },
    {
      id: 'decision_workspace',
      label: activeLang === 'vi' ? 'Phòng Quyết Định' : 'Decision Workspace',
      icon: SlidersHorizontal,
      group: 'pricing',
      subGroup: subLabels.priceStrategy,
      action: () => onOpenDecisionWorkspace && onOpenDecisionWorkspace(),
      isCore: false,
    },

    // =========================================================================
    // 03. ĐIỀU HÀNH & LÔ HÀNG (OPERATIONS)
    // =========================================================================
    {
      id: 'ops_control_tower',
      label: activeLang === 'vi' ? 'Tháp Điều Hành Logistics' : 'Control Tower',
      icon: Radar,
      group: 'operations',
      action: () => onOpenControlTower && onOpenControlTower(),
      badge: exceptionsCount > 0 ? exceptionsCount : undefined,
      badgeTone: exceptionsCount > 0 ? 'rose' : 'default',
      isCore: true,
    },
    {
      id: 'ops_shipments',
      label: activeLang === 'vi' ? 'Điều Hành & Lô Hàng' : 'Shipment Operations',
      icon: Package,
      group: 'operations',
      action: () => onOpenShipmentWorkspace && onOpenShipmentWorkspace(),
      badge: shipmentsCount > 0 ? shipmentsCount : undefined,
      badgeTone: 'sky',
      isCore: true,
    },
    {
      id: 'dem_det_port_radar',
      label: activeLang === 'vi' ? 'DEM/DET & Cảng Biển' : 'DEM/DET & Port Radar',
      icon: Anchor,
      group: 'operations',
      action: () => onOpenDemDetPort && onOpenDemDetPort(),
      badgeTone: 'amber',
      isCore: true,
    },
    {
      id: 'ops_action_center',
      label: activeLang === 'vi' ? 'Hạn Chót & Việc Khẩn' : 'Deadline & Action Center',
      icon: Clock,
      group: 'operations',
      action: () => onOpenActionCenter && onOpenActionCenter(),
      badge: deadlinesCount > 0 ? deadlinesCount : undefined,
      badgeTone: deadlinesCount > 0 ? 'amber' : 'default',
      isCore: false,
    },
    // Sub-group: Chứng từ & vận tải
    {
      id: 'ai_document_parser',
      label: activeLang === 'vi' ? 'Trích Xuất Chứng Từ AI' : 'AI Document Parser',
      icon: ScanText,
      group: 'operations',
      subGroup: subLabels.opsDocs,
      action: () => onOpenDocumentParser && onOpenDocumentParser(),
      isCore: false,
    },
    {
      id: 'quotation_document_center',
      label: activeLang === 'vi' ? 'Trung Tâm Tài Liệu' : 'Document & Comm Hub',
      icon: Layers,
      group: 'operations',
      subGroup: subLabels.opsDocs,
      action: () => onOpenDocumentCenter && onOpenDocumentCenter(),
      isCore: false,
    },

    // =========================================================================
    // 04. TÀI CHÍNH, CÔNG NỢ & CHI NGOÀI (FINANCE & AR)
    // =========================================================================
    {
      id: 'debit_note_management',
      label: activeLang === 'vi' ? 'Quản Lý Debit Note' : 'Debit Note Management',
      icon: Receipt,
      group: 'finance',
      action: () => onOpenDebitNoteManagement && onOpenDebitNoteManagement(),
      isCore: true,
    },
    {
      id: 'quotation_payments',
      label: activeLang === 'vi' ? 'Thu Nợ & Công Nợ (AR)' : 'Payments & Receivables',
      icon: CreditCard,
      group: 'finance',
      action: () => onOpenQuotationPayments && onOpenQuotationPayments(),
      isCore: true,
    },
    {
      id: 'expense_funding_hub',
      label: activeLang === 'vi' ? 'Quỹ Chi & Hoàn Ứng' : 'Company & Personal Funds',
      icon: Landmark,
      group: 'finance',
      subGroup: subLabels.finDisb,
      action: () => onOpenExpenseFundingHub && onOpenExpenseFundingHub(),
      badge: pendingPersonalReimburseCount > 0 ? pendingPersonalReimburseCount : undefined,
      badgeTone: pendingPersonalReimburseCount > 0 ? 'rose' : 'default',
      isCore: true,
    },
    {
      id: 'carrier_invoice_audit',
      label: activeLang === 'vi' ? 'Đối Soát HĐ Hãng Tàu' : 'Carrier Invoice Audit',
      icon: ShieldAlert,
      group: 'finance',
      subGroup: subLabels.finDisb,
      action: () => onOpenCarrierInvoiceAudit && onOpenCarrierInvoiceAudit(),
      isCore: false,
    },

    // =========================================================================
    // 05. KHÁCH HÀNG & NHÂN SỰ (CRM & HR)
    // =========================================================================
    {
      id: 'master_customers',
      label: activeLang === 'vi' ? 'Danh Bạ Khách Hàng' : 'Customer Directory',
      icon: Users,
      group: 'crm_hr',
      action: onOpenCustomers,
      badge: customersCount > 0 ? customersCount : null,
      isCore: true,
    },
    {
      id: 'customer_360_hub',
      label: activeLang === 'vi' ? 'Khách Hàng 360°' : 'Customer 360° Hub',
      icon: Target,
      group: 'crm_hr',
      action: () => onOpenCustomer360 && onOpenCustomer360(),
      badge: '360°',
      badgeTone: 'sky',
      isCore: true,
    },
    {
      id: 'customer_dna_power_map',
      label: activeLang === 'vi' ? 'Giải Mã Khách (DNA)' : 'Customer DNA & Power Map',
      icon: Dna,
      group: 'crm_hr',
      action: () => onOpenCustomerDna && onOpenCustomerDna(),
      isCore: true,
    },
    // Sub-group: Chăm sóc & cơ hội
    {
      id: 'quotation_followup',
      label: activeLang === 'vi' ? 'Lịch Chăm Sóc Khách' : 'Follow-up Schedule',
      icon: Calendar,
      group: 'crm_hr',
      subGroup: subLabels.crmRadar,
      action: () => onOpenFollowUps && onOpenFollowUps(),
      isCore: false,
    },
    {
      id: 'engagement_radar',
      label: activeLang === 'vi' ? 'Radar Khách Trực Tuyến' : 'Live Engagement Radar',
      icon: Radio,
      group: 'crm_hr',
      subGroup: subLabels.crmRadar,
      action: () => onOpenEngagementRadar && onOpenEngagementRadar(),
      badge: activeEngagementsCount > 0 ? activeEngagementsCount : undefined,
      badgeTone: activeEngagementsCount > 0 ? 'emerald' : 'default',
      isCore: false,
    },
    {
      id: 'opportunity_radar',
      label: activeLang === 'vi' ? 'Radar Cơ Hội' : 'Opportunity Radar',
      icon: Activity,
      group: 'crm_hr',
      subGroup: subLabels.crmRadar,
      action: () => onOpenOpportunityRadar && onOpenOpportunityRadar(),
      isCore: false,
    },
    // Sub-group: Nhân sự & tiền lương
    {
      id: 'attendance_overtime',
      label: activeLang === 'vi' ? 'Chấm Công & Tăng Ca' : 'Attendance & OT',
      icon: CalendarCheck2,
      group: 'crm_hr',
      subGroup: subLabels.hrPayroll,
      action: () => onOpenAttendanceOvertime && onOpenAttendanceOvertime(),
      restricted: !canViewProfitability,
      requiredRoleDesc: 'RBAC',
      badgeTone: 'emerald',
      isCore: true,
    },
    {
      id: 'payroll_studio',
      label: activeLang === 'vi' ? 'Bảng Lương & E-Payslip' : 'Payroll & E-Payslips',
      icon: Banknote,
      group: 'crm_hr',
      subGroup: subLabels.hrPayroll,
      action: () => onOpenPayrollStudio && onOpenPayrollStudio(),
      restricted: !canViewProfitability,
      requiredRoleDesc: 'RBAC',
      isCore: true,
    },

    // =========================================================================
    // 06. BÁO CÁO & HỆ THỐNG (BI & SYSTEM)
    // =========================================================================
    {
      id: 'executive_cockpit',
      label: activeLang === 'vi' ? 'Executive Cockpit (BI)' : 'Executive Cockpit BI',
      icon: Compass,
      group: 'system',
      action: () => onOpenDashboard && onOpenDashboard('COCKPIT'),
      badge: 'Ctrl+D',
      badgeTone: 'sky',
      shortcut: 'Ctrl+D',
      isCore: true,
    },
    {
      id: 'sys_integrity',
      label: activeLang === 'vi' ? 'Kiểm Định Dữ Liệu' : 'Data Integrity Health',
      icon: ShieldCheck,
      group: 'system',
      action: () => onOpenIntegrityDashboard && onOpenIntegrityDashboard(),
      badge: '1-Click',
      badgeTone: 'emerald',
      isCore: true,
    },
    // Sub-group: Báo cáo & KPIs (BI)
    {
      id: 'analytics_overview',
      label: activeLang === 'vi' ? 'Tổng Quan & KPIs' : 'Analytics & KPIs',
      icon: LayoutDashboard,
      group: 'system',
      subGroup: subLabels.sysBi,
      action: () => onOpenDashboard && onOpenDashboard('OVERVIEW'),
      isCore: false,
    },
    {
      id: 'analytics_funnel',
      label: activeLang === 'vi' ? 'Phễu Chuyển Đổi' : 'Conversion Funnel',
      icon: TrendingUp,
      group: 'system',
      subGroup: subLabels.sysBi,
      action: () => onOpenDashboard && onOpenDashboard('FUNNEL'),
      isCore: false,
    },
    {
      id: 'analytics_sales',
      label: activeLang === 'vi' ? 'Hiệu Suất Sales' : 'Sales Performance',
      icon: BarChart3,
      group: 'system',
      subGroup: subLabels.sysBi,
      action: () => onOpenDashboard && onOpenDashboard('SALES'),
      isCore: false,
    },
    {
      id: 'analytics_lanes',
      label: activeLang === 'vi' ? 'Phân Tích Tuyến' : 'Trade Lanes Analytics',
      icon: MapIcon,
      group: 'system',
      subGroup: subLabels.sysBi,
      action: () => onOpenDashboard && onOpenDashboard('LANES_SERVICES'),
      isCore: false,
    },
    // Sub-group: Danh mục dữ liệu nền
    {
      id: 'master_suppliers',
      label: activeLang === 'vi' ? 'Hãng Tàu & Nhà Xe' : 'Carriers & Suppliers',
      icon: Ship,
      group: 'system',
      subGroup: subLabels.sysMaster,
      action: () => onOpenMasterRateHub && onOpenMasterRateHub('SUPPLIERS'),
      isCore: false,
    },
    {
      id: 'master_charges',
      label: activeLang === 'vi' ? 'Mã Cước & Khoản Phí' : 'Charge Master',
      icon: Layers,
      group: 'system',
      subGroup: subLabels.sysMaster,
      action: () => onOpenMasterRateHub && onOpenMasterRateHub('CHARGES'),
      badge: chargeMastersCount > 0 ? chargeMastersCount : null,
      isCore: false,
    },
    {
      id: 'master_surcharges',
      label: activeLang === 'vi' ? 'Danh Mục Phụ Phí' : 'Surcharges Catalog',
      icon: Receipt,
      group: 'system',
      subGroup: subLabels.sysMaster,
      action: onOpenSurchargeCatalog,
      badge: surchargesCount > 0 ? surchargesCount : null,
      isCore: false,
    },
    {
      id: 'master_ports',
      label: activeLang === 'vi' ? 'Cảng Biển & Sân Bay' : 'Ports & Locations',
      icon: Anchor,
      group: 'system',
      subGroup: subLabels.sysMaster,
      action: () => onOpenMasterDataReference && onOpenMasterDataReference('PORT'),
      isCore: false,
    },
    {
      id: 'master_containers',
      label: activeLang === 'vi' ? 'Quy Cách Cont & Xe' : 'Containers & Trucks',
      icon: Box,
      group: 'system',
      subGroup: subLabels.sysMaster,
      action: () => onOpenMasterDataReference && onOpenMasterDataReference('CONTAINER_TYPE'),
      isCore: false,
    },
    {
      id: 'master_incoterms',
      label: activeLang === 'vi' ? 'Incoterms 2020' : 'Incoterms Rules',
      icon: FileCheck2,
      group: 'system',
      subGroup: subLabels.sysMaster,
      action: () => onOpenMasterDataReference && onOpenMasterDataReference('INCOTERM'),
      isCore: false,
    },
    {
      id: 'master_payment_terms',
      label: activeLang === 'vi' ? 'Điều Khoản Thanh Toán' : 'Payment Terms',
      icon: CreditCard,
      group: 'system',
      subGroup: subLabels.sysMaster,
      action: () => onOpenMasterDataReference && onOpenMasterDataReference('PAYMENT_TERM'),
      isCore: false,
    },
    // Sub-group: Cài đặt & bảo mật
    {
      id: 'sys_profile',
      label: activeLang === 'vi' ? 'Hồ Sơ Doanh Nghiệp' : 'Company Profile',
      icon: Building2,
      group: 'system',
      subGroup: subLabels.sysAdmin,
      action: () => onOpenCompanyProfile('profile'),
      isCore: true,
    },
    {
      id: 'sys_financial',
      label: activeLang === 'vi' ? 'Tài Chính & Thuế' : 'Financial & Tax Engine',
      icon: Receipt,
      group: 'system',
      subGroup: subLabels.sysAdmin,
      action: () => onOpenCompanyProfile('financial'),
      isCore: false,
    },
    {
      id: 'sys_sales_bank',
      label: activeLang === 'vi' ? 'Tài Khoản Ngân Hàng' : 'Bank Accounts',
      icon: UserCheck,
      group: 'system',
      subGroup: subLabels.sysAdmin,
      action: () => onOpenCompanyProfile('sales'),
      isCore: false,
    },
    {
      id: 'sys_audit',
      label: activeLang === 'vi' ? 'Nhật Ký Kiểm Toán' : 'Audit Logs',
      icon: History,
      group: 'system',
      subGroup: subLabels.sysAdmin,
      action: () => onOpenMasterRateHub && onOpenMasterRateHub('AUDIT'),
      isCore: false,
    },
    {
      id: 'sys_backup',
      label: activeLang === 'vi' ? 'Sao Lưu & Khôi Phục' : 'Data Backup & Restore',
      icon: Database,
      group: 'system',
      subGroup: subLabels.sysAdmin,
      action: onOpenDataBackup,
      isCore: false,
    },
  ];

  // Search filter
  const filteredNavItems = useMemo(() => {
    if (!searchQuery.trim()) return allNavItems;
    const q = searchQuery.toLowerCase().trim();
    return allNavItems.filter(item => 
      item.label.toLowerCase().includes(q) ||
      item.id.toLowerCase().includes(q) ||
      (item.subGroup && item.subGroup.toLowerCase().includes(q))
    );
  }, [allNavItems, searchQuery]);

  // 6 Clean Workflow-Centric Groups
  const workflowGroups: { 
    key: SidebarGroupKey; 
    index: number;
    title: string; 
    englishTitle: string;
    icon: React.FC<{ className?: string }>;
    quickCount?: string | number;
    allowedLenses: SidebarLensKey[];
  }[] = [
    { 
      key: 'commercial', 
      index: 1,
      title: activeLang === 'vi' ? 'Báo Giá & Bán Hàng' : 'Commercial & Sales', 
      englishTitle: 'Commercial & Sales',
      icon: Briefcase,
      quickCount: savedQuotes.length > 0 ? savedQuotes.length : undefined,
      allowedLenses: ['ALL', 'SALES', 'MANAGER'],
    },
    { 
      key: 'pricing', 
      index: 2,
      title: activeLang === 'vi' ? 'Biểu Cước & Định Giá' : 'Pricing & AI', 
      englishTitle: 'Pricing & AI',
      icon: TrendingUp,
      quickCount: rateMastersCount > 0 ? rateMastersCount : undefined,
      allowedLenses: ['ALL', 'SALES', 'PRICING', 'MANAGER'],
    },
    { 
      key: 'operations', 
      index: 3,
      title: activeLang === 'vi' ? 'Điều Hành & Lô Hàng' : 'Operations', 
      englishTitle: 'Operations',
      icon: Ship,
      quickCount: (exceptionsCount + deadlinesCount > 0) ? `${exceptionsCount + deadlinesCount}` : (shipmentsCount > 0 ? shipmentsCount : undefined),
      allowedLenses: ['ALL', 'OPS', 'MANAGER'],
    },
    { 
      key: 'finance', 
      index: 4,
      title: activeLang === 'vi' ? 'Tài Chính & Chi Ngoài' : 'Finance & AR', 
      englishTitle: 'Finance & AR',
      icon: Receipt,
      quickCount: pendingPersonalReimburseCount > 0 ? `${pendingPersonalReimburseCount} chờ` : undefined,
      allowedLenses: ['ALL', 'OPS', 'FINANCE', 'MANAGER'],
    },
    { 
      key: 'crm_hr', 
      index: 5,
      title: activeLang === 'vi' ? 'Khách Hàng & Nhân Sự' : 'CRM & HR', 
      englishTitle: 'CRM & HR',
      icon: Users,
      quickCount: customersCount > 0 ? `${customersCount} KH` : undefined,
      allowedLenses: ['ALL', 'SALES', 'FINANCE', 'MANAGER'],
    },
    { 
      key: 'system', 
      index: 6,
      title: activeLang === 'vi' ? 'Báo Cáo & Hệ Thống' : 'BI & System', 
      englishTitle: 'BI & System',
      icon: ShieldCheck,
      quickCount: undefined,
      allowedLenses: ['ALL', 'FINANCE', 'PRICING', 'MANAGER'],
    },
  ];

  const visibleWorkflowGroups = useMemo(() => {
    if (sidebarLens === 'ALL') return workflowGroups;
    return workflowGroups.filter((g) => g.allowedLenses.includes(sidebarLens));
  }, [workflowGroups, sidebarLens]);

  const areAllWorkflowsExpanded = useMemo(() => {
    return visibleWorkflowGroups.every(g => expandedGroups[g.key]);
  }, [visibleWorkflowGroups, expandedGroups]);

  const toggleAllWorkflows = () => {
    const nextState = !areAllWorkflowsExpanded;
    const next: Record<string, boolean> = { ...expandedGroups };
    visibleWorkflowGroups.forEach(g => {
      next[g.key] = nextState;
    });
    setExpandedGroups(next);
    persistExpandedGroups(next);
    if (!nextState) setExpandedSubGroups({});
  };

  const pinnedItems = useMemo(() => {
    return allNavItems.filter(item => pinnedIds.includes(item.id));
  }, [allNavItems, pinnedIds]);

  // Minimalist mode thematic groups - Unified 6 Core Highlights
  const minimalSections = useMemo(() => {
    const sections: Array<{
      id: string;
      key: SidebarGroupKey;
      title: string;
      icon: React.FC<{ className?: string }>;
      allowedLenses: SidebarLensKey[];
      items: NavItem[];
    }> = [
      {
        id: 'min_commercial',
        key: 'commercial',
        title: activeLang === 'vi' ? '1. Báo Giá & Bán Hàng' : '1. Commercial & Sales',
        icon: Briefcase,
        allowedLenses: ['ALL', 'SALES', 'MANAGER'],
        items: allNavItems.filter(i => 
          ['smart_quotation_workspace', 'quotations_all', 'rfq_inbox', 'route_presets_hub', 'deal_closing_accelerator'].includes(i.id)
        ),
      },
      {
        id: 'min_pricing',
        key: 'pricing',
        title: activeLang === 'vi' ? '2. Biểu Cước & Định Giá' : '2. Pricing & AI',
        icon: TrendingUp,
        allowedLenses: ['ALL', 'SALES', 'PRICING', 'MANAGER'],
        items: allNavItems.filter(i => 
          ['pricing_rates', 'exchange_rate_hub', 'pricing_search', 'master_fee_library', 'freight_rate_benchmarking'].includes(i.id)
        ),
      },
      {
        id: 'min_operations',
        key: 'operations',
        title: activeLang === 'vi' ? '3. Điều Hành & Lô Hàng' : '3. Operations',
        icon: Ship,
        allowedLenses: ['ALL', 'OPS', 'MANAGER'],
        items: allNavItems.filter(i => 
          ['ops_control_tower', 'ops_shipments', 'dem_det_port_radar'].includes(i.id)
        ),
      },
      {
        id: 'min_finance',
        key: 'finance',
        title: activeLang === 'vi' ? '4. Tài Chính & Chi Ngoài' : '4. Finance & AR',
        icon: Receipt,
        allowedLenses: ['ALL', 'OPS', 'FINANCE', 'MANAGER'],
        items: allNavItems.filter(i => 
          ['debit_note_management', 'quotation_payments', 'expense_funding_hub'].includes(i.id)
        ),
      },
      {
        id: 'min_crm_hr',
        key: 'crm_hr',
        title: activeLang === 'vi' ? '5. Khách Hàng & Nhân Sự' : '5. CRM & HR',
        icon: Users,
        allowedLenses: ['ALL', 'SALES', 'FINANCE', 'MANAGER'],
        items: allNavItems.filter(i => 
          ['master_customers', 'customer_360_hub', 'attendance_overtime', 'payroll_studio'].includes(i.id)
        ),
      },
      {
        id: 'min_system',
        key: 'system',
        title: activeLang === 'vi' ? '6. Báo Cáo & Hệ Thống' : '6. BI & System',
        icon: ShieldCheck,
        allowedLenses: ['ALL', 'FINANCE', 'PRICING', 'MANAGER'],
        items: allNavItems.filter(i => 
          ['executive_cockpit', 'sys_integrity', 'sys_profile'].includes(i.id)
        ),
      },
    ];
    if (sidebarLens === 'ALL') return sections;
    return sections.filter((s) => s.allowedLenses.includes(sidebarLens));
  }, [allNavItems, activeLang, sidebarLens]);

  // Curated list for collapsed mode (Top 10 essential tools only, prevents 50+ icon vertical overflow)
  const collapsedNavItems = useMemo(() => {
    const pinned = allNavItems.filter(i => pinnedIds.includes(i.id));
    const core = allNavItems.filter(i => i.isCore);
    const combined = [...pinned];
    for (const item of core) {
      if (!combined.some(c => c.id === item.id)) {
        combined.push(item);
      }
    }
    return combined.slice(0, 10);
  }, [allNavItems, pinnedIds]);

  const handleRoleSwitch = (newRole: UserRole) => {
    setActiveRole(newRole);
    if (onRoleChange) onRoleChange(newRole);
    setShowRoleSelector(false);
  };

  const handleLanguageToggle = () => {
    const nextLang: NavigationLanguage = activeLang === 'vi' ? 'en' : 'vi';
    setActiveLang(nextLang);
    if (onLanguageChange) onLanguageChange(nextLang);
  };

  const getWorkflowGroupStyles = (groupKey: string, hasActiveChild: boolean) => {
    const activeBadge = 'bg-blue-500/20 text-blue-300 border-blue-400/35';
    const inactiveBadge = 'bg-white/[0.04] text-slate-400 border-white/[0.08]';
    const activeContainer = 'bg-[#121D36] border-blue-500/35';
    const inactiveContainer = 'bg-[#0F182D]/70 border-white/[0.06] hover:border-white/[0.12]';

    switch (groupKey) {
      case 'commercial':
        return {
          badge: hasActiveChild ? activeBadge : inactiveBadge,
          icon: hasActiveChild ? 'text-blue-400' : 'text-slate-400',
          container: hasActiveChild ? activeContainer : inactiveContainer
        };
      case 'pricing':
        return {
          badge: hasActiveChild ? activeBadge : inactiveBadge,
          icon: hasActiveChild ? 'text-sky-400' : 'text-slate-400',
          container: hasActiveChild ? activeContainer : inactiveContainer
        };
      case 'operations':
        return {
          badge: hasActiveChild ? activeBadge : inactiveBadge,
          icon: hasActiveChild ? 'text-emerald-400' : 'text-slate-400',
          container: hasActiveChild ? activeContainer : inactiveContainer
        };
      case 'finance':
        return {
          badge: hasActiveChild ? activeBadge : inactiveBadge,
          icon: hasActiveChild ? 'text-amber-400' : 'text-slate-400',
          container: hasActiveChild ? activeContainer : inactiveContainer
        };
      case 'crm_hr':
        return {
          badge: hasActiveChild ? activeBadge : inactiveBadge,
          icon: hasActiveChild ? 'text-teal-400' : 'text-slate-400',
          container: hasActiveChild ? activeContainer : inactiveContainer
        };
      case 'system':
      default:
        return {
          badge: hasActiveChild ? activeBadge : inactiveBadge,
          icon: hasActiveChild ? 'text-violet-300' : 'text-slate-400',
          container: hasActiveChild ? activeContainer : inactiveContainer
        };
    }
  };

  const getGroupIconTheme = (groupKey: SidebarGroupKey) => {
    switch (groupKey) {
      case 'commercial':
        return {
          idle: 'text-blue-300/80 bg-blue-500/[0.08] border-blue-400/15',
          hover: 'group-hover:text-blue-200 group-hover:bg-blue-500/20 group-hover:border-blue-400/35',
          activeRail: 'bg-blue-500 text-white border-blue-400/50 shadow-[0_6px_18px_-4px_rgba(59,130,246,0.6)]',
          bar: 'bg-blue-400',
          tooltipIcon: 'text-blue-300 bg-blue-500/15 border-blue-400/25',
          chipActive: 'bg-blue-500/25 text-blue-200 border-blue-400/40',
        };
      case 'pricing':
        return {
          idle: 'text-sky-300/80 bg-sky-500/[0.08] border-sky-400/15',
          hover: 'group-hover:text-sky-200 group-hover:bg-sky-500/20 group-hover:border-sky-400/35',
          activeRail: 'bg-sky-600 text-white border-sky-400/50 shadow-[0_6px_18px_-4px_rgba(14,165,233,0.55)]',
          bar: 'bg-sky-400',
          tooltipIcon: 'text-sky-300 bg-sky-500/15 border-sky-400/25',
          chipActive: 'bg-sky-500/25 text-sky-200 border-sky-400/40',
        };
      case 'operations':
        return {
          idle: 'text-emerald-300/80 bg-emerald-500/[0.08] border-emerald-400/15',
          hover: 'group-hover:text-emerald-200 group-hover:bg-emerald-500/20 group-hover:border-emerald-400/35',
          activeRail: 'bg-emerald-600 text-white border-emerald-400/50 shadow-[0_6px_18px_-4px_rgba(16,185,129,0.55)]',
          bar: 'bg-emerald-400',
          tooltipIcon: 'text-emerald-300 bg-emerald-500/15 border-emerald-400/25',
          chipActive: 'bg-emerald-500/25 text-emerald-200 border-emerald-400/40',
        };
      case 'finance':
        return {
          idle: 'text-amber-300/80 bg-amber-500/[0.08] border-amber-400/15',
          hover: 'group-hover:text-amber-200 group-hover:bg-amber-500/20 group-hover:border-amber-400/35',
          activeRail: 'bg-amber-600 text-white border-amber-400/50 shadow-[0_6px_18px_-4px_rgba(245,158,11,0.5)]',
          bar: 'bg-amber-400',
          tooltipIcon: 'text-amber-300 bg-amber-500/15 border-amber-400/25',
          chipActive: 'bg-amber-500/25 text-amber-200 border-amber-400/40',
        };
      case 'crm_hr':
        return {
          idle: 'text-teal-300/80 bg-teal-500/[0.08] border-teal-400/15',
          hover: 'group-hover:text-teal-200 group-hover:bg-teal-500/20 group-hover:border-teal-400/35',
          activeRail: 'bg-teal-600 text-white border-teal-400/50 shadow-[0_6px_18px_-4px_rgba(20,184,166,0.5)]',
          bar: 'bg-teal-400',
          tooltipIcon: 'text-teal-300 bg-teal-500/15 border-teal-400/25',
          chipActive: 'bg-teal-500/25 text-teal-200 border-teal-400/40',
        };
      case 'system':
      default:
        return {
          idle: 'text-violet-300/80 bg-violet-500/[0.08] border-violet-400/15',
          hover: 'group-hover:text-violet-200 group-hover:bg-violet-500/20 group-hover:border-violet-400/35',
          activeRail: 'bg-violet-600 text-white border-violet-400/50 shadow-[0_6px_18px_-4px_rgba(139,92,246,0.55)]',
          bar: 'bg-violet-400',
          tooltipIcon: 'text-violet-300 bg-violet-500/15 border-violet-400/25',
          chipActive: 'bg-violet-500/25 text-violet-200 border-violet-400/40',
        };
    }
  };

  const getItemTelemetry = (item: NavItem) => {
    switch (item.id) {
      case 'quotation_workbench':
        return { 
          hint: activeLang === 'vi' ? 'Báo giá nhanh & tính biên lãi gộp' : 'Quick quote workspace & margin analysis', 
          liveTag: 'ACTIVE' 
        };
      case 'hs_code_tariff_engine':
        return { 
          hint: activeLang === 'vi' ? 'Biểu thuế 2026, 17 FTA & rủi ro NSW' : 'Tariff 2026, 17 FTAs & NSW risk matrix', 
          liveTag: '2026' 
        };
      case 'container_cargo_simulator':
        return { 
          hint: activeLang === 'vi' ? 'Mô phỏng 3D tải trọng 20/40/HQ & Air' : '3D container & air cargo loading simulator', 
          liveTag: '3D' 
        };
      case 'route_particle_beam_map':
        return { 
          hint: activeLang === 'vi' ? 'Hải trình POL-POD & hạt năng lượng' : 'Real-time POL-POD particle beam tracker', 
          liveTag: 'RADAR' 
        };
      case 'sales_roadmap_workflow':
        return { 
          hint: activeLang === 'vi' ? 'Lộ trình 5 bước: Tiếp cận ➔ Chốt deal' : '5-Stage Sales Roadmap & Pipeline', 
          liveTag: 'SMART' 
        };
      case 'quotations_saved':
        return { 
          hint: `${savedQuotes.length} ${activeLang === 'vi' ? 'bản ghi trong kho lưu trữ' : 'quotes in system storage'}`, 
          liveTag: savedQuotes.length > 0 ? `${savedQuotes.length}` : undefined 
        };
      case 'customers':
        return { 
          hint: `${customersCount} ${activeLang === 'vi' ? 'đối tác & khách hàng doanh nghiệp' : 'enterprise customer profiles'}`, 
          liveTag: customersCount > 0 ? `${customersCount}` : undefined 
        };
      case 'freight_rates':
        return { 
          hint: `${rateMastersCount} ${activeLang === 'vi' ? 'biểu cước gốc Ocean/Air/Trucking' : 'carrier freight rate master records'}`, 
          liveTag: 'LIVE FX' 
        };
      case 'surcharges_catalog':
        return { 
          hint: `${surchargesCount} ${activeLang === 'vi' ? 'phụ phí Local Charges & THC' : 'local charge & surcharge items'}`, 
          liveTag: undefined 
        };
      case 'contracts_hub':
        return { 
          hint: `${contractsCount} ${activeLang === 'vi' ? 'hợp đồng & phụ lục số hóa' : 'digital enterprise contracts'}`, 
          liveTag: undefined 
        };
      case 'exchange_rate_hub':
        return { 
          hint: `1 USD = ${exchangeRate.toLocaleString()}₫ (VCB Live)`, 
          liveTag: 'LIVE' 
        };
      case 'shipment_workspace':
        return { 
          hint: activeLang === 'vi' ? 'Vận đơn B/L, AWB & tiến độ giao hàng' : 'B/L, AWB tracking & customs milestones', 
          liveTag: 'SHIP' 
        };
      case 'control_tower':
        return { 
          hint: activeLang === 'vi' ? 'Tháp giám sát vận hành & cảnh báo ngoại lệ' : 'Operations control tower & exceptions', 
          liveTag: 'TOWER' 
        };
      case 'rfq_inbox':
        return { 
          hint: activeLang === 'vi' ? 'Hộp thư yêu cầu báo giá tự động' : 'Automated RFQ intake inbox', 
          liveTag: 'INBOX' 
        };
      case 'quotation_preview':
        return { 
          hint: activeLang === 'vi' ? 'Xem trước bản in A4 tiêu chuẩn xuất khẩu' : 'Export-ready A4 PDF print preview', 
          liveTag: 'A4' 
        };
      case 'multi_option_quotation':
        return { 
          hint: activeLang === 'vi' ? 'So sánh song song 3 phương án cước' : 'Side-by-side 3-tier price matrix', 
          liveTag: 'MULTI' 
        };
      default:
        return { 
          hint: item.requiredRoleDesc 
            ? `${activeLang === 'vi' ? 'Yêu cầu: ' : 'Required: '}${item.requiredRoleDesc}` 
            : (activeLang === 'vi' ? 'Bấm để truy cập module' : 'Click to launch module'), 
          liveTag: item.badge ? String(item.badge) : undefined 
        };
    }
  };

  const renderModuleItem = (item: NavItem, isSearchItem: boolean = false) => {
    const Icon = item.icon;
    const isPinned = pinnedIds.includes(item.id);
    const isActive = activeRouteId === item.id;
    const telemetry = getItemTelemetry(item);
    const iconTheme = getGroupIconTheme(item.group);

    return (
      <div
        key={item.id}
        data-nav-id={item.id}
        className={`relative w-full rounded-xl transition-colors duration-150 group overflow-hidden press-physics-subtle ${
          isActive 
            ? 'bg-white/[0.07] border border-white/[0.12] text-white font-semibold' 
            : 'text-slate-400 hover:text-slate-100 hover:bg-white/[0.04] border border-transparent hover:border-white/[0.07]'
        } ${item.restricted ? 'opacity-60' : ''}`}
      >
        {/* Crisp Left Active Rail */}
        <span 
          className={`absolute left-0 top-1.5 bottom-1.5 rounded-r-full transition-all duration-150 pointer-events-none ${
            isActive
              ? `w-[3px] ${iconTheme.bar}`
              : 'w-0 group-hover:w-[2px] group-hover:bg-white/30'
          }`} 
          aria-hidden="true" 
        />

        <div className="flex items-center justify-between px-2 py-1.5">
          <button
            type="button"
            onClick={() => {
              if (item.restricted) {
                if (onAccessDenied) onAccessDenied(item.label, item.requiredRoleDesc || activeRole);
                return;
              }
              handleAction(item.action);
              if (isSearchItem) setSearchQuery('');
            }}
            className="flex-1 flex items-center space-x-2.5 min-w-0 text-left cursor-pointer pl-0.5 focus-ring-physics rounded-md py-0.5"
          >
            {/* Refined Semantic Icon Chip */}
            <span
              className={`w-6.5 h-6.5 rounded-lg border flex items-center justify-center shrink-0 transition-colors duration-150 ${
                isActive ? iconTheme.chipActive : `${iconTheme.idle} ${iconTheme.hover}`
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" strokeWidth={1.8} />
            </span>

            {/* Title + Inline Hint Drawer */}
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <span className={`text-xs truncate transition-colors duration-150 ${
                  isActive ? 'font-semibold text-white' : 'text-slate-300 group-hover:text-white'
                }`}>
                  {item.label}
                </span>
              </div>

              {/* Subtitle: reveals cleanly on hover */}
              <div className="max-h-0 overflow-hidden opacity-0 group-hover:max-h-4 group-hover:opacity-100 transition-all duration-150 ease-out">
                <span className="text-[10px] text-slate-400 font-normal truncate block leading-tight pt-0.5">
                  {telemetry.hint}
                </span>
              </div>
            </div>
          </button>

          <div className="flex items-center space-x-1.5 ml-1.5 shrink-0">
            {item.restricted && (
              <span title={item.requiredRoleDesc} className="inline-flex items-center">
                <Lock className="w-3 h-3 text-rose-400 shrink-0" />
              </span>
            )}

            {item.badge && (
              <span className={`text-[10px] px-1.5 py-0.2 rounded font-mono font-medium border transition-colors ${
                isActive
                  ? 'bg-blue-500/20 border-blue-400/40 text-blue-200'
                  : 'bg-[#0B1324]/80 border-white/[0.08] text-slate-300 group-hover:border-blue-500/30 group-hover:text-blue-200'
              }`}>
                {item.badge}
              </span>
            )}

            {/* Star Pin Toggle */}
            <button
              type="button"
              onClick={(e) => togglePin(e, item.id)}
              className={`p-0.5 rounded transition-all duration-150 cursor-pointer press-physics focus-ring-physics ${
                isPinned 
                  ? 'text-amber-400 opacity-100 hover:scale-110' 
                  : 'text-slate-500 opacity-0 group-hover:opacity-100 hover:text-amber-300 hover:scale-110'
              }`}
              title={isPinned ? (activeLang === 'vi' ? 'Bỏ ghim' : 'Unpin') : (activeLang === 'vi' ? 'Ghim yêu thích' : 'Pin to top')}
            >
              <Star className={`w-3 h-3 ${isPinned ? 'fill-amber-400 text-amber-400' : ''}`} />
            </button>
          </div>
        </div>
      </div>
    );
  };

  return (
    <>
      {/* Mobile Backdrop */}
      {isOpenMobile && (
        <div 
          onClick={onCloseMobile}
          className="fixed inset-0 bg-[#0B1324]/75 z-40 lg:hidden backdrop-blur-sm transition-opacity"
          aria-hidden="true"
        />
      )}

      {/* Main Sidebar Column - Architectural Deep Maritime Navy */}
      <aside 
        className={`fixed top-0 bottom-0 left-0 z-40 bg-[#0B1324] text-slate-300 flex flex-col border-r border-white/[0.08] transition-all duration-300 ease-in-out lg:translate-x-0 lg:static lg:z-auto shrink-0 select-none shadow-xl relative ${
          isCollapsed ? 'overflow-visible w-[68px]' : 'overflow-hidden w-72'
        } ${isOpenMobile ? 'translate-x-0' : '-translate-x-full'}`}
        role="navigation"
        aria-label="Sidebar Navigation"
      >
        {/* Top Header & Branding (Zero overlap in collapsed mode) */}
        <div
          className={`border-b border-white/[0.08] shrink-0 bg-[#0B1324] relative z-10 ${
            isCollapsed
              ? 'py-3 px-2 flex flex-col items-center gap-2.5'
              : 'h-14 px-3.5 flex items-center justify-between'
          }`}
        >
          <div className={`flex items-center min-w-0 ${isCollapsed ? 'justify-center' : 'space-x-2.5'}`}>
            {/* Crisp Maritime Logo Frame */}
            <div
              className={`rounded-xl bg-white ring-1 ring-white/20 shadow-sm flex items-center justify-center p-1.5 shrink-0 ${
                isCollapsed ? 'w-9 h-9' : 'w-8 h-8'
              }`}
              title={company.shortName || company.name || 'LogiQuote Studio'}
            >
              <img 
                src="/logo.png" 
                alt="LogiQuote Logo" 
                className="w-full h-full object-contain"
              />
            </div>
            
            {!isCollapsed && (
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="font-bold text-xs text-white tracking-tight truncate">
                    LogiQuote Studio
                  </span>
                  <span className="text-[9px] font-bold text-blue-300 tracking-wider">
                    PRO
                  </span>
                </div>
                <span className="text-[11px] text-slate-400 font-normal truncate block">
                  {company.shortName || company.name || 'TMS Logistics'}
                </span>
              </div>
            )}
          </div>

          {/* Desktop Collapse / Expand Toggle */}
          <button
            type="button"
            onClick={() => toggleSidebarCollapse()}
            className={`hidden lg:flex items-center justify-center rounded-lg border transition-colors cursor-pointer ${
              isCollapsed
                ? 'w-9 h-7 bg-white/[0.05] hover:bg-blue-600/25 border-white/[0.09] hover:border-blue-400/40 text-slate-300 hover:text-blue-200'
                : 'p-1.5 bg-transparent border-transparent text-slate-400 hover:text-white hover:bg-white/[0.06]'
            }`}
            title={isCollapsed ? 'Mở rộng sidebar' : 'Thu gọn sidebar'}
            aria-label={isCollapsed ? 'Mở rộng' : 'Thu gọn'}
          >
            {isCollapsed ? (
              <PanelLeftOpen className="w-3.5 h-3.5" strokeWidth={1.9} />
            ) : (
              <PanelLeftClose className="w-4 h-4" strokeWidth={1.8} />
            )}
          </button>

          {/* Mobile Close Button */}
          <button
            type="button"
            onClick={onCloseMobile}
            className="lg:hidden p-1.5 text-slate-400 hover:text-white hover:bg-white/[0.06] rounded-lg cursor-pointer"
            aria-label="Đóng menu"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
        </div>

        {/* Primary Action Button: Tạo Báo Giá Mới (Crafted Royal Cobalt) */}
        <div className={`shrink-0 relative z-10 ${isCollapsed ? 'px-2 pt-3 pb-2 flex justify-center' : 'p-2.5 pb-2'}`}>
          <button
            type="button"
            onClick={() => handleAction(onNewQuote)}
            className={`flex items-center ${
              isCollapsed
                ? 'w-10 h-10 justify-center rounded-xl'
                : 'w-full justify-between px-3.5 py-2 rounded-xl'
            } bg-gradient-to-b from-blue-500 to-blue-600 hover:from-blue-400 hover:to-blue-500 text-white font-semibold shadow-[0_6px_16px_-4px_rgba(37,99,235,0.6)] border border-blue-400/40 press-physics focus-ring-physics cursor-pointer group transition-all`}
            title={isCollapsed ? (activeLang === 'vi' ? 'Tạo Báo Giá Mới (Ctrl+N)' : 'Create Quotation (Ctrl+N)') : undefined}
          >
            <div className="flex items-center space-x-2 min-w-0">
              <Plus className="w-4.5 h-4.5 text-white shrink-0 group-hover:rotate-90 transition-transform duration-200" strokeWidth={2.25} />
              {!isCollapsed && (
                <span className="text-xs font-bold tracking-tight truncate">
                  {activeLang === 'vi' ? 'Tạo Báo Giá Mới' : 'Create Quotation'}
                </span>
              )}
            </div>
            {!isCollapsed && (
              <span className="text-[10px] text-blue-100 font-mono px-1.5 py-0.5 rounded bg-black/20 border border-white/15">
                Ctrl+N
              </span>
            )}
          </button>
        </div>

        {/* Quick Search & Minimalist View Mode Switch */}
        {!isCollapsed && (
          <div className="px-2.5 pb-2 shrink-0 flex items-center gap-1.5 relative z-10">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={activeLang === 'vi' ? 'Tìm nhanh (Ctrl+K)...' : 'Search (Ctrl+K)...'}
                className="w-full pl-8 pr-7 py-1.5 text-xs bg-[#111C33] border border-white/[0.08] rounded-xl text-slate-100 placeholder-slate-500 focus-ring-physics focus:border-blue-500/60 transition-colors"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-200 p-0.5 cursor-pointer press-physics focus-ring-physics rounded"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Toggle Minimalist Mode */}
            <button
              type="button"
              onClick={toggleMinimalMode}
              className={`h-7.5 px-2.5 rounded-xl border flex items-center gap-1 text-[11px] font-medium transition-colors cursor-pointer shrink-0 press-physics focus-ring-physics ${
                isMinimalMode
                  ? 'bg-blue-600/20 text-blue-300 border-blue-500/40 hover:bg-blue-600/30'
                  : 'bg-[#111C33] text-slate-400 border-white/[0.08] hover:text-slate-200 hover:bg-[#16233F]'
              }`}
              title={isMinimalMode ? (activeLang === 'vi' ? 'Đang bật Chế độ Tối giản (Click để xem đầy đủ)' : 'Minimal mode ON (Click to show full)') : (activeLang === 'vi' ? 'Đang xem Đầy đủ (Click để bật tối giản)' : 'Full mode (Click to switch to minimal)')}
            >
              {isMinimalMode ? <Eye className="w-3.5 h-3.5 text-blue-400" /> : <EyeOff className="w-3.5 h-3.5 text-slate-400" />}
              <span className="hidden sm:inline">{isMinimalMode ? (activeLang === 'vi' ? 'Tối giản' : 'Minimal') : (activeLang === 'vi' ? 'Đầy đủ' : 'Full')}</span>
            </button>
          </div>
        )}

        {/* Department Quick Lens Filter Bar */}
        {!isCollapsed && !searchQuery && (
          <div className="px-2.5 pb-2 shrink-0 relative z-10">
            <div className="flex items-center gap-1 overflow-x-auto no-scrollbar py-0.5" role="tablist" aria-label="Lọc nhanh theo bộ phận">
              {([
                { key: 'ALL', label: activeLang === 'vi' ? 'Tất cả' : 'All' },
                { key: 'SALES', label: 'Sales' },
                { key: 'PRICING', label: 'Pricing' },
                { key: 'OPS', label: 'OPS' },
                { key: 'FINANCE', label: activeLang === 'vi' ? 'Kế toán' : 'Finance' },
                { key: 'MANAGER', label: activeLang === 'vi' ? 'Quản lý' : 'Manager' },
              ] as Array<{ key: SidebarLensKey; label: string }>).map((lens) => {
                const active = sidebarLens === lens.key;
                return (
                  <button
                    key={lens.key}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => handleLensChange(lens.key)}
                    className={`px-2 py-0.5 rounded-md text-[10px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer border ${
                      active
                        ? 'bg-blue-500/20 text-blue-200 border-blue-400/40 font-semibold'
                        : 'bg-white/[0.03] text-slate-400 border-transparent hover:text-slate-200 hover:bg-white/[0.06]'
                    }`}
                  >
                    {lens.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Pinned Favorites Quick Strip */}
        {!isCollapsed && !searchQuery && pinnedItems.length > 0 && (
          <div className="px-2.5 py-1.5 border-b border-white/[0.07] shrink-0 bg-[#0F182D]/60 relative z-10">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[10px] font-medium text-slate-400 flex items-center gap-1.5">
                <Star className="w-3 h-3 text-amber-400 fill-amber-400" />
                <span>{activeLang === 'vi' ? 'Yêu thích' : 'Favorites'} ({pinnedItems.length})</span>
              </span>
            </div>
            <div className="flex flex-wrap gap-1">
              {pinnedItems.map((item) => {
                const Icon = item.icon;
                const isActive = activeRouteId === item.id;
                return (
                  <div
                    key={`pinned-${item.id}`}
                    className={`inline-flex items-center rounded-lg text-[11px] border transition-colors press-physics-subtle ${
                      isActive 
                        ? 'bg-blue-600/20 text-white border-blue-500/45 font-semibold' 
                        : 'bg-[#111C33] hover:bg-[#16233F] text-slate-300 hover:text-white border-white/[0.08]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleAction(item.action)}
                      className="flex items-center gap-1.5 px-2 py-0.5 cursor-pointer focus-ring-physics rounded-l-md"
                      title={item.label}
                    >
                      <Icon className={`w-3 h-3 shrink-0 ${isActive ? 'text-blue-400' : 'text-slate-400'}`} />
                      <span className="truncate max-w-[110px]">{item.label}</span>
                    </button>
                    <button
                      type="button"
                      onClick={(e) => togglePin(e, item.id)}
                      className="pr-1.5 pl-0.5 py-0.5 text-slate-500 hover:text-amber-400 cursor-pointer press-physics focus-ring-physics rounded-r-md"
                      title="Bỏ ghim"
                    >
                      <Star className="w-2.5 h-2.5 fill-amber-400 text-amber-400" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Navigation Items Area */}
        <div className="relative flex-1 min-h-0 flex flex-col">
          {/* Top Edge Shadow Hint */}
          <div 
            className={`absolute top-0 left-0 right-0 h-4 bg-gradient-to-b from-[#0B1324] to-transparent pointer-events-none z-10 transition-opacity duration-200 ${
              canScrollUp ? 'opacity-100' : 'opacity-0'
            }`} 
            aria-hidden="true"
          />

          <div 
            ref={scrollContainerRef}
            className="flex-1 overflow-y-auto px-2 py-2 space-y-2 text-xs custom-scrollbar-dark nebula-trail-scrollbar scroll-container-physics"
          >
            
            {/* SEARCH RESULTS VIEW */}
            {searchQuery ? (
              <div className="space-y-1">
                <div className="px-2 py-1 text-[11px] font-medium text-slate-400">
                  {filteredNavItems.length} {activeLang === 'vi' ? 'kết quả phù hợp' : 'results found'}
                </div>
                {filteredNavItems.length === 0 ? (
                  <div className="p-4 text-center text-slate-500 text-xs">
                    {activeLang === 'vi' ? 'Không tìm thấy chức năng' : 'No feature matches found'}
                  </div>
                ) : (
                  filteredNavItems.map((item) => renderModuleItem(item, true))
                )}
              </div>
            ) : isCollapsed ? (
              /* COLLAPSED ICON RAIL — Semantic tinted tiles, hairline group dividers, crisp flyout cards */
              <div className="flex flex-col items-center gap-1.5 py-1">
                <div aria-hidden="true" className="w-7 h-px bg-white/10 mb-1" />
                {collapsedNavItems.map((item, idx) => {
                  const Icon = item.icon;
                  const isActive = activeRouteId === item.id;
                  const telemetry = getItemTelemetry(item);
                  const iconTheme = getGroupIconTheme(item.group);
                  const prevItem = idx > 0 ? collapsedNavItems[idx - 1] : null;
                  const showDivider = prevItem !== null && prevItem.group !== item.group;
                  const hasNumericBadge = typeof item.badge === 'number' && item.badge > 0;

                  return (
                    <React.Fragment key={`collapsed-${item.id}`}>
                      {showDivider && (
                        <div aria-hidden="true" className="w-6 h-px bg-white/10 my-1" />
                      )}
                      <div data-nav-id={item.id} className="relative group/tooltip group flex justify-center w-full">
                        {/* Active left edge rail indicator */}
                        {isActive && (
                          <span
                            aria-hidden="true"
                            className={`absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full ${iconTheme.bar}`}
                          />
                        )}

                        <button
                          type="button"
                          onClick={() => {
                            if (item.restricted) {
                              if (onAccessDenied) onAccessDenied(item.label, item.requiredRoleDesc || activeRole);
                              return;
                            }
                            handleAction(item.action);
                          }}
                          className={`relative w-10 h-10 flex items-center justify-center rounded-xl border transition-all duration-150 cursor-pointer press-physics focus-ring-physics ${
                            isActive
                              ? iconTheme.activeRail
                              : `${iconTheme.idle} ${iconTheme.hover}`
                          } ${item.restricted ? 'opacity-50' : ''}`}
                          aria-label={item.label}
                        >
                          <Icon className="w-[18px] h-[18px] shrink-0" strokeWidth={isActive ? 2.1 : 1.75} />

                          {hasNumericBadge && (
                            <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-slate-950 border border-white/25 text-[9px] font-mono tabular-nums font-bold text-white flex items-center justify-center leading-none">
                              {(item.badge as number) > 99 ? '99+' : item.badge}
                            </span>
                          )}
                        </button>

                        {/* Floating Flyout Card in Collapsed Mode */}
                        <div className="absolute left-full top-1/2 -translate-y-1/2 ml-3 hidden group-hover/tooltip:flex flex-col gap-1.5 p-2.5 bg-[#0F172A] text-white text-xs font-medium rounded-xl shadow-2xl border border-white/15 whitespace-nowrap z-50 pointer-events-none min-w-[200px] max-w-[280px]">
                          <div className="flex items-center justify-between gap-2.5">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className={`w-6 h-6 rounded-lg border flex items-center justify-center shrink-0 ${iconTheme.tooltipIcon}`}>
                                <Icon className="w-3.5 h-3.5 shrink-0" strokeWidth={1.85} />
                              </span>
                              <span className="font-semibold text-slate-100 truncate">
                                {item.label}
                              </span>
                            </div>
                            {item.badge && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded font-mono tabular-nums bg-white/[0.08] text-slate-200 border border-white/10 shrink-0">
                                {item.badge}
                              </span>
                            )}
                          </div>
                          <p className="text-[10px] text-slate-400 truncate pl-8">
                            {telemetry.hint}
                          </p>
                          {item.restricted && (
                            <div className="text-[10px] text-rose-300 font-mono flex items-center gap-1 pt-1 pl-8 border-t border-white/[0.08]">
                              <Lock className="w-3 h-3 text-rose-400 shrink-0" />
                              <span className="truncate">{item.requiredRoleDesc}</span>
                            </div>
                          )}
                        </div>
                      </div>
                    </React.Fragment>
                  );
                })}
              </div>
            ) : isMinimalMode ? (
              /* MINIMALIST WORKSPACE: Pure, zero-noise, essential daily workflow */
              <div className="space-y-3">
                {minimalSections.map((section) => {
                  if (section.items.length === 0) return null;
                  const SectionIcon = section.icon;
                  return (
                    <div key={section.id} className="space-y-1">
                      <div className="px-2 pt-1 pb-0.5 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                        <SectionIcon className="w-3 h-3 text-slate-500" />
                        <span>{section.title}</span>
                      </div>

                      <div className="space-y-0.5">
                        {section.items.map((item) => renderModuleItem(item))}
                      </div>
                    </div>
                  );
                })}

              {/* Minimal Mode Expander Button */}
              <div className="pt-2 px-0.5">
                <button
                  type="button"
                  onClick={toggleMinimalMode}
                  className="w-full flex items-center justify-between p-2.5 rounded-xl bg-[#111C33] hover:bg-[#16233F] border border-white/[0.08] text-slate-400 hover:text-slate-200 transition-colors text-left cursor-pointer group press-physics focus-ring-physics"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <SlidersHorizontal className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                    <div>
                      <div className="text-[11px] font-semibold text-slate-300 group-hover:text-white">
                        {activeLang === 'vi' ? 'Xem tất cả tính năng' : 'Show All Modules'}
                      </div>
                      <div className="text-[10px] text-slate-500">
                        {activeLang === 'vi' ? 'Mở rộng 6 nhóm chức năng đầy đủ' : 'Expand 6 complete workflow groups'}
                      </div>
                    </div>
                  </div>
                  <ChevronRight className="w-3.5 h-3.5 text-slate-500 group-hover:text-slate-300 transition-transform group-hover:translate-x-0.5 shrink-0" />
                </button>
              </div>
            </div>
          ) : (
            /* FULL WORKSPACE: 6 Workflow-Centric Groups with 2-Tier Collapsible Sub-Folders */
            <>
              {/* Top View Controls Header */}
              <div className="flex items-center justify-between gap-1.5 pb-1.5 px-0.5">
                <button
                  type="button"
                  onClick={toggleMinimalMode}
                  className="flex-1 flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg bg-blue-600/15 hover:bg-blue-600/25 border border-blue-500/30 text-blue-300 text-[11px] font-medium transition-colors cursor-pointer press-physics focus-ring-physics whitespace-nowrap"
                >
                  <Eye className="w-3 h-3 text-blue-400 shrink-0" />
                  <span>{activeLang === 'vi' ? 'Chế độ tối giản' : 'Minimalist View'}</span>
                </button>
                <button
                  type="button"
                  onClick={toggleAllWorkflows}
                  className="px-2 py-1.5 rounded-lg bg-[#111C33] hover:bg-[#16233F] border border-white/[0.08] text-slate-400 hover:text-slate-200 text-[10px] font-medium transition-colors cursor-pointer shrink-0 press-physics focus-ring-physics whitespace-nowrap"
                  title={areAllWorkflowsExpanded ? 'Thu gọn tất cả nhóm' : 'Mở rộng tất cả nhóm'}
                >
                  {areAllWorkflowsExpanded 
                    ? (activeLang === 'vi' ? 'Thu gọn' : 'Collapse') 
                    : (activeLang === 'vi' ? 'Mở tất cả' : 'Expand all')}
                </button>
              </div>

              {/* 6 Enterprise Workflow Groups */}
              <div className="space-y-1.5">
                {visibleWorkflowGroups.map((group) => {
                  const groupItems = allNavItems.filter(item => item.group === group.key);
                  if (groupItems.length === 0) return null;

                  const primaryItems = groupItems.filter(i => !i.subGroup);
                  const subGroupMap = new Map<string, NavItem[]>();
                  groupItems.forEach((item) => {
                    if (item.subGroup) {
                      const existing = subGroupMap.get(item.subGroup) || [];
                      existing.push(item);
                      subGroupMap.set(item.subGroup, existing);
                    }
                  });
                  const subGroupEntries = Array.from(subGroupMap.entries());

                  const isExpanded = expandedGroups[group.key] ?? false;
                  const GroupIcon = group.icon;
                  const hasActiveChild = groupItems.some(i => i.id === activeRouteId);
                  const groupStyles = getWorkflowGroupStyles(group.key, hasActiveChild);

                  return (
                    <div 
                      key={group.key} 
                      className={`rounded-xl border transition-all ${groupStyles.container}`}
                    >
                      {/* Workflow Group Header */}
                      <button
                        type="button"
                        onClick={() => toggleGroup(group.key)}
                        className={`w-full flex items-center justify-between px-2.5 py-2 text-left cursor-pointer transition-colors rounded-xl select-none press-physics-subtle focus-ring-physics ${
                          hasActiveChild 
                            ? 'text-white' 
                            : 'text-slate-300 hover:text-white hover:bg-white/[0.04]'
                        }`}
                        aria-expanded={isExpanded}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded-md border shrink-0 transition-all ${groupStyles.badge}`}>
                            0{group.index}
                          </span>
                          <GroupIcon className={`w-3.5 h-3.5 shrink-0 ${groupStyles.icon}`} />
                          <span className="text-[11px] font-semibold tracking-tight truncate">
                            {group.title}
                          </span>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0 ml-1.5">
                          {group.quickCount !== undefined && (
                            <span className="text-[10px] px-1.5 py-0.2 rounded font-mono text-slate-400 bg-[#0B1324]/70 border border-white/[0.07]">
                              {group.quickCount}
                            </span>
                          )}
                          <ChevronDown className={`w-3.5 h-3.5 text-slate-500 transition-transform duration-200 ${isExpanded ? 'rotate-0' : '-rotate-90'}`} />
                        </div>
                      </button>

                      {/* Primary Items + Compact Collapsible Sub-Folders */}
                      {isExpanded && (
                        <div className="px-1.5 pb-1.5 pt-1 space-y-0.5 border-t border-white/[0.06]">
                          {primaryItems.map((item) => renderModuleItem(item))}

                          {subGroupEntries.length > 0 && (
                            <div className="pt-1 space-y-0.5">
                              {subGroupEntries.map(([subName, items]) => {
                                const subKey = `${group.key}::${subName}`;
                                const subHasActive = items.some((i) => i.id === activeRouteId);
                                const isSubOpen = expandedSubGroups[subKey] ?? subHasActive;

                                return (
                                  <div key={subKey} className="rounded-lg bg-white/[0.02] border border-white/[0.04]">
                                    <button
                                      type="button"
                                      onClick={() => toggleSubGroup(subKey)}
                                      className={`w-full flex items-center justify-between px-2 py-1.5 text-left rounded-lg cursor-pointer transition-colors ${
                                        subHasActive
                                          ? 'text-blue-200 font-semibold'
                                          : 'text-slate-400 hover:text-slate-200 hover:bg-white/[0.03]'
                                      }`}
                                      aria-expanded={isSubOpen}
                                    >
                                      <span className="text-[10.5px] font-medium truncate flex items-center gap-1.5">
                                        {isSubOpen ? (
                                          <ChevronDown className="w-3 h-3 shrink-0 opacity-70" />
                                        ) : (
                                          <ChevronRight className="w-3 h-3 shrink-0 opacity-70" />
                                        )}
                                        <span className="truncate">{subName}</span>
                                      </span>
                                      <span className="text-[10px] font-mono text-slate-500 ml-2 shrink-0">
                                        {items.length}
                                      </span>
                                    </button>

                                    {isSubOpen && (
                                      <div className="px-1 pb-1 pt-0.5 space-y-0.5 border-t border-white/[0.04]">
                                        {items.map((item) => renderModuleItem(item))}
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          )}

          </div>

          {/* Bottom Edge Shadow Hint */}
          <div 
            className={`absolute bottom-0 left-0 right-0 h-4 bg-gradient-to-t from-[#0B1324] to-transparent pointer-events-none z-10 transition-opacity duration-200 ${
              canScrollDown ? 'opacity-100' : 'opacity-0'
            }`} 
            aria-hidden="true"
          />

          {/* Floating Scroll-To-Top Button */}
          {canScrollUp && (
            <button
              type="button"
              onClick={() => scrollContainerRef.current?.scrollTo({ top: 0, behavior: 'smooth' })}
              className="absolute bottom-2.5 right-3 z-20 p-1.5 rounded-lg bg-[#111C33] hover:bg-[#16233F] text-slate-300 hover:text-white border border-white/15 shadow-lg press-physics focus-ring-physics cursor-pointer transition-all flex items-center justify-center"
              title={activeLang === 'vi' ? 'Cuộn lên đầu danh mục' : 'Scroll to top'}
              aria-label="Scroll to top"
            >
              <ArrowUp className="w-3.5 h-3.5 text-blue-400" />
            </button>
          )}
        </div>

        {/* Sidebar Bottom Footer: User, Role & Sync Telemetry HUD */}
        <div className="p-2.5 bg-[#0B1324] border-t border-white/[0.08] text-slate-400 flex flex-col gap-2 shrink-0 relative z-10">
          
          {!isCollapsed ? (
            <div className="relative">
              <div className="flex items-center justify-between p-2 rounded-xl bg-[#111C33] border border-white/[0.07] hover:border-white/[0.14] transition-colors">
                <div 
                  className="flex items-center space-x-2.5 min-w-0 cursor-pointer press-physics-subtle rounded-lg p-0.5"
                  onClick={() => onOpenAuthModal && onOpenAuthModal()}
                  title="Quản lý tài khoản"
                >
                  {/* Clean User Avatar */}
                  <div className="relative shrink-0">
                    <div className="w-8 h-8 rounded-xl bg-blue-600/20 border border-blue-500/40 flex items-center justify-center text-white text-xs font-bold">
                      {company.salesRepName ? company.salesRepName.charAt(0).toUpperCase() : 'U'}
                    </div>
                    <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-400 border-2 border-[#0B1324]" />
                  </div>

                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-100 truncate hover:text-blue-300 transition-colors">
                      {company.salesRepName || 'Chuyên viên Logistics'}
                    </div>
                    {Boolean((import.meta as any).env?.DEV) ? (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setShowRoleSelector(!showRoleSelector);
                        }}
                        className="text-[10px] text-amber-400 hover:text-amber-300 font-mono flex items-center gap-1 cursor-pointer press-physics focus-ring-physics rounded px-1"
                        title="Chế độ DEV: Đổi vai trò kiểm thử"
                      >
                        <span>{activeRole}</span>
                        <ChevronDown className="w-2.5 h-2.5" />
                      </button>
                    ) : (
                      <div className="text-[10px] text-slate-400 font-mono flex items-center gap-1">
                        <span>{activeRole}</span>
                        <ShieldCheck className="w-2.5 h-2.5 text-emerald-400" />
                      </div>
                    )}
                  </div>
                </div>

                {/* Language Switcher */}
                <button
                  type="button"
                  onClick={handleLanguageToggle}
                  className="px-2 py-1 bg-[#16233F] hover:bg-[#1D2D50] text-slate-300 hover:text-white rounded-lg text-[10px] font-semibold border border-white/10 transition-colors cursor-pointer press-physics focus-ring-physics"
                  title="Chuyển ngôn ngữ / Switch language"
                >
                  <span className={activeLang === 'vi' ? 'text-blue-300 font-bold' : 'text-slate-500'}>VI</span>
                  <span className="mx-0.5 text-slate-600">/</span>
                  <span className={activeLang === 'en' ? 'text-blue-300 font-bold' : 'text-slate-500'}>EN</span>
                </button>
              </div>

              {/* RBAC Role Selector Dropdown (DEV MODE ONLY) */}
              {showRoleSelector && Boolean((import.meta as any).env?.DEV) && (
                <div className="absolute bottom-full left-0 right-0 mb-1.5 p-1.5 bg-[#111C33] border border-white/15 rounded-xl shadow-2xl z-50 space-y-1">
                  <div className="px-2 py-1 text-[10px] font-semibold uppercase text-amber-400 tracking-wider">
                    Chuyển vai trò (DEV TEST)
                  </div>
                  {(['ADMIN', 'SALES_MANAGER', 'SALES_REP', 'PRICING_SPECIALIST', 'VIEWER'] as UserRole[]).map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => handleRoleSwitch(r)}
                      className={`w-full text-left px-2 py-1.5 rounded-lg text-xs flex items-center justify-between transition-colors cursor-pointer press-physics-subtle focus-ring-physics ${
                        activeRole === r 
                          ? 'bg-blue-600/20 text-white font-semibold' 
                          : 'text-slate-400 hover:bg-white/[0.06] hover:text-white'
                      }`}
                    >
                      <span>
                        {r === 'ADMIN' && t.roleAdmin}
                        {r === 'SALES_MANAGER' && t.roleSalesManager}
                        {r === 'SALES_REP' && t.roleSalesRep}
                        {r === 'PRICING_SPECIALIST' && t.rolePricingSpecialist}
                        {r === 'VIEWER' && t.roleViewer}
                      </span>
                      {activeRole === r && <Check className="w-3.5 h-3.5 text-emerald-400" />}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : (
            /* Collapsed Footer Profile Icon */
            <div className="flex flex-col items-center gap-2 py-0.5">
              <button
                type="button"
                onClick={handleLanguageToggle}
                className="w-9 h-7 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.09] text-[10px] font-mono font-bold text-slate-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer press-physics focus-ring-physics"
                title="Chuyển ngôn ngữ / Switch language (VI / EN)"
              >
                {activeLang.toUpperCase()}
              </button>
              <button
                type="button"
                className="relative w-9 h-9 rounded-xl bg-gradient-to-b from-blue-500/25 to-blue-600/20 hover:from-blue-500/35 hover:to-blue-600/30 border border-blue-400/35 cursor-pointer flex items-center justify-center text-white text-xs font-bold transition-colors press-physics focus-ring-physics"
                onClick={() => onOpenAuthModal && onOpenAuthModal()}
                title={`${company.salesRepName || 'Chuyên viên Logistics'} (${activeRole})`}
                aria-label="Tài khoản"
              >
                {company.salesRepName ? company.salesRepName.charAt(0).toUpperCase() : 'U'}
                <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-400 border-2 border-[#0B1324]" />
              </button>
            </div>
          )}

          {/* Real-time Cloud Auto-Save & Rate status */}
          {!isCollapsed && (
            <div className="pt-1.5 border-t border-white/[0.07] flex items-center justify-between text-[10px] text-slate-400">
              <span className="flex items-center gap-1.5">
                <span className={`w-2 h-2 rounded-full ${isAutoSaving ? 'bg-amber-400' : 'bg-emerald-400'}`} />
                <span className="text-slate-400">{isAutoSaving ? 'Đang lưu Cloud...' : 'Đã đồng bộ'}:</span>
                <span className="font-mono text-slate-300 font-medium tabular-nums">
                  {lastAutoSaveTime || 'Sẵn sàng'}
                </span>
              </span>

              <span className="font-mono text-blue-300 bg-blue-500/10 px-1.5 py-0.5 rounded border border-blue-400/20 tabular-nums">
                1 USD = {exchangeRate.toLocaleString()}₫
              </span>
            </div>
          )}

        </div>

      </aside>
    </>
  );
};
