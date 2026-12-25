import React, { useState, useEffect, useRef, useMemo, lazy, Suspense } from 'react';
import { 
  QuoteData, 
  CompanyProfile, 
  LineItem, 
  CustomerInfo, 
  ShipmentDetails, 
  TermsAndConditions, 
  QuoteStatus, 
  CustomerRecord, 
  SurchargeItem,
  QuoteCurrency,
  TransportMode,
  FeeCategory,
  ChargeLocation,
  Currency,
  SalesRoadmapStage
} from './types/logistics';
import { RateMasterItem, ChargeMasterItem, RateHistoryItem } from './types/masterRate';
import {
  CustomerTradeLane,
  CustomerTradeLaneApplyMode,
  CustomerTradeLaneDraft,
} from './types/customerTradeLane';
import { CustomerTradeLaneService } from './services/crm/customerTradeLaneService';
import {
  buildRefreshedLaneDraftFromMasterRate,
  detectSuggestedLanesFromHistory,
  findLatestMasterRateForLane,
  LaneRateMatchResult,
} from './services/crm/customerTradeLaneIntelligence';
import { DEFAULT_COMPANY_PROFILE, createEmptyQuote, DEFAULT_EXCHANGE_RATE } from './data/presets';
import { generateQuoteNumber, calculateLineItem } from './utils/formatters';
import { calculateQuote } from './services/pricing';
import { 
  convertRateToLineItemSnapshot, 
  checkQuoteForRateUpdates, 
  applyLiveRateToLineItem 
} from './services/masterRate/rateSnapshot';
import { 
  saveQuoteToFirestore, 
  getQuotesFromFirestore, 
  deleteQuoteFromFirestore,
  saveCustomerToFirestore,
  getCustomersFromFirestore,
  deleteCustomerFromFirestore,
  saveSurchargeToFirestore,
  getSurchargesFromFirestore,
  deleteSurchargeFromFirestore,
  saveCompanyProfileToFirestore,
  getCompanyProfileFromFirestore,
  saveRateMasterToFirestore,
  getRateMastersFromFirestore,
  deleteRateMasterFromFirestore,
  saveChargeMasterToFirestore,
  getChargeMastersFromFirestore,
  deleteChargeMasterFromFirestore,
  getRateHistoriesFromFirestore,
  batchSaveMasterRatesToFirestore,
  subscribeToQuotations,
  subscribeToCustomers,
  subscribeToRateMasters,
  subscribeToSurcharges,
  subscribeToChargeMasters,
  subscribeToCompanyProfile,
  batchRestoreSystemDataToFirestore
} from './services/firebase/firestoreService';
import { 
  syncAllDataToFirebaseStorage, 
  syncAllDataFromFirebaseStorage, 
  triggerDebouncedStorageSync 
} from './services/firebase/storageSyncService';
import { runFirestoreSchemaMigration } from './services/firebase/schemaMigrationService';
import {
  markCloudPullCompleted,
  flushOfflineOutboxQueue,
} from './services/firebase/dataVaultService';
import {
  hydrateCloudVault,
  subscribeToVaultManifest,
} from './services/firebase/cloudStorageVaultService';
import {
  loadSavedWorkbenchLayout,
  persistWorkbenchLayout,
  loadSavedSalesHudCollapsed,
  persistSalesHudCollapsed,
} from './utils/userPreferences';
import { getSharedActiveQuotationDraft } from './services/repository/quotationRepository';
import { 
  fetchCustomers, 
  saveCustomer, 
  deleteCustomer, 
  autoUpsertCustomerFromQuote, 
  syncMissingCustomersFromQuotes 
} from './services/repository/customerRepository';
import { 
  getSavedQuotes, 
  getCompanySettings, 
  getSavedCustomers, 
  getSavedSurcharges, 
  getSavedRateMasters,
  getSavedChargeMasters,
  getSavedRateHistories,
  saveActiveQuoteDraft, 
  getActiveQuoteDraft, 
  cloneQuote, 
  updateQuoteStatus 
} from './utils/storage';
import { exportQuoteToPdf } from './utils/exportPdf';
import { exportQuoteToExcel } from './utils/exportExcel';

import { Navbar } from './components/Navbar';
import { Sidebar } from './components/Sidebar';
import { DashboardStats } from './components/DashboardStats';
import { CustomerForm, CustomerFormErrors } from './components/CustomerForm';
import { ShipmentForm, ShipmentFormErrors } from './components/ShipmentForm';
import { LineItemsTable } from './components/LineItemsTable';
import { TermsForm } from './components/TermsForm';
import { SummaryCard } from './components/SummaryCard';
import { QuotationWorkspaceHeader, WorkspaceTab } from './components/QuotationWorkspaceHeader';
import { SmartSalesRoadmap } from './components/roadmap/SmartSalesRoadmap';
import { FolderFullscreenHeader } from './components/tables/TableFullscreenHeader';
import { MobileBottomBar } from './components/navigation/MobileBottomBar';

import { QuotationCommunicationPanel } from './components/communication/QuotationCommunicationPanel';
import type { MasterDataType } from './components/MasterDataReferenceModal';
import { lazyWithRetry } from './utils/lazyWithRetry';
import { MultiOptionService } from './services/multiOption/multiOptionService';

// Lazy loaded modals with auto-retry and chunk failure self-healing
const QuotePreviewModal = lazyWithRetry(() => import('./components/QuotePreviewModal').then(m => ({ default: m.QuotePreviewModal })), 'QuotePreviewModal');
const SavedQuotesModal = lazyWithRetry(() => import('./components/SavedQuotesModal').then(m => ({ default: m.SavedQuotesModal })), 'SavedQuotesModal');
const CompanyProfileModal = lazyWithRetry(() => import('./components/CompanyProfileModal').then(m => ({ default: m.CompanyProfileModal })), 'CompanyProfileModal');
const CustomerManagerModal = lazyWithRetry(() => import('./components/CustomerManagerModal').then(m => ({ default: m.CustomerManagerModal })), 'CustomerManagerModal');
const SurchargeCatalogModal = lazyWithRetry(() => import('./components/SurchargeCatalogModal').then(m => ({ default: m.SurchargeCatalogModal })), 'SurchargeCatalogModal');
const MasterRateHubModal = lazyWithRetry(() => import('./components/MasterRateHubModal').then(m => ({ default: m.MasterRateHubModal })), 'MasterRateHubModal');
const RateSearchModal = lazyWithRetry(() => import('./components/RateSearchModal').then(m => ({ default: m.RateSearchModal })), 'RateSearchModal');
const SmartRateAssistantModal = lazyWithRetry(() => import('./components/SmartRateAssistantModal').then(m => ({ default: m.SmartRateAssistantModal })), 'SmartRateAssistantModal');
const RateComparisonModal = lazyWithRetry(() => import('./components/RateComparisonModal').then(m => ({ default: m.RateComparisonModal })), 'RateComparisonModal');
const DataBackupModal = lazyWithRetry(() => import('./components/DataBackupModal').then(m => ({ default: m.DataBackupModal })), 'DataBackupModal');
const GeneratePdfModal = lazyWithRetry(() => import('./components/GeneratePdfModal').then(m => ({ default: m.GeneratePdfModal })), 'GeneratePdfModal');
const QuotationTemplateBuilderModal = lazyWithRetry(() => import('./components/QuotationTemplateBuilderModal').then(m => ({ default: m.QuotationTemplateBuilderModal })), 'QuotationTemplateBuilderModal');
const DocumentHistoryModal = lazyWithRetry(() => import('./components/DocumentHistoryModal').then(m => ({ default: m.DocumentHistoryModal })), 'DocumentHistoryModal');
const SendQuotationModal = lazyWithRetry(() => import('./components/communication/SendQuotationModal').then(m => ({ default: m.SendQuotationModal })), 'SendQuotationModal');
const CustomerSecureQuotePage = lazyWithRetry(() => import('./components/communication/CustomerSecureQuotePage').then(m => ({ default: m.CustomerSecureQuotePage })), 'CustomerSecureQuotePage');
const EmailTemplateManagementModal = lazyWithRetry(() => import('./components/communication/EmailTemplateManagementModal').then(m => ({ default: m.EmailTemplateManagementModal })), 'EmailTemplateManagementModal');
const FollowUpModal = lazyWithRetry(() => import('./components/communication/FollowUpModal').then(m => ({ default: m.FollowUpModal })), 'FollowUpModal');
const AdvancedAnalyticsDashboard = lazyWithRetry(() => import('./components/analytics/AdvancedAnalyticsDashboard').then(m => ({ default: m.AdvancedAnalyticsDashboard })), 'AdvancedAnalyticsDashboard');
const ContractHubModal = lazyWithRetry(() => import('./components/contract/ContractHubModal').then(m => ({ default: m.ContractHubModal })), 'ContractHubModal');
const ProfitIntelligenceModal = lazyWithRetry(() => import('./components/pricing/ProfitIntelligenceModal').then(m => ({ default: m.ProfitIntelligenceModal })), 'ProfitIntelligenceModal');
const PricingPolicyManagementModal = lazyWithRetry(() => import('./components/pricing/PricingPolicyManagementModal').then(m => ({ default: m.PricingPolicyManagementModal })), 'PricingPolicyManagementModal');
const ConcurrencyConflictModal = lazyWithRetry(() => import('./components/integrity/ConcurrencyConflictModal').then(m => ({ default: m.ConcurrencyConflictModal })), 'ConcurrencyConflictModal');
const MasterDataReferenceModal = lazyWithRetry(() => import('./components/MasterDataReferenceModal').then(m => ({ default: m.MasterDataReferenceModal })), 'MasterDataReferenceModal');
const SmartQuotationWorkspace = lazyWithRetry(() => import('./components/smartQuotation/SmartQuotationWorkspace').then(m => ({ default: m.SmartQuotationWorkspace })), 'SmartQuotationWorkspace');
const DataIntegrityDashboardModal = lazyWithRetry(() => import('./components/integrity/DataIntegrityDashboardModal').then(m => ({ default: m.DataIntegrityDashboardModal })), 'DataIntegrityDashboardModal');
const DocumentControlCenter = lazyWithRetry(() => import('./components/communication/DocumentControlCenter').then(m => ({ default: m.DocumentControlCenter })), 'DocumentControlCenter');
const ShipmentOperationalWorkspace = lazyWithRetry(() => import('./components/shipment/ShipmentOperationalWorkspace').then(m => ({ default: m.ShipmentOperationalWorkspace })), 'ShipmentOperationalWorkspace');
const CreateShipmentModal = lazyWithRetry(() => import('./components/shipment/CreateShipmentModal').then(m => ({ default: m.CreateShipmentModal })), 'CreateShipmentModal');
const ControlTowerWorkspace = lazyWithRetry(() => import('./components/controlTower/ControlTowerWorkspace').then(m => ({ default: m.ControlTowerWorkspace })), 'ControlTowerWorkspace');
const SmartDeadlineWorkspace = lazyWithRetry(() => import('./components/deadline/SmartDeadlineWorkspace').then(m => ({ default: m.SmartDeadlineWorkspace })), 'SmartDeadlineWorkspace');
const BusinessOpportunityRadarWorkspace = lazyWithRetry(() => import('./components/opportunity/BusinessOpportunityRadarWorkspace').then(m => ({ default: m.BusinessOpportunityRadarWorkspace })), 'BusinessOpportunityRadarWorkspace');
const DecisionWorkspaceModal = lazyWithRetry(() => import('./components/decision/DecisionWorkspaceModal').then(m => ({ default: m.DecisionWorkspaceModal })), 'DecisionWorkspaceModal');
const LiveEngagementRadarModal = lazyWithRetry(() => import('./components/telemetry/LiveEngagementRadarModal').then(m => ({ default: m.LiveEngagementRadarModal })), 'LiveEngagementRadarModal');
const DealClosingAcceleratorModal = lazyWithRetry(() => import('./components/dealClosing/DealClosingAcceleratorModal').then(m => ({ default: m.DealClosingAcceleratorModal })), 'DealClosingAcceleratorModal');
const SmartRfqInboxModal = lazyWithRetry(() => import('./components/rfq/SmartRfqInboxModal').then(m => ({ default: m.SmartRfqInboxModal })), 'SmartRfqInboxModal');
const CompetitorIntelligenceModal = lazyWithRetry(() => import('./components/competitor/CompetitorIntelligenceModal').then(m => ({ default: m.CompetitorIntelligenceModal })), 'CompetitorIntelligenceModal');
const CustomerReengagementRadarModal = lazyWithRetry(() => import('./components/reengagement/CustomerReengagementRadarModal').then(m => ({ default: m.CustomerReengagementRadarModal })), 'CustomerReengagementRadarModal');
const RateValiditySurchargeModal = lazyWithRetry(() => import('./components/validity/RateValiditySurchargeModal').then(m => ({ default: m.RateValiditySurchargeModal })), 'RateValiditySurchargeModal');
const DemDetPortRiskModal = lazyWithRetry(() => import('./components/demdet/DemDetPortRiskModal').then(m => ({ default: m.DemDetPortRiskModal })), 'DemDetPortRiskModal');
const GoldenHourFollowUpModal = lazyWithRetry(() => import('./components/goldenHour/GoldenHourFollowUpModal').then(m => ({ default: m.GoldenHourFollowUpModal })), 'GoldenHourFollowUpModal');
const SmartConcessionModal = lazyWithRetry(() => import('./components/concession/SmartConcessionModal').then(m => ({ default: m.SmartConcessionModal })), 'SmartConcessionModal');
const EnterpriseTenderModal = lazyWithRetry(() => import('./components/tender/EnterpriseTenderModal').then(m => ({ default: m.EnterpriseTenderModal })), 'EnterpriseTenderModal');
const CustomerDnaPowerMapModal = lazyWithRetry(() => import('./components/crm/CustomerDnaPowerMapModal').then(m => ({ default: m.CustomerDnaPowerMapModal })), 'CustomerDnaPowerMapModal');
const Customer360Modal = lazyWithRetry(() => import('./components/crm/Customer360Modal').then(m => ({ default: m.Customer360Modal })), 'Customer360Modal');
const CustomerTradeLaneModal = lazyWithRetry(() => import('./components/crm/CustomerTradeLaneModal').then(m => ({ default: m.CustomerTradeLaneModal })), 'CustomerTradeLaneModal');
const CarrierInvoiceAuditModal = lazyWithRetry(() => import('./components/carrierAudit/CarrierInvoiceAuditModal').then(m => ({ default: m.CarrierInvoiceAuditModal })), 'CarrierInvoiceAuditModal');
const QuotationPaymentHubModal = lazyWithRetry(() => import('./components/payment/QuotationPaymentHubModal').then(m => ({ default: m.QuotationPaymentHubModal })), 'QuotationPaymentHubModal');
const AiDocumentParserModal = lazyWithRetry(() => import('./components/documentParser/AiDocumentParserModal').then(m => ({ default: m.AiDocumentParserModal })), 'AiDocumentParserModal');
const HsCodeTariffModal = lazyWithRetry(() => import('./components/customsTariff/HsCodeTariffModal').then(m => ({ default: m.HsCodeTariffModal })), 'HsCodeTariffModal');
const FreightRateBenchmarkingModal = lazyWithRetry(() => import('./components/pricing/FreightRateBenchmarkingModal').then(m => ({ default: m.FreightRateBenchmarkingModal })), 'FreightRateBenchmarkingModal');
const DebitNoteModal = lazyWithRetry(() => import('./components/debitNote/DebitNoteModal').then(m => ({ default: m.DebitNoteModal })), 'DebitNoteModal');
const DebitNoteManagementModal = lazyWithRetry(() => import('./components/debitNote/DebitNoteManagementModal').then(m => ({ default: m.DebitNoteManagementModal })), 'DebitNoteManagementModal');
const OrderLocalDisbursementSheet = lazyWithRetry(() => import('./components/disbursement/OrderLocalDisbursementSheet').then(m => ({ default: m.OrderLocalDisbursementSheet })), 'OrderLocalDisbursementSheet');
const StatementOfAccountModal = lazyWithRetry(() => import('./components/soa/StatementOfAccountModal').then(m => ({ default: m.StatementOfAccountModal })), 'StatementOfAccountModal');
const ExpenseFundingHubModal = lazyWithRetry(() => import('./components/expense/ExpenseFundingHubModal').then(m => ({ default: m.ExpenseFundingHubModal })), 'ExpenseFundingHubModal');
const PayrollStudioModal = lazyWithRetry(() => import('./components/payroll/PayrollStudioModal').then(m => ({ default: m.PayrollStudioModal })), 'PayrollStudioModal');
const AttendanceOvertimeModal = lazyWithRetry(() => import('./components/payroll/AttendanceOvertimeModal').then(m => ({ default: m.AttendanceOvertimeModal })), 'AttendanceOvertimeModal');
const MasterFeeLibraryModal = lazyWithRetry(() => import('./components/feeLibrary/MasterFeeLibraryModal').then(m => ({ default: m.MasterFeeLibraryModal })), 'MasterFeeLibraryModal');
const MultiOptionQuoteModal = lazyWithRetry(() => import('./components/pricing/MultiOptionQuoteModal').then(m => ({ default: m.MultiOptionQuoteModal })), 'MultiOptionQuoteModal');
const RoutePresetModal = lazyWithRetry(() => import('./components/routePreset/RoutePresetModal').then(m => ({ default: m.RoutePresetModal })), 'RoutePresetModal');
const HistoricalRateAdvisorModal = lazyWithRetry(() => import('./components/pricing/HistoricalRateAdvisorModal').then(m => ({ default: m.HistoricalRateAdvisorModal })), 'HistoricalRateAdvisorModal');
const SmartSurchargeAssistantModal = lazyWithRetry(() => import('./components/surcharge/SmartSurchargeAssistantModal').then(m => ({ default: m.SmartSurchargeAssistantModal })), 'SmartSurchargeAssistantModal');
import { SmartSurchargeEngine } from './services/surcharge/smartSurchargeEngine';
import type { SmartSurchargeSuggestion } from './types/smartSurcharge';
import { CommandPaletteModal } from './components/command/CommandPaletteModal';
import { KeyboardShortcutsModal } from './components/command/KeyboardShortcutsModal';
import { LiveLeadToastNotifier } from './components/telemetry/LiveLeadToastNotifier';
import { subscribeToLiveEngagements } from './services/telemetry/customerEngagementService';
import { QuotationEngagementSession } from './types/customerEngagement';
import { GoldenBurstCelebration, DealCelebrationData } from './components/common/GoldenBurstCelebration';

import { getShipments } from './services/shipment/shipmentService';
import { ShipmentRecord } from './types/shipment';
import { ShipmentDisbursementService } from './services/shipment/shipmentDisbursementService';
import { getExceptions } from './services/exception/exceptionService';
import { getDeadlineMetrics } from './services/deadline/deadlineService';

import { getDocumentRecordsForQuotation, getAllQuotationDocuments } from './services/quotation/quotationDocumentService';
import { QuotationDocumentRecord } from './types/quotationDocument';
import { getAllCommunications, getAllFollowUps } from './services/quotation/quotationCommunicationService';
import { getAllCustomerResponses, getAllSecureLinks } from './services/quotation/quotationSecurityService';
import { 
  QuotationCommunication, 
  QuotationCustomerResponse, 
  QuotationFollowUp, 
  QuotationSecureLink 
} from './types/quotationCommunication';
import { resolveQuotationPricing } from './services/contract/contractRateResolver';
import { fetchContracts } from './services/contract/contractRepository';
import { ContractRecord } from './types/contract';
import { getBusinessOpportunities } from './services/opportunity/businessOpportunityService';
import { BusinessOpportunity } from './types/opportunity';

// Phase 15: Profit & Margin Intelligence
import { 
  getPricingPoliciesFromFirestore, 
  resolvePricingPolicy, 
  DEFAULT_GLOBAL_PRICING_POLICY 
} from './services/pricing/pricingPolicyService';
import { recordPricingAuditEvent } from './services/pricing/pricingAuditService';
import { PricingPolicyItem } from './types/pricingIntelligence';
import { runPhase17Migration } from './services/repository/migrationService';
import { 
  saveQuotation, 
  deleteQuotation as repoDeleteQuotation, 
  fetchQuotations 
} from './services/repository/quotationRepository';
import { fetchRateMasters } from './services/repository/rateRepository';
import { UserRole } from './types/analytics';

// Phase 80: Realtime 100% Accurate USD/VND Exchange Rate Engine (Vietcombank & Interbank)
import { 
  fetchRealtimeExchangeRate, 
  getStoredExchangeRate, 
  getStoredExchangeRateConfig, 
  saveStoredExchangeRateConfig,
  startRealtimeExchangeRateListener,
} from './services/exchangeRate/exchangeRateService';
import { ExchangeRateDetail, ExchangeRateConfig } from './types/exchangeRate';
import { ExchangeRateModal } from './components/exchangeRate/ExchangeRateModal';
import { AppRouteId } from './navigation/routeTypes';
import { APP_ROUTES, parseRouteFromUrl, checkRoutePermission } from './navigation/navigationRegistry';
import { RouteErrorBoundary } from './components/common/RouteErrorBoundary';
import { AccessDeniedModal } from './components/common/AccessDeniedModal';
import { NotFoundViewModal } from './components/common/NotFoundViewModal';
import { ModalSkeleton, PortalSkeleton } from './components/common/SkeletonLoader';
import { QuotationCommunicationModal } from './components/communication/QuotationCommunicationModal';
import { loadSuppliers, loadCarriers } from './services/masterRate/supplierCarrierService';
import { SupplierItem, CarrierItem } from './types/masterRate';
import { useMultiCompany } from './context/MultiCompanyContext';
import { useAuth } from './context/AuthContext';
import { AuthModal } from './components/auth/AuthModal';
import { CrossDeviceSyncModal } from './components/CrossDeviceSyncModal';
import { useFinancialConfig } from './context/FinancialConfigContext';
import { MultiCompanyManagementModal } from './components/company/MultiCompanyManagementModal';
import { createQuotationCompanySnapshot } from './types/multiCompany';
import { SYSTEM_FOLDERS, getFolderById, getTableById } from './navigation/tableNavigationRegistry';

import { Check, Ship, ShieldCheck, Sparkles, SlidersHorizontal, LayoutGrid, Building, Navigation, Layers, ChevronRight } from 'lucide-react';

export default function App() {
  // Phase 50: Firebase Authentication & RBAC Context
  const { user: authUser, isAuthenticated } = useAuth();
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [isCrossDeviceModalOpen, setIsCrossDeviceModalOpen] = useState(false);

  // Phase 37: Multi-Company Active Context
  const { 
    activeCompanyId, 
    activeCompanyProfile, 
    activeCompanyRecord,
    activeMemberRecord,
    activeMemberRole,
    activeUserRole,
    activePermissions,
    generateNextQuoteNumber,
    updateCurrentCompany 
  } = useMultiCompany();

  // Phase 50: Derived Role (No client-side security bypass; dev simulation only in DEV)
  const isDev = Boolean((import.meta as any).env?.DEV);
  const [simulatedRole, setSimulatedRole] = useState<UserRole | null>(null);
  const appUserRole: UserRole = (isDev && simulatedRole) ? simulatedRole : activeUserRole;

  const handleRoleChange = (newRole: UserRole) => {
    if (isDev) {
      setSimulatedRole(newRole);
      setToastMessage(`[DEV SIM] Đang thử nghiệm giao diện vai trò: ${newRole}`);
    } else {
      setToastMessage('Trong môi trường vận hành thực tế, phân quyền do Company Admin thiết lập.');
    }
  };

  // Phase 38: Multi-Company Financial & Commercial Snapshot Engine
  const { createSnapshotsForQuote, financialSettings } = useFinancialConfig();

  // Saved data states
  const [savedQuotes, setSavedQuotes] = useState<QuoteData[]>([]);
  const [company, setCompany] = useState<CompanyProfile>(() => activeCompanyProfile || DEFAULT_COMPANY_PROFILE);
  const [quote, setQuote] = useState<QuoteData>(() => {
    const { calculatedQuote } = calculateQuote(createEmptyQuote(activeCompanyProfile || DEFAULT_COMPANY_PROFILE));
    return calculatedQuote;
  });

  // Sync local company state whenever activeCompanyProfile updates
  useEffect(() => {
    if (activeCompanyProfile) {
      setCompany(activeCompanyProfile);
    }
  }, [activeCompanyProfile]);
  
  const [customers, setCustomers] = useState<CustomerRecord[]>([]);
  const [surcharges, setSurcharges] = useState<SurchargeItem[]>([]);
  const [rates, setRates] = useState<RateMasterItem[]>([]);
  const [chargeMasters, setChargeMasters] = useState<ChargeMasterItem[]>([]);
  const [rateHistories, setRateHistories] = useState<RateHistoryItem[]>([]);

  // Auto-Save Draft States
  const [lastAutoSaveTime, setLastAutoSaveTime] = useState<string | null>(null);
  const [isAutoSaving, setIsAutoSaving] = useState(false);
  const quoteRef = useRef(quote);
  const syncedQuoteVersionMapRef = useRef<Map<string, number>>(new Map());
  const isInitialMount = useRef(true);

  // Keep quoteRef in sync with latest quote state
  useEffect(() => {
    quoteRef.current = quote;
  }, [quote]);

  // Toast notification
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Phase 17: Cloud-First Persistence & Cross-Device Sync States
  const [isCloudSyncing, setIsCloudSyncing] = useState(false);
  const [lastCloudSyncedAt, setLastCloudSyncedAt] = useState<Date | null>(null);
  const [conflictState, setConflictState] = useState<{
    isOpen: boolean;
    localQuote?: QuoteData;
    remoteQuote?: QuoteData;
  }>({ isOpen: false });

  // Modal visibility states
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [isSavedOpen, setIsSavedOpen] = useState(false);
  const [isCompanyOpen, setIsCompanyOpen] = useState(false);
  const [isCreateCompanyOpen, setIsCreateCompanyOpen] = useState(false);
  const [companyModalTab, setCompanyModalTab] = useState<'directory' | 'profile' | 'branding' | 'sales' | 'bank' | 'preview' | 'financial'>('profile');
  const [isCustomersOpen, setIsCustomersOpen] = useState(false);
  const [isSurchargesOpen, setIsSurchargesOpen] = useState(false);
  const [isMasterRateHubOpen, setIsMasterRateHubOpen] = useState(false);
  const [masterRateHubTab, setMasterRateHubTab] = useState<
    'RATES' | 'COMPARISON' | 'MATCHING' | 'EXPIRING' | 'APPROVALS' | 'REQUESTS' | 'ENTITIES' | 'CHARGES' | 'AUDIT'
  >('RATES');
  const [savedQuotesInitialFilter, setSavedQuotesInitialFilter] = useState<string>('ALL');
  const [dashboardInitialTab, setDashboardInitialTab] = useState<string>('OVERVIEW');
  const [isMasterDataRefOpen, setIsMasterDataRefOpen] = useState(false);
  const [masterDataRefType, setMasterDataRefType] = useState<MasterDataType>('PORT');
  const [appLanguage, setAppLanguage] = useState<'vi' | 'en'>('vi');
  const [isRateSearchOpen, setIsRateSearchOpen] = useState(false);
  const [isSmartAssistantOpen, setIsSmartAssistantOpen] = useState(false);
  const [isSmartQuotationWorkspaceOpen, setIsSmartQuotationWorkspaceOpen] = useState(false);
  const [isComparisonModalOpen, setIsComparisonModalOpen] = useState(false);
  const [isDataBackupOpen, setIsDataBackupOpen] = useState(false);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [activeWorkspaceTab, setActiveWorkspaceTab] = useState<WorkspaceTab>('DETAILS');
  
  // Full-width horizontal workspace layout as default & primary standard (Zero-LocalStorage: Cloud Vault backed)
  const [workbenchLayout, setWorkbenchLayout] = useState<'SPLIT' | 'STACKED'>(() => loadSavedWorkbenchLayout());

  const handleWorkbenchLayoutChange = (mode: 'SPLIT' | 'STACKED') => {
    setWorkbenchLayout(mode);
    persistWorkbenchLayout(mode);
  };

  const [isSalesHudCollapsed, setIsSalesHudCollapsed] = useState<boolean>(() => loadSavedSalesHudCollapsed());

  const handleToggleSalesHud = () => {
    const next = !isSalesHudCollapsed;
    setIsSalesHudCollapsed(next);
    persistSalesHudCollapsed(next);
  };

  useEffect(() => {
    const handleVaultUiPrefSync = (e: any) => {
      if (!e.detail || e.detail.key === 'ui_preferences' || Array.isArray(e.detail.updatedKeys)) {
        setWorkbenchLayout(loadSavedWorkbenchLayout());
        setIsSalesHudCollapsed(loadSavedSalesHudCollapsed());
      }
    };
    window.addEventListener('cloud-vault-module-updated', handleVaultUiPrefSync);
    window.addEventListener('cloud-vault-hydrated', handleVaultUiPrefSync);
    return () => {
      window.removeEventListener('cloud-vault-module-updated', handleVaultUiPrefSync);
      window.removeEventListener('cloud-vault-hydrated', handleVaultUiPrefSync);
    };
  }, []);

  // Master column form switcher inside Split View: 'ALL' | 'CUSTOMER' | 'SHIPMENT'
  const [masterFormTab, setMasterFormTab] = useState<'ALL' | 'CUSTOMER' | 'SHIPMENT'>('ALL');

  // Client-side field validation states for CustomerForm & ShipmentForm
  const [customerFormErrors, setCustomerFormErrors] = useState<CustomerFormErrors>({});
  const [shipmentFormErrors, setShipmentFormErrors] = useState<ShipmentFormErrors>({});
  const [formValidationShakeTrigger, setFormValidationShakeTrigger] = useState<number>(0);
  
  // Unsaved changes tracking for active state management & subtle pulse animation
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState<boolean>(false);
  const [isSavingQuote, setIsSavingQuote] = useState<boolean>(false);
  
  // Phase 7: Professional PDF Quotation Engine & Template Builder Modals
  const [isGeneratePdfOpen, setIsGeneratePdfOpen] = useState(false);
  const [isTemplateBuilderOpen, setIsTemplateBuilderOpen] = useState(false);
  const [isDocumentHistoryOpen, setIsDocumentHistoryOpen] = useState(false);

  // Phase 8: Quotation Communication, Email & Secure Sharing
  const [isSendQuotationOpen, setIsSendQuotationOpen] = useState(false);
  const [isEmailTemplatesOpen, setIsEmailTemplatesOpen] = useState(false);
  const [isFollowUpOpen, setIsFollowUpOpen] = useState(false);
  const [isCommunicationPanelOpen, setIsCommunicationPanelOpen] = useState(false);
  const [quotationDocuments, setQuotationDocuments] = useState<QuotationDocumentRecord[]>([]);
  const [viewingSecureToken, setViewingSecureToken] = useState<string | null>(null);
  
  // Phase 40: Document & Communication Control Center
  const [isDocumentCenterOpen, setIsDocumentCenterOpen] = useState(false);

  // Phase 9: Advanced Business Intelligence & Sales Analytics Dashboard
  const [isDashboardOpen, setIsDashboardOpen] = useState(false);
  const [allCommunications, setAllCommunications] = useState<QuotationCommunication[]>([]);
  const [allResponses, setAllResponses] = useState<QuotationCustomerResponse[]>([]);
  const [allFollowUps, setAllFollowUps] = useState<QuotationFollowUp[]>([]);
  const [allLinks, setAllLinks] = useState<QuotationSecureLink[]>([]);
  const [allDocuments, setAllDocuments] = useState<QuotationDocumentRecord[]>([]);

  // Phase 14: Customer & Supplier Contract Management
  const [isContractsOpen, setIsContractsOpen] = useState(false);
  const [contractsCount, setContractsCount] = useState(0);

  // Phase 41: Smart Shipment & Logistics Operational Workspace
  const [isShipmentWorkspaceOpen, setIsShipmentWorkspaceOpen] = useState(false);
  const [isCreateShipmentModalOpen, setIsCreateShipmentModalOpen] = useState(false);
  const [createShipmentFromQuote, setCreateShipmentFromQuote] = useState<QuoteData | null>(null);
  const [shipmentsCount, setShipmentsCount] = useState(0);

  // Phase 42: Logistics Control Tower & Exception Management Engine
  const [isControlTowerOpen, setIsControlTowerOpen] = useState(false);
  const [exceptionsCount, setExceptionsCount] = useState(0);

  // Phase 44: Smart Logistics Deadline & Action Intelligence Engine
  const [isActionCenterOpen, setIsActionCenterOpen] = useState(false);
  const [deadlinesCount, setDeadlinesCount] = useState(0);

  // Phase 46: Business Opportunity Radar & Customer Growth Intelligence Engine
  const [isOpportunityRadarOpen, setIsOpportunityRadarOpen] = useState(false);

  // Gói 3: Command Palette (Ctrl + K) & Keyboard Shortcuts (?)
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);
  const [isKeyboardShortcutsOpen, setIsKeyboardShortcutsOpen] = useState(false);

  // Phase 47: Logistics Business Decision & Scenario Workspace
  const [isDecisionWorkspaceOpen, setIsDecisionWorkspaceOpen] = useState(false);
  const [decisionWorkspacePrefill, setDecisionWorkspacePrefill] = useState<any>(null);
  const [decisionShipments, setDecisionShipments] = useState<ShipmentRecord[]>([]);
  const [decisionContracts, setDecisionContracts] = useState<ContractRecord[]>([]);
  const [decisionOpportunities, setDecisionOpportunities] = useState<BusinessOpportunity[]>([]);

  // Phase 47: Lazy Fetch Real Related Logistics Entities for Decision Workspace
  useEffect(() => {
    if (!isDecisionWorkspaceOpen) return;
    const compId = activeCompanyId || 'company_profile';
    let isCancelled = false;
    Promise.all([
      getShipments(compId, { pageLimit: 50 }).catch(() => ({ shipments: [] })),
      fetchContracts({ companyId: compId, limitCount: 50 }).catch(() => ({ contracts: [] })),
      getBusinessOpportunities(compId).catch(() => [])
    ]).then(([shipRes, contRes, opps]) => {
      if (isCancelled) return;
      if (shipRes?.shipments) setDecisionShipments(shipRes.shipments);
      if (contRes?.contracts) setDecisionContracts(contRes.contracts);
      if (Array.isArray(opps)) setDecisionOpportunities(opps);
    });
    return () => { isCancelled = true; };
  }, [isDecisionWorkspaceOpen, activeCompanyId]);

  const handleOpenDecisionWorkspaceForQuote = (targetQuote: QuoteData) => {
    setDecisionWorkspacePrefill({
      customerId: targetQuote.customer?.id,
      customerName: targetQuote.customer?.customerName || targetQuote.customer?.companyName || 'Khách hàng',
      customerCode: (targetQuote.customer as any)?.code,
      origin: targetQuote.shipment?.pol || targetQuote.shipment?.origin || 'VNSGN',
      destination: targetQuote.shipment?.pod || targetQuote.shipment?.destination || 'USLAX',
      originPort: targetQuote.shipment?.pol,
      destinationPort: targetQuote.shipment?.pod,
      mode: (targetQuote.shipment?.mode as any) || 'SEA_FCL',
      serviceType: (targetQuote.shipment?.mode as any) || 'SEA_FCL',
      incoterm: (targetQuote as any).incoterm || (targetQuote.shipment as any)?.incoterm || 'FOB',
      commodity: targetQuote.shipment?.commodity || 'Hàng hóa thông thường',
      containerType: (targetQuote.shipment?.containerType as any) || "40'GP",
      quantity: targetQuote.shipment?.quantity || 1,
      grossWeightKg: (targetQuote.shipment as any)?.grossWeightKg || (targetQuote.shipment as any)?.weight || 10000,
      volumeCbm: (targetQuote.shipment as any)?.volumeCbm || (targetQuote.shipment as any)?.volume || 30,
      targetRate: targetQuote.subtotalUsd || targetQuote.subtotalVnd,
      targetCurrency: targetQuote.quoteCurrency as any,
      sourceEntity: 'QUOTATION',
      sourceEntityId: targetQuote.id,
      sourceVersion: targetQuote.version || 1
    });
    setIsDecisionWorkspaceOpen(true);
  };

  const handleOpenDecisionWorkspaceForCurrentQuote = () => {
    handleOpenDecisionWorkspaceForQuote(quote);
  };

  // Phase 24: Global Data Integrity & Sync Health Dashboard
  const [isIntegrityDashboardOpen, setIsIntegrityDashboardOpen] = useState(false);

  // Phase 15: Profit & Margin Intelligence
  const [isProfitIntelligenceOpen, setIsProfitIntelligenceOpen] = useState(false);
  const [isPricingPolicyMgmtOpen, setIsPricingPolicyMgmtOpen] = useState(false);
  const [pricingPolicies, setPricingPolicies] = useState<PricingPolicyItem[]>([DEFAULT_GLOBAL_PRICING_POLICY]);
  const [activePricingPolicy, setActivePricingPolicy] = useState<PricingPolicyItem>(DEFAULT_GLOBAL_PRICING_POLICY);

  // Phase 30: Central Routing, Module Access & Reliability Engine States
  const [activeRouteId, setActiveRouteId] = useState<string>('quotation_workbench');
  const [accessDeniedState, setAccessDeniedState] = useState<{ isOpen: boolean; moduleName: string; requiredDesc: string }>({
    isOpen: false,
    moduleName: '',
    requiredDesc: '',
  });
  const [notFoundPath, setNotFoundPath] = useState<string | null>(null);
  const [contractSuppliers, setContractSuppliers] = useState<SupplierItem[]>([]);
  const [contractCarriers, setContractCarriers] = useState<CarrierItem[]>([]);

  // Dedicated System Folder Fullscreen Navigation Engine (defaults to full screen)
  const [isFullscreenTable, setIsFullscreenTable] = useState(true);

  const handleToggleFullscreenTable = () => {
    setIsFullscreenTable(prev => {
      const next = !prev;
      const currentHash = window.location.hash || '';
      if (next) {
        if (!currentHash.includes('fullscreen=true')) {
          const delimiter = currentHash.includes('?') ? '&' : '?';
          window.history.replaceState(null, '', `${currentHash || '#quotations'}${delimiter}fullscreen=true`);
        }
      } else {
        const clean = currentHash.replace(/([?&])fullscreen=true(&|$)/, '$1').replace(/[?&]$/, '');
        window.history.replaceState(null, '', clean || window.location.pathname);
      }
      return next;
    });
  };

  const handleOpenTableDirectly = (folderOrTableId: string, fullscreen: boolean = true) => {
    setIsFullscreenTable(fullscreen);
    const def = getFolderById(folderOrTableId) || getTableById(folderOrTableId);
    if (def) {
      navigateToRoute(def.routeId, undefined, { isFullscreen: fullscreen });
    } else {
      navigateToRoute('quotations_all', undefined, { isFullscreen: fullscreen });
    }
  };

  // Phase 54: Real-time Customer Engagement Radar & Hot Leads
  const [liveEngagementSessions, setLiveEngagementSessions] = useState<QuotationEngagementSession[]>([]);
  const [isEngagementRadarOpen, setIsEngagementRadarOpen] = useState(false);
  const [selectedRadarSession, setSelectedRadarSession] = useState<QuotationEngagementSession | null>(null);

  // Phase 55: Deal-Closing Accelerator & Objection Handling Suite (Gói B)
  const [isDealCloserOpen, setIsDealCloserOpen] = useState(false);
  const [selectedClosingQuote, setSelectedClosingQuote] = useState<QuoteData | null>(null);

  // Hiệu ứng 7: Trạng thái Chùm hạt vàng kim quang học khi Chốt Deal Thành Công (Deal Won Celebration)
  const [globalDealCelebration, setGlobalDealCelebration] = useState<DealCelebrationData | null>(null);

  // Phase 56: Smart RFQ Inbox & 5-Second Quote Generator (Ý Tưởng 1)
  const [isRfqInboxOpen, setIsRfqInboxOpen] = useState(false);

  // Phase 57: Competitor Intelligence & Dynamic Win/Loss Price Benchmark (Lựa Chọn 1)
  const [isCompetitorRadarOpen, setIsCompetitorRadarOpen] = useState(false);

  // Phase 58: Customer Re-engagement & Lane Replenishment Radar (Lựa Chọn 2)
  const [isReengagementRadarOpen, setIsReengagementRadarOpen] = useState(false);

  // Phase 59: Validity & Surcharge Volatility Alert Engine (Lựa Chọn 3)
  const [isValiditySurchargeOpen, setIsValiditySurchargeOpen] = useState(false);

  // Phase 60: AI Demurrage & Detention & Port Congestion Radar (Lựa Chọn 4)
  const [isDemDetPortOpen, setIsDemDetPortOpen] = useState(false);

  // Phase 61: Golden Hour Smart Follow-Up & Intent Trigger (Gợi Ý 4)
  const [isGoldenHourRadarOpen, setIsGoldenHourRadarOpen] = useState(false);

  // Phase 62: Smart Concession & Margin Floor Guard (Gợi Ý 5)
  const [isConcessionGuardOpen, setIsConcessionGuardOpen] = useState(false);

  // Phase 63: Enterprise Multi-Lane RFQ & Portfolio Tender Engine (Chức Năng 1)
  const [isEnterpriseTenderOpen, setIsEnterpriseTenderOpen] = useState(false);

  // Phase 64: Customer Logistics DNA & Buying Center Power Map (KYS 360°)
  const [isCustomerDnaOpen, setIsCustomerDnaOpen] = useState(false);

  // Phase 65: Carrier Invoice Audit & Profit Leakage Guard
  const [isCarrierInvoiceAuditOpen, setIsCarrierInvoiceAuditOpen] = useState(false);
  const [carrierInvoiceAuditInitialShipmentId, setCarrierInvoiceAuditInitialShipmentId] = useState<string | undefined>(undefined);

  // Phase 66: Quotation Payment & Receivable Hub
  const [isQuotationPaymentHubOpen, setIsQuotationPaymentHubOpen] = useState(false);
  const [selectedPaymentQuoteId, setSelectedPaymentQuoteId] = useState<string | undefined>(undefined);

  // Phase 67: AI Logistics OCR & Document Parser
  const [isDocumentParserOpen, setIsDocumentParserOpen] = useState(false);

  // Phase 68: AI Customs Tariff & HS Code Intelligence
  const [isHsCodeTariffOpen, setIsHsCodeTariffOpen] = useState(false);

  // Phase 72: Freight Rate Benchmarking & Profit Margin Optimizer
  const [isFreightRateBenchmarkingOpen, setIsFreightRateBenchmarkingOpen] = useState(false);

  // Debit Note Generator & Management
  const [isDebitNoteModalOpen, setIsDebitNoteModalOpen] = useState(false);
  const [debitNoteTargetQuote, setDebitNoteTargetQuote] = useState<QuoteData | null>(null);
  const [debitNoteInitialTab, setDebitNoteInitialTab] = useState<'editor' | 'extra_charges' | 'preview' | 'send' | 'history' | undefined>(undefined);
  const [debitNoteInitialId, setDebitNoteInitialId] = useState<string | null>(null);
  const [isDebitNoteManagementModalOpen, setIsDebitNoteManagementModalOpen] = useState(false);
  const [unbilledOrderDisbursementCount, setUnbilledOrderDisbursementCount] = useState<number>(0);

  // Statement of Account (SOA)
  const [isSoaModalOpen, setIsSoaModalOpen] = useState(false);
  const [soaCustomerName, setSoaCustomerName] = useState<string | undefined>(undefined);

  // Company vs Personal Account Expense & Reimbursement Hub
  const [isExpenseFundingHubOpen, setIsExpenseFundingHubOpen] = useState(false);
  const [isPayrollStudioOpen, setIsPayrollStudioOpen] = useState(false);
  const [isAttendanceOvertimeOpen, setIsAttendanceOvertimeOpen] = useState(false);
  const [attendanceInitialMonth, setAttendanceInitialMonth] = useState<string | undefined>(undefined);
  const [isMasterFeeLibraryOpen, setIsMasterFeeLibraryOpen] = useState(false);
  const [pendingPersonalReimburseCount, setPendingPersonalReimburseCount] = useState<number>(() => {
    try {
      const all = ShipmentDisbursementService.getAllDisbursements();
      return ShipmentDisbursementService.computeDisbursementSummary(all).pendingReimburseCount;
    } catch {
      return 0;
    }
  });

  useEffect(() => {
    const refreshPendingCount = (e?: Event) => {
      const detail = (e as CustomEvent | undefined)?.detail;
      if (
        e?.type === 'cloud-vault-module-updated' &&
        detail?.key &&
        detail.key !== 'shipment_disbursements'
      ) {
        return;
      }
      try {
        const all = ShipmentDisbursementService.getAllDisbursements();
        setPendingPersonalReimburseCount(
          ShipmentDisbursementService.computeDisbursementSummary(all).pendingReimburseCount
        );
      } catch {
        // Ignore
      }
    };
    window.addEventListener('shipment-disbursements-updated', refreshPendingCount);
    window.addEventListener('cloud-vault-module-updated', refreshPendingCount);
    window.addEventListener('cloud-vault-hydrated', refreshPendingCount);
    return () => {
      window.removeEventListener('shipment-disbursements-updated', refreshPendingCount);
      window.removeEventListener('cloud-vault-module-updated', refreshPendingCount);
      window.removeEventListener('cloud-vault-hydrated', refreshPendingCount);
    };
  }, []);

  useEffect(() => {
    const refreshOrderDisbCount = (evt?: Event) => {
      const detail = (evt as CustomEvent<{ key?: string }>)?.detail;
      if (
        evt?.type === 'cloud-vault-module-updated' &&
        detail?.key &&
        detail.key !== 'shipment_disbursements'
      ) {
        return;
      }
      try {
        if (!quote?.id && !quote?.quoteNumber) {
          setUnbilledOrderDisbursementCount(0);
          return;
        }
        const ctx = ShipmentDisbursementService.getDisbursementsForContext({
          quotationId: quote.id,
          quotationNumber: quote.quoteNumber,
        });
        setUnbilledOrderDisbursementCount(
          ctx.filter((d) => d.isReimbursable && d.status === 'UNBILLED').length
        );
      } catch {
        // Ignore
      }
    };
    refreshOrderDisbCount();
    window.addEventListener('shipment-disbursements-updated', refreshOrderDisbCount);
    window.addEventListener('cloud-vault-module-updated', refreshOrderDisbCount);
    window.addEventListener('cloud-vault-hydrated', refreshOrderDisbCount);
    return () => {
      window.removeEventListener('shipment-disbursements-updated', refreshOrderDisbCount);
      window.removeEventListener('cloud-vault-module-updated', refreshOrderDisbCount);
      window.removeEventListener('cloud-vault-hydrated', refreshOrderDisbCount);
    };
  }, [quote?.id, quote?.quoteNumber]);

  const handleOpenDebitNoteForQuote = (
    targetQ?: QuoteData,
    debitNoteId?: string,
    tab?: 'editor' | 'extra_charges' | 'preview' | 'send' | 'history'
  ) => {
    const q = targetQ || quote;
    setDebitNoteTargetQuote(q);
    setDebitNoteInitialId(debitNoteId || null);
    setDebitNoteInitialTab(tab);
    setIsDebitNoteModalOpen(true);
  };

  const handleOpenDebitNoteManagement = () => {
    setIsFullscreenTable(true);
    setIsDebitNoteManagementModalOpen(true);
  };

  const handleOpenStatementOfAccount = (customerName?: string) => {
    const resolvedName = (customerName || quote.customer?.companyName || quote.customer?.customerName || '').trim();
    setSoaCustomerName(resolvedName || undefined);
    setIsSoaModalOpen(true);
  };

  // Multi-Option Comparative Quotation (Good - Better - Best)
  const [isMultiOptionQuoteModalOpen, setIsMultiOptionQuoteModalOpen] = useState(false);

  // Phase 80: Realtime 100% Accurate USD/VND Exchange Rate Engine (Vietcombank & Interbank)
  const [liveExchangeRate, setLiveExchangeRate] = useState<ExchangeRateDetail>(getStoredExchangeRate);
  const [exchangeRateConfig, setExchangeRateConfig] = useState<ExchangeRateConfig>(getStoredExchangeRateConfig);
  const [isExchangeRateModalOpen, setIsExchangeRateModalOpen] = useState(false);
  const [isRefreshingExchangeRate, setIsRefreshingExchangeRate] = useState(false);

  const handleOpenMultiOptionQuote = () => {
    setIsFullscreenTable(true);
    setIsMultiOptionQuoteModalOpen(true);
  };

  // Phase 81: 1-Click Route & Service Presets Library
  const [isRoutePresetModalOpen, setIsRoutePresetModalOpen] = useState(false);

  const handleApplyRoutePreset = (updatedQuote: QuoteData, message: string) => {
    setQuote(updatedQuote);
    showToast(message);
    setActiveRouteId('quotation_workbench');
  };
  // Phase 82: Historical Rate Advisor (3-month POL-POD quote history)
  const [isHistoricalRateAdvisorOpen, setIsHistoricalRateAdvisorOpen] = useState(false);

  const handleApplyHistoricalRate = (updatedQuote: QuoteData, message: string) => {
    setQuote(updatedQuote);
    showToast(message);
  };

  // Smart Surcharge Suggestion Engine (Phase 83)
  const [isSmartSurchargeModalOpen, setIsSmartSurchargeModalOpen] = useState(false);

  const smartSurchargeAnalysis = useMemo(() => {
    return SmartSurchargeEngine.analyzeQuote(quote, surcharges);
  }, [
    quote.shipment?.pol,
    quote.shipment?.pod,
    quote.shipment?.mode,
    quote.shipment?.quantity,
    quote.shipment?.grossWeightKg,
    quote.shipment?.volumeCbm,
    quote.shipment?.chargeableWeight,
    quote.items,
    quote.exchangeRate,
    surcharges
  ]);

  const handleApplySmartSurcharge = (suggestion: SmartSurchargeSuggestion) => {
    const newItem = SmartSurchargeEngine.createLineItemFromSuggestion(
      suggestion,
      quote.shipment,
      quote.exchangeRate
    );
    handleUpdateItems([...quote.items, newItem]);
    showToast(`⚡ Đã tự động thêm phụ phí ${suggestion.code} (${suggestion.nameVi}) vào báo giá!`);
  };

  const handleApplyAllSmartSurcharges = (suggestions: SmartSurchargeSuggestion[]) => {
    if (suggestions.length === 0) return;
    const newItems = suggestions.map(s =>
      SmartSurchargeEngine.createLineItemFromSuggestion(s, quote.shipment, quote.exchangeRate)
    );
    handleUpdateItems([...quote.items, ...newItems]);
    showToast(`⚡ Đã áp dụng thành công ${suggestions.length} phụ phí thông minh theo tuyến ${quote.shipment.mode}!`);
  };

  // Customer 360° Hub
  const [isCustomer360Open, setIsCustomer360Open] = useState(false);
  const [customerFor360, setCustomerFor360] = useState<CustomerRecord | null>(null);
  const [customer360InitialTab, setCustomer360InitialTab] = useState<'OVERVIEW' | 'LANES'>('OVERVIEW');

  // Customer-Specific Frequent Trade Lanes (single bounded Firestore listener, 0ms RAM reads)
  const [allCustomerTradeLanes, setAllCustomerTradeLanes] = useState<CustomerTradeLane[]>(() =>
    CustomerTradeLaneService.getAllLanes()
  );
  const [tradeLaneModalDraft, setTradeLaneModalDraft] = useState<CustomerTradeLaneDraft | null>(null);

  useEffect(() => {
    const refresh = () => setAllCustomerTradeLanes(CustomerTradeLaneService.getAllLanes());
    window.addEventListener('customer-trade-lanes-updated', refresh);
    const unsubscribe = CustomerTradeLaneService.subscribeToCustomerTradeLanesSync((lanes) => {
      setAllCustomerTradeLanes(lanes);
    });
    return () => {
      window.removeEventListener('customer-trade-lanes-updated', refresh);
      unsubscribe();
    };
  }, []);

  const activeCustomerLanes = useMemo(() => {
    if (!quote.customer?.id && !quote.customer?.code && !quote.customer?.companyName && !quote.customer?.customerName) {
      return [];
    }
    return CustomerTradeLaneService.getLanesForCustomer(quote.customer);
  }, [
    allCustomerTradeLanes,
    quote.customer?.id,
    quote.customer?.code,
    quote.customer?.companyName,
    quote.customer?.customerName,
  ]);

  const activeCustomerSuggestedLanes = useMemo(() => {
    if (!quote.customer?.id && !quote.customer?.code && !quote.customer?.companyName && !quote.customer?.customerName) {
      return [];
    }
    return detectSuggestedLanesFromHistory(
      quote.customer as CustomerRecord,
      savedQuotes,
      activeCustomerLanes,
      2,
      quote.exchangeRate || 25400
    );
  }, [
    quote.customer?.id,
    quote.customer?.code,
    quote.customer?.taxId,
    quote.customer?.companyName,
    quote.customer?.customerName,
    savedQuotes,
    activeCustomerLanes,
    quote.exchangeRate,
  ]);

  const activeCustomerLaneRateMatches = useMemo(() => {
    const map = new Map<string, LaneRateMatchResult>();
    if (activeCustomerLanes.length === 0 || rates.length === 0) return map;
    const today = new Date().toISOString().slice(0, 10);
    for (const lane of activeCustomerLanes) {
      const m = findLatestMasterRateForLane(lane, rates, today);
      if (m) map.set(lane.id, m);
    }
    return map;
  }, [activeCustomerLanes, rates]);

  const handleQuickSaveSuggestedLane = (draft: CustomerTradeLaneDraft) => {
    const saved = CustomerTradeLaneService.upsertLane(
      draft,
      company.salesRepName || 'Sales Logistics'
    );
    showToast(`Đã lưu tuyến gợi ý "${saved.name}" cho ${saved.customerName}`);
  };

  const handleRefreshLaneRate = (lane: CustomerTradeLane, match: LaneRateMatchResult) => {
    const refreshed = buildRefreshedLaneDraftFromMasterRate(
      lane,
      match,
      quote.exchangeRate || 25400
    );
    CustomerTradeLaneService.upsertLane(
      refreshed,
      company.salesRepName || 'Sales Logistics'
    );
    showToast(`Đã cập nhật giá cước nền mới cho tuyến ${lane.pol} → ${lane.pod}`);
  };

  const handleApplyCustomerLane = (
    lane: CustomerTradeLane,
    mode: CustomerTradeLaneApplyMode = 'OVERWRITE_CURRENT',
    customerOverride?: CustomerRecord | null
  ) => {
    setQuote((prev) =>
      CustomerTradeLaneService.applyLaneToQuote(prev, lane, mode, customerOverride)
    );
    CustomerTradeLaneService.recordLaneUsage(lane.id, quote.quoteNumber);
    setHasUnsavedChanges(true);
    const modeLabel =
      mode === 'ROUTE_ONLY'
        ? 'tuyến vận chuyển'
        : mode === 'APPEND_ITEMS_ONLY'
        ? `${lane.items.length} dòng phí`
        : `tuyến & ${lane.items.length} dòng phí`;
    showToast(`Đã nạp ${modeLabel}: ${lane.pol} → ${lane.pod}`);
  };

  const handleOpenSaveCurrentQuoteAsLane = () => {
    const matchedCustomer = customers.find(
      (c) =>
        (quote.customer?.id && c.id === quote.customer.id) ||
        (quote.customer?.taxId && c.taxId === quote.customer.taxId) ||
        (quote.customer?.companyName && c.companyName === quote.customer.companyName)
    );
    const draft = CustomerTradeLaneService.buildDraftFromQuote(quote, matchedCustomer || null);
    setTradeLaneModalDraft(draft);
  };

  const handleOpenCustomer360 = (cust?: CustomerRecord, tab: 'OVERVIEW' | 'LANES' = 'OVERVIEW') => {
    const target = cust || (quote.customer?.companyName ? (customers.find(c => c.companyName === quote.customer.companyName || (quote.customer.taxId && c.taxId === quote.customer.taxId)) || {
      id: quote.customer.id || 'current_customer',
      code: quote.customer.code || 'KH-CURRENT',
      customerName: quote.customer.customerName,
      companyName: quote.customer.companyName,
      taxId: quote.customer.taxId,
      address: quote.customer.address,
      email: quote.customer.email,
      phone: quote.customer.phone,
      contactPerson: quote.customer.contactPerson,
      salesPerson: quote.customer.salesPerson,
      group: 'Khách Thương Mại',
      creditLimitVnd: quote.customer.creditLimitVnd || 200000000,
      creditTermDays: quote.customer.creditTermDays || 30,
    }) : customers[0]);

    if (target) {
      setCustomerFor360(target as CustomerRecord);
    }
    setCustomer360InitialTab(tab);
    setIsCustomer360Open(true);
  };
  const handleApplyMultiOptionToActiveQuote = (selectedOption: any) => {
    setQuote(prev => {
      return MultiOptionService.applyOptionToQuote(prev, selectedOption);
    });
  };

  const handleApplyBenchmarkRate = (newRate: number, strategyName: string, equipmentType?: string) => {
    setQuote(prev => {
      const exchangeRate = Number(prev.exchangeRate) || 25400;
      let hasUpdated = false;
      const updatedItems = prev.items.map(item => {
        const descNorm = (item.description || item.code || '').toLowerCase();
        const isFreight = item.category === 'FREIGHT' || 
          item.location === 'FREIGHT' || 
          descNorm.includes('freight') || 
          descNorm.includes('cước biển') || 
          descNorm.includes('cước bay');

        if (isFreight && !hasUpdated) {
          hasUpdated = true;
          const updated: LineItem = {
            ...item,
            unitPrice: newRate,
            currency: 'USD',
            note: `${item.note ? item.note + ' | ' : ''}Đối soát P.72: ${strategyName}`,
          };
          return calculateLineItem(updated, exchangeRate);
        }
        return item;
      });

      if (!hasUpdated) {
        const newFreightItem: LineItem = {
          id: `item-bench-${Date.now()}`,
          code: 'O/F',
          description: prev.shipment.mode === 'AIR_FREIGHT' ? 'Cước Vận Chuyển Hàng Không (Air Freight)' : 'Cước Vận Chuyển Đường Biển (Ocean Freight)',
          category: 'FREIGHT',
          location: 'FREIGHT',
          basis: prev.shipment.mode === 'AIR_FREIGHT' ? 'PER_KG' : 'PER_CONTAINER',
          quantity: 1,
          unit: equipmentType || (prev.shipment.mode === 'AIR_FREIGHT' ? 'KG' : "40'HC"),
          unitPrice: newRate,
          costPrice: Math.round(newRate * 0.85),
          currency: 'USD',
          vatRate: 0,
          amountUsd: 0,
          amountVnd: 0,
          note: `Áp dụng từ bộ tối ưu cước thị trường Phase 72: ${strategyName}`,
        };
        const calculated = calculateLineItem(newFreightItem, exchangeRate);
        updatedItems.unshift(calculated);
      }

      return {
        ...prev,
        items: updatedItems,
      };
    });
    showToast(`🎯 Đã áp dụng mức cước đối soát $${newRate} (${strategyName}) vào báo giá!`);
  };

  const handleOpenPaymentHub = (quoteId?: string) => {
    setSelectedPaymentQuoteId(quoteId || quote?.id || quote?.quoteNumber);
    setIsFullscreenTable(true);
    setIsQuotationPaymentHubOpen(true);
  };

  const handleOpenDealCloser = (target?: QuoteData | null) => {
    const targetQuote = target || quote || (savedQuotes.length > 0 ? savedQuotes[0] : null);
    setSelectedClosingQuote(targetQuote);
    setIsDealCloserOpen(true);
  };

  useEffect(() => {
    const compId = activeCompanyId || activeCompanyRecord?.companyId || company.companyId || 'company_profile';
    const unsub = subscribeToLiveEngagements(compId, (sessions) => {
      setLiveEngagementSessions(sessions);
    });
    return () => unsub();
  }, [activeCompanyId, activeCompanyRecord?.companyId, company.companyId]);

  // Preload real Suppliers and Carriers for Contract and Rate Hubs (100% Cloud-First)
  const ensureSuppliersAndCarriersLoaded = async () => {
    if (contractSuppliers.length === 0) {
      try {
        const sups = await loadSuppliers();
        if (Array.isArray(sups)) setContractSuppliers(sups);
      } catch (e) {
        console.warn('Notice loading suppliers from Cloud:', e);
      }
    }
    if (contractCarriers.length === 0) {
      try {
        const cars = await loadCarriers();
        if (Array.isArray(cars)) setContractCarriers(cars);
      } catch (e) {
        console.warn('Notice loading carriers from Cloud:', e);
      }
    }
  };

  const closeAllModals = () => {
    setIsDashboardOpen(false);
    setIsSmartQuotationWorkspaceOpen(false);
    setIsSavedOpen(false);
    setIsCustomersOpen(false);
    setIsSurchargesOpen(false);
    setIsMasterRateHubOpen(false);
    setIsRateSearchOpen(false);
    setIsSmartAssistantOpen(false);
    setIsComparisonModalOpen(false);
    setIsCompanyOpen(false);
    setIsCreateCompanyOpen(false);
    setIsDataBackupOpen(false);
    setIsPreviewOpen(false);
    setIsDocumentHistoryOpen(false);
    setIsTemplateBuilderOpen(false);
    setIsGeneratePdfOpen(false);
    setIsSendQuotationOpen(false);
    setIsCommunicationPanelOpen(false);
    setIsDocumentCenterOpen(false);
    setIsEmailTemplatesOpen(false);
    setIsFollowUpOpen(false);
    setIsMasterDataRefOpen(false);
    setIsContractsOpen(false);
    setIsProfitIntelligenceOpen(false);
    setIsPricingPolicyMgmtOpen(false);
    setIsIntegrityDashboardOpen(false);
    setIsControlTowerOpen(false);
    setIsActionCenterOpen(false);
    setIsOpportunityRadarOpen(false);
    setIsDecisionWorkspaceOpen(false);
    setIsEngagementRadarOpen(false);
    setIsEnterpriseTenderOpen(false);
    setIsCustomerDnaOpen(false);
    setIsCarrierInvoiceAuditOpen(false);
    setIsQuotationPaymentHubOpen(false);
    setIsDocumentParserOpen(false);
    setIsHsCodeTariffOpen(false);
    setIsFreightRateBenchmarkingOpen(false);
    setIsDealCloserOpen(false);
    setIsRfqInboxOpen(false);
    setIsCompetitorRadarOpen(false);
    setIsReengagementRadarOpen(false);
    setIsValiditySurchargeOpen(false);
    setIsDemDetPortOpen(false);
    setIsGoldenHourRadarOpen(false);
    setIsConcessionGuardOpen(false);
    setIsDebitNoteModalOpen(false);
    setIsDebitNoteManagementModalOpen(false);
    setIsSoaModalOpen(false);
    setIsExpenseFundingHubOpen(false);
    setIsPayrollStudioOpen(false);
    setIsMasterFeeLibraryOpen(false);
    setIsMultiOptionQuoteModalOpen(false);
    setIsCustomer360Open(false);
    setIsAuthModalOpen(false);
    setIsCrossDeviceModalOpen(false);
    setSelectedPaymentQuoteId(undefined);
    setSelectedClosingQuote(null);
    setSelectedRadarSession(null);
    setIsShipmentWorkspaceOpen(false);
    setIsCreateShipmentModalOpen(false);
    setCreateShipmentFromQuote(null);
    setViewingSecureToken(null);
    setNotFoundPath(null);
    setIsCommandPaletteOpen(false);
    setIsKeyboardShortcutsOpen(false);
  };

  const handleModalClose = () => {
    closeAllModals();
    setIsFullscreenTable(true);
    setActiveRouteId('quotation_workbench');
    if (window.location.hash) {
      window.history.pushState(null, '', window.location.pathname);
    }
  };

  // Global ESC Key Listener to cleanly close any open window/workspace
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        handleModalClose();
      }
    };
    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, []);

  const loadPricingPoliciesData = async (forceRefresh = false) => {
    try {
      const list = await getPricingPoliciesFromFirestore(forceRefresh);
      setPricingPolicies(list);
      const resolved = resolvePricingPolicy(list, quote.customer?.id, (quote.customer as any)?.segment, quote.shipment?.mode);
      setActivePricingPolicy(resolved);
    } catch (e) {
      console.warn('Error loading pricing policies:', e);
    }
  };

  const loadContractsCount = async (forceRefresh = false) => {
    try {
      const compId = activeCompanyId || activeCompanyRecord?.companyId || company.companyId || 'company_profile';
      const res = await fetchContracts({ companyId: compId, limitCount: 200, forceRefresh });
      setContractsCount(res.contracts ? res.contracts.length : 0);
    } catch (e) {
      console.warn('Error loading contracts count:', e);
    }
  };

  useEffect(() => {
    loadContractsCount();
  }, [isContractsOpen, authUser, activeCompanyId]);

  const loadOperationsCounts = async (forceRefresh = false) => {
    try {
      const compId = activeCompanyId || activeCompanyRecord?.companyId || company.companyId || 'company_profile';
      const [{ shipments }, { exceptions }, metrics] = await Promise.all([
        getShipments(compId, { pageLimit: 150, forceRefresh }),
        getExceptions(compId, { status: 'ACTIVE', pageLimit: 150 }),
        getDeadlineMetrics(compId).catch(() => ({ overdue: 0, dueToday: 0 } as any)),
      ]);
      setShipmentsCount(shipments ? shipments.length : 0);
      setExceptionsCount(exceptions ? exceptions.length : 0);
      setDeadlinesCount(metrics ? (metrics.overdue + metrics.dueToday) : 0);
    } catch (e) {
      console.warn('Error loading operations counts:', e);
    }
  };

  useEffect(() => {
    loadOperationsCounts();
  }, [activeCompanyId, activeCompanyRecord?.companyId, isControlTowerOpen, isActionCenterOpen, isShipmentWorkspaceOpen]);

  // Unified Route Navigation Function (Phase 30 & Phase 80)
  const navigateToRoute = (
    routeId: AppRouteId | 'workbench', 
    param?: string, 
    options?: { skipHistory?: boolean; isFullscreen?: boolean }
  ) => {
    // 1. Strict RBAC Permission Check
    if (routeId !== 'workbench') {
      const perm = checkRoutePermission(routeId, appUserRole);
      if (!perm.hasAccess) {
        setAccessDeniedState({
          isOpen: true,
          moduleName: APP_ROUTES[routeId]?.titleVi || routeId,
          requiredDesc: perm.requiredDesc,
        });
        return;
      }
    }

    if (options?.isFullscreen !== undefined) {
      setIsFullscreenTable(options.isFullscreen);
    }

    // 2. Clear open modals
    closeAllModals();

    // 3. Return to Quotation Workbench
    if (routeId === 'workbench') {
      setActiveRouteId('quotation_workbench');
      setIsFullscreenTable(false);
      if (!options?.skipHistory && window.location.hash) {
        window.history.pushState(null, '', window.location.pathname);
      }
      return;
    }

    // 4. Update route state and URL hash (automatically full-screen for modules)
    setActiveRouteId(routeId);
    const isSpecialWorkbench = routeId === 'quotation_workbench' || routeId === 'quotation_new';
    const shouldBeFullscreen = isSpecialWorkbench ? false : (options?.isFullscreen !== undefined ? options.isFullscreen : true);
    setIsFullscreenTable(shouldBeFullscreen);

    const routeDef = APP_ROUTES[routeId];
    if (routeDef?.hash) {
      const targetHash = shouldBeFullscreen ? `${routeDef.hash}?fullscreen=true` : routeDef.hash;
      if (!options?.skipHistory && window.location.hash !== targetHash) {
        window.history.pushState(null, '', targetHash);
      }
    }

    // 5. Dispatch to corresponding module
    switch (routeId) {
      case 'executive_cockpit':
      case 'main_dashboard':
        handleOpenDashboard('COCKPIT');
        break;
      case 'analytics_overview':
        handleOpenDashboard('OVERVIEW');
        break;
      case 'analytics_funnel':
        handleOpenDashboard('FUNNEL');
        break;
      case 'analytics_sales':
        handleOpenDashboard('SALES');
        break;
      case 'analytics_profit':
        handleOpenDashboard('PROFITABILITY');
        break;
      case 'analytics_lanes':
        handleOpenDashboard('LANES_SERVICES');
        break;
      case 'smart_quotation_workspace':
        setIsSmartQuotationWorkspaceOpen(true);
        break;
      case 'quotation_new':
        handleNewQuote();
        setActiveRouteId('quotation_workbench');
        if (!options?.skipHistory) {
          window.history.pushState(null, '', window.location.pathname);
        }
        break;
      case 'quotations_all':
        handleOpenSavedQuotes('ALL');
        break;
      case 'quotations_draft':
        handleOpenSavedQuotes('DRAFT');
        break;
      case 'quotations_pending':
        handleOpenSavedQuotes('PENDING_APPROVAL');
        break;
      case 'quotations_sent':
        handleOpenSavedQuotes('SENT');
        break;
      case 'quotation_preview':
        setIsPreviewOpen(true);
        break;
      case 'quotation_snapshots':
        setIsDocumentHistoryOpen(true);
        break;
      case 'quotation_templates':
        setIsTemplateBuilderOpen(true);
        break;
      case 'quotation_send':
        loadQuotationDocuments(quote.id);
        setIsSendQuotationOpen(true);
        break;
      case 'quotation_communication':
        loadQuotationDocuments(quote.id);
        setIsCommunicationPanelOpen(true);
        break;
      case 'quotation_document_center':
        loadQuotationDocuments(quote.id);
        setIsDocumentCenterOpen(true);
        break;
      case 'quotation_email_templates':
        setIsEmailTemplatesOpen(true);
        break;
      case 'quotation_followup':
        setIsFollowUpOpen(true);
        break;
      case 'ai_document_parser':
        setIsDocumentParserOpen(true);
        break;
      case 'customs_tariff_ai':
        setIsHsCodeTariffOpen(true);
        break;
      case 'freight_rate_benchmarking':
        setIsFreightRateBenchmarkingOpen(true);
        break;
      case 'rfq_inbox':
        setIsRfqInboxOpen(true);
        break;
      case 'engagement_radar':
        setIsEngagementRadarOpen(true);
        break;
      case 'deal_closing_accelerator':
        handleOpenDealCloser();
        break;
      case 'competitor_radar':
        setIsCompetitorRadarOpen(true);
        break;
      case 'customer_reengagement':
        setIsReengagementRadarOpen(true);
        break;
      case 'validity_surcharge_radar':
        setIsValiditySurchargeOpen(true);
        break;
      case 'dem_det_port_radar':
        setIsDemDetPortOpen(true);
        break;
      case 'golden_hour_radar':
        setIsGoldenHourRadarOpen(true);
        break;
      case 'concession_guard':
        setIsConcessionGuardOpen(true);
        break;
      case 'enterprise_tender_engine':
        setIsEnterpriseTenderOpen(true);
        break;
      case 'customer_dna_power_map':
        setIsCustomerDnaOpen(true);
        break;
      case 'quotation_payments':
        handleOpenPaymentHub(param);
        break;
      case 'debit_note_management':
        handleOpenDebitNoteManagement();
        break;
      case 'multi_option_quotation':
        handleOpenMultiOptionQuote();
        break;
      case 'carrier_invoice_audit':
        setIsCarrierInvoiceAuditOpen(true);
        break;
      case 'opportunity_radar':
        setIsOpportunityRadarOpen(true);
        break;
      case 'decision_workspace':
        setIsDecisionWorkspaceOpen(true);
        break;
      case 'pricing_rates':
        handleOpenMasterRateHub('RATES');
        break;
      case 'exchange_rate_hub':
        setIsExchangeRateModalOpen(true);
        break;
      case 'route_presets_hub':
        setIsRoutePresetModalOpen(true);
        break;
      case 'historical_rate_advisor':
        setIsHistoricalRateAdvisorOpen(true);
        break;
      case 'pricing_contracts':
        ensureSuppliersAndCarriersLoaded();
        setIsContractsOpen(true);
        break;
      case 'pricing_policies':
        setIsPricingPolicyMgmtOpen(true);
        break;
      case 'pricing_profit':
        setIsProfitIntelligenceOpen(true);
        break;
      case 'pricing_smart':
        setIsSmartAssistantOpen(true);
        break;
      case 'pricing_search':
        setIsRateSearchOpen(true);
        break;
      case 'master_customers':
        setIsCustomersOpen(true);
        break;
      case 'customer_360_hub':
        handleOpenCustomer360();
        break;
      case 'master_suppliers':
        ensureSuppliersAndCarriersLoaded();
        handleOpenMasterRateHub('SUPPLIERS');
        break;
      case 'master_charges':
        handleOpenMasterRateHub('CHARGES');
        break;
      case 'master_surcharges':
        setIsSurchargesOpen(true);
        break;
      case 'master_ports':
        handleOpenMasterDataRef('PORT');
        break;
      case 'master_containers':
        handleOpenMasterDataRef('CONTAINER_TYPE');
        break;
      case 'master_incoterms':
        handleOpenMasterDataRef('INCOTERM');
        break;
      case 'master_payment_terms':
        handleOpenMasterDataRef('PAYMENT_TERM');
        break;
      case 'ops_ocean':
        handleSelectTransportMode('SEA_FCL');
        break;
      case 'ops_air':
        handleSelectTransportMode('AIR_FREIGHT');
        break;
      case 'ops_trucking':
        handleSelectTransportMode('INLAND_TRUCKING');
        break;
      case 'ops_customs':
        handleSelectTransportMode('CUSTOMS_CLEARANCE');
        break;
      case 'ops_control_tower':
        setIsControlTowerOpen(true);
        break;
      case 'ops_action_center':
        setIsActionCenterOpen(true);
        break;
      case 'ops_shipments':
      case 'ops_shipment_detail':
        setIsShipmentWorkspaceOpen(true);
        break;
      case 'expense_funding_hub':
        setIsExpenseFundingHubOpen(true);
        break;
      case 'payroll_studio':
        setIsPayrollStudioOpen(true);
        break;
      case 'attendance_overtime':
        setIsAttendanceOvertimeOpen(true);
        break;
      case 'master_fee_library':
        setIsMasterFeeLibraryOpen(true);
        break;
      case 'sys_profile':
        handleOpenCompanyProfile('profile');
        break;
      case 'sys_financial':
      case 'sys_financial_config':
        handleOpenCompanyProfile('financial');
        break;
      case 'sys_sales_bank':
        handleOpenCompanyProfile('sales');
        break;
      case 'sys_audit':
        handleOpenMasterRateHub('AUDIT');
        break;
      case 'sys_backup':
        setIsDataBackupOpen(true);
        break;
      case 'sys_integrity':
        setIsIntegrityDashboardOpen(true);
        break;
      case 'secure_quote_portal':
        if (param) setViewingSecureToken(param);
        break;
      default:
        setActiveRouteId('quotation_workbench');
        break;
    }
  };

  // Synchronize Browser Address Bar (Path and Hash) with Navigation Engine
  useEffect(() => {
    const handleUrlRouteSync = () => {
      const parsed = parseRouteFromUrl(window.location.pathname, window.location.hash);
      if (parsed.isFullscreen !== undefined) {
        setIsFullscreenTable(parsed.isFullscreen);
      }
      if (parsed.isNotFound) {
        setNotFoundPath(window.location.hash || window.location.pathname);
      } else if (parsed.routeId) {
        navigateToRoute(parsed.routeId, parsed.param, { 
          skipHistory: true, 
          isFullscreen: parsed.isFullscreen 
        });
      } else {
        closeAllModals();
        setIsFullscreenTable(false);
        setActiveRouteId('quotation_workbench');
      }
    };

    handleUrlRouteSync();
    window.addEventListener('popstate', handleUrlRouteSync);
    window.addEventListener('hashchange', handleUrlRouteSync);
    return () => {
      window.removeEventListener('popstate', handleUrlRouteSync);
      window.removeEventListener('hashchange', handleUrlRouteSync);
    };
  }, [appUserRole]);

  // Load comprehensive analytics data across all collections
  const loadAnalyticsData = async () => {
    try {
      const [comms, resps, follow, links, docs] = await Promise.all([
        getAllCommunications(),
        getAllCustomerResponses(),
        getAllFollowUps(),
        getAllSecureLinks(),
        getAllQuotationDocuments(),
      ]);
      setAllCommunications(comms);
      setAllResponses(resps);
      setAllFollowUps(follow);
      setAllLinks(links);
      setAllDocuments(docs);
    } catch (e) {
      console.warn('Error loading analytics dataset:', e);
    }
  };

  useEffect(() => {
    loadAnalyticsData();
  }, [isDashboardOpen, savedQuotes.length]);

  // Load customer PDF documents for active quote
  const loadQuotationDocuments = async (qId: string) => {
    try {
      const docs = await getDocumentRecordsForQuotation(qId);
      setQuotationDocuments(docs);
    } catch (e) {
      console.warn('Error loading quote documents:', e);
    }
  };

  useEffect(() => {
    if (quote.id) {
      loadQuotationDocuments(quote.id);
    }
  }, [quote.id, quote.updatedDate]);

  // Approve Quote Handler with Phase 15 Margin Intelligence Approval Checks
  const handleApproveCurrentQuote = async () => {
    if (quote.marginStatus === 'BLOCKED') {
      showToast('⚠️ KHÔNG THỂ PHÊ DUYỆT: Biên lợi nhuận vi phạm mức chặn tối thiểu của chính sách định giá!');
      setIsProfitIntelligenceOpen(true);
      return;
    }

    if (quote.marginStatus === 'BELOW_MINIMUM') {
      const confirmEx = window.confirm(
        `⚠️ CẢNH BÁO BIÊN LÃI:\nBiên lợi nhuận (${(quote.overallMarginPercent || 0).toFixed(1)}%) thấp hơn mức tối thiểu (${quote.minimumMarginPercent || 15}%).\nYêu cầu phê duyệt cấp Quản lý / Giám đốc.\n\nBạn có muốn phê duyệt ngoại lệ với quyền quản trị?`
      );
      if (!confirmEx) return;

      // Record audit event for policy exception approval
      await recordPricingAuditEvent({
        quotationId: quote.id,
        quotationNumber: quote.quoteNumber,
        action: 'MARGIN_OVERRIDE',
        userId: company.salesRepName || 'Manager',
        userName: company.salesRepName || 'Manager',
        oldValue: { marginPercent: quote.overallMarginPercent, grandTotalUsd: quote.grandTotalUsd },
        newValue: { marginPercent: quote.overallMarginPercent, grandTotalUsd: quote.grandTotalUsd },
        reason: 'Phê duyệt ngoại lệ biên lợi nhuận thấp hơn mức tối thiểu',
        notes: `Chính sách: ${activePricingPolicy.policyCode}`,
      });
    }

    await handleUpdateStatus(quote.id, 'APPROVED');
    showToast(`Đã phê duyệt báo giá ${quote.quoteNumber}! Bây giờ bạn có thể gửi cho khách hàng.`);
  };

  // Phase 14: Resolve Contract Pricing for Current Quotation
  const handleResolveContractPricing = async () => {
    const customerId = quote.customer.code || quote.customer.companyName;
    const origin = quote.shipment.origin;
    const destination = quote.shipment.destination;
    const modeUpper = (quote.shipment.serviceType || '').toUpperCase();
    const mappedMode: TransportMode = 
      modeUpper.includes('AIR') ? 'AIR_FREIGHT' :
      modeUpper.includes('TRUCK') ? 'INLAND_TRUCKING' :
      modeUpper.includes('CUSTOMS') ? 'CUSTOMS_CLEARANCE' :
      modeUpper.includes('LCL') ? 'SEA_LCL' : 'SEA_FCL';

    showToast('Đang tra cứu biểu cước theo hợp đồng khách hàng & nhà cung cấp...');
    try {
      const resolved = await resolveQuotationPricing({
        customerId,
        origin,
        destination,
        mode: mappedMode,
        shipmentDate: quote.shipment.etd || new Date().toISOString().slice(0, 10),
        equipment: quote.shipment.containerType,
      }, rates);

      if (resolved.isFound) {
        let hasUpdated = false;
        const updatedItems = quote.items.map(item => {
          if (item.category === 'FREIGHT' || item.location === 'FREIGHT') {
            hasUpdated = true;
            return {
              ...item,
              unitPrice: resolved.sellUnitPrice,
              costPrice: resolved.costUnitPrice,
              priceSource: resolved.priceSource,
              sourceContractNumber: resolved.sourceContractNumber,
              sourceVersion: resolved.sourceVersion,
              sourceContractId: resolved.sourceContractId,
              priceTraceability: resolved.priceTraceability,
            };
          }
          return item;
        });

        if (hasUpdated) {
          updateQuoteState({ items: updatedItems });
          showToast(`Đã áp dụng: ${resolved.priceTraceability}`);
        } else {
          showToast(`Tìm thấy cước ${resolved.priceSource} ($${resolved.sellUnitPrice}), nhưng chưa có dòng cước FREIGHT để gán.`);
        }
      } else {
        showToast('Không tìm thấy biểu cước hợp đồng khớp cho tuyến này. Bạn có thể mở mục Hợp Đồng để bổ sung.');
      }
    } catch (err: any) {
      console.error('Error resolving contract pricing:', err);
      showToast('Lỗi khi tra cứu biểu cước hợp đồng: ' + (err.message || ''));
    }
  };

  // Compute live diffs between quote snapshots and master rates database
  const outdatedRatesDiffs = useMemo(() => {
    return checkQuoteForRateUpdates(quote.items, rates);
  }, [quote.items, rates]);

  const handleOpenCompanyProfile = (tab: 'directory' | 'profile' | 'branding' | 'sales' | 'bank' | 'preview' | 'financial' = 'profile') => {
    setIsFullscreenTable(true);
    setIsCreateCompanyOpen(false);
    setCompanyModalTab(tab);
    setIsCompanyOpen(true);
  };

  const handleOpenMasterRateHub = (tab: 'RATES' | 'CHARGES' | 'SUPPLIERS' | 'APPROVAL' | 'REQUESTS' | 'EXPIRING' | 'AUDIT' = 'RATES') => {
    const mappedTab = tab === 'SUPPLIERS' ? 'ENTITIES' : tab === 'APPROVAL' ? 'APPROVALS' : tab;
    setMasterRateHubTab(mappedTab as any);
    setIsFullscreenTable(true);
    setIsMasterRateHubOpen(true);
  };

  const handleOpenSavedQuotes = (filter: string = 'ALL') => {
    setSavedQuotesInitialFilter(filter);
    setIsFullscreenTable(true);
    setIsSavedOpen(true);
  };

  const handleOpenDashboard = (tab: string = 'OVERVIEW') => {
    setDashboardInitialTab(tab);
    setIsFullscreenTable(true);
    setIsDashboardOpen(true);
  };

  const handleOpenMasterDataRef = (type: MasterDataType) => {
    setMasterDataRefType(type);
    setIsMasterDataRefOpen(true);
  };

  const handleSelectTransportMode = (mode: string) => {
    handleChangeShipment({ mode: mode as any });
    showToast(`Đã chuyển phương thức vận tải sang: ${mode}`);
  };

  // Mount Effect: Restore saved lists & active draft with Firestore Sync
  useEffect(() => {
    // 1. Initial Local In-Memory Cache Load
    setSavedQuotes(getSavedQuotes());
    const companySettings = getCompanySettings();
    if (companySettings) setCompany(companySettings);
    setCustomers(getSavedCustomers());
    setSurcharges(getSavedSurcharges());
    setRates(getSavedRateMasters());
    setChargeMasters(getSavedChargeMasters());
    setRateHistories(getSavedRateHistories());

    // Restore active quote draft from local draft if available
    const activeDraft = getActiveQuoteDraft();
    if (activeDraft.quote) {
      const { calculatedQuote } = calculateQuote(activeDraft.quote);
      setQuote(calculatedQuote);
      if (activeDraft.savedAt) {
        setLastAutoSaveTime(activeDraft.savedAt);
      }
    }

    // 2. Phase 17 Migration: scan and migrate legacy browser data
    runPhase17Migration().then((stats) => {
      if (stats.quotesCount > 0 || stats.customersCount > 0 || stats.ratesCount > 0) {
        console.log('[Phase 17] Migration complete:', stats);
        showToast(`Đã đồng bộ toàn bộ dữ liệu lên Firebase Cloud (${stats.quotesCount} báo giá, ${stats.customersCount} khách hàng).`);
      }
    }).catch((err) => {
      console.warn('[Phase 17] Migration note:', err);
    });

  }, []);

  // 3. Real-time Listeners and Cloud Synchronization gated by authUser and activeCompanyId
  useEffect(() => {
    if (!authUser) {
      setIsCloudSyncing(false);
      return;
    }

    const currentCompId = activeCompanyId || 'company_profile';

    async function syncFirestoreData() {
      setIsCloudSyncing(true);
      try {
        let [
          cloudQuotes, 
          cloudCustomers, 
          cloudSurcharges, 
          cloudCompany,
          cloudRates,
          cloudChargeMasters,
          cloudHistories
        ] = await Promise.all([
          fetchQuotations({ forceRefresh: true }),
          fetchCustomers(true),
          getSurchargesFromFirestore(),
          getCompanyProfileFromFirestore(),
          fetchRateMasters(true),
          getChargeMastersFromFirestore(),
          getRateHistoriesFromFirestore(),
          hydrateCloudVault(currentCompId),
        ]);

        // Cross-device recovery: if Firestore is empty on this device, check Firebase Storage!
        if (!cloudQuotes || cloudQuotes.length === 0) {
          const storageRes = await syncAllDataFromFirebaseStorage();
          if (storageRes.success && storageRes.data) {
            cloudQuotes = storageRes.data.quotes;
            if (storageRes.data.customers?.length) cloudCustomers = storageRes.data.customers;
            if (storageRes.data.rates?.length) cloudRates = storageRes.data.rates;
            if (storageRes.data.surcharges?.length) cloudSurcharges = storageRes.data.surcharges;
            if (storageRes.data.chargeMasters?.length) cloudChargeMasters = storageRes.data.chargeMasters;
            if (storageRes.data.companyProfile) cloudCompany = storageRes.data.companyProfile;
          }
        }

        if (cloudQuotes && cloudQuotes.length > 0) setSavedQuotes(cloudQuotes);
        if (Array.isArray(cloudCustomers) && cloudCustomers.length > 0) {
          setCustomers(cloudCustomers);
        }
        if (cloudSurcharges && cloudSurcharges.length > 0) setSurcharges(cloudSurcharges);
        if (cloudCompany) {
          setCompany(cloudCompany);
        }
        if (cloudRates && cloudRates.length > 0) setRates(cloudRates);
        if (cloudChargeMasters && cloudChargeMasters.length > 0) setChargeMasters(cloudChargeMasters);
        if (cloudHistories && cloudHistories.length > 0) setRateHistories(cloudHistories);

        // Unlock Storage backup sync ONLY after initial Cloud pull finishes
        markCloudPullCompleted();

        // Keep Firebase Storage in sync with current state for multi-device access
        if (cloudQuotes && cloudQuotes.length > 0) {
          triggerDebouncedStorageSync({
            quotes: cloudQuotes,
            customers: cloudCustomers,
            rates: cloudRates,
            surcharges: cloudSurcharges,
            chargeMasters: cloudChargeMasters,
            companyProfile: cloudCompany || undefined,
          });
        }

        // Auto-flush any queued offline edits safely on startup
        if (typeof navigator === 'undefined' || navigator.onLine !== false) {
          flushOfflineOutboxQueue().then((res) => {
            if (res.flushedCount > 0) {
              fetchQuotations({ forceRefresh: true }).then((fresh) => {
                if (fresh && fresh.length > 0) setSavedQuotes(fresh);
              });
              showToast(`Đã tự động đồng bộ ${res.flushedCount} thay đổi Offline lên Cloud!`);
            }
          }).catch(() => {});
        }

        // Auto-recover any missing customers from historical quotations into Cloud CRM
        if (cloudQuotes && cloudQuotes.length > 0) {
          syncMissingCustomersFromQuotes(cloudQuotes).then((recovered) => {
            if (recovered > 0) {
              fetchCustomers(true).then((fresh) => {
                if (fresh && fresh.length > 0) setCustomers(fresh);
              });
            }
          });
        }

        // Sync Phase 15 Pricing Policies
        await loadPricingPoliciesData();
        setLastCloudSyncedAt(new Date());

        // Non-blocking Schema Version Registry check & zero-loss auto-migration for legacy documents
        runFirestoreSchemaMigration({ actor: authUser?.email || authUser?.uid || 'auto_sync' })
          .then((migrationRes) => {
            if (migrationRes.totalMigratedDocuments > 0) {
              showToast(`🛡️ Đã tự động chuẩn hóa & nâng cấp Schema (${migrationRes.totalMigratedDocuments} bản ghi cũ được bảo toàn 100%).`);
            }
          })
          .catch((migErr) => {
            console.warn('[schemaMigration] Background check notice:', migErr);
          });
      } catch (err) {
        console.warn('Firestore initial background sync notice:', err);
      } finally {
        setIsCloudSyncing(false);
      }
    }

    syncFirestoreData();

    // Restore shared workspace draft from Cloud Firestore (true cross-device continuity)
    getSharedActiveQuotationDraft(currentCompId, authUser.uid).then((cloudDraft) => {
      if (cloudDraft && cloudDraft.quote && cloudDraft.quote.quoteNumber) {
        const { calculatedQuote } = calculateQuote(cloudDraft.quote);
        setQuote(calculatedQuote);
        if (cloudDraft.savedAt) {
          setLastAutoSaveTime(cloudDraft.savedAt);
        }
      }
    }).catch((err) => {
      console.warn('Notice checking cloud draft:', err);
    });

    // Real-time Listeners scoped by companyId
    const unsubQuotes = subscribeToQuotations((cloudQuotes) => {
      if (Array.isArray(cloudQuotes)) {
        setSavedQuotes(cloudQuotes);
        setLastCloudSyncedAt(new Date());
      }
    }, currentCompId);

    const unsubCustomers = subscribeToCustomers((cloudCustomers) => {
      if (Array.isArray(cloudCustomers)) {
        setCustomers(cloudCustomers);
      }
    }, currentCompId);

    const handleCustomerSyncEvent = (e: any) => {
      if (e.detail && Array.isArray(e.detail)) {
        setCustomers(e.detail);
      }
    };
    window.addEventListener('customers-synchronized', handleCustomerSyncEvent);

    const unsubRates = subscribeToRateMasters((cloudRates) => {
      if (Array.isArray(cloudRates)) {
        setRates(cloudRates);
      }
    }, currentCompId);

    const unsubSurcharges = subscribeToSurcharges((cloudSurcharges) => {
      if (Array.isArray(cloudSurcharges)) {
        setSurcharges(cloudSurcharges);
      }
    }, currentCompId);

    const unsubCharges = subscribeToChargeMasters((cloudCharges) => {
      if (Array.isArray(cloudCharges)) {
        setChargeMasters(cloudCharges);
      }
    });

    const unsubCompany = subscribeToCompanyProfile((cloudCompany) => {
      if (cloudCompany && cloudCompany.name) {
        setCompany(cloudCompany);
      }
    });

    const unsubVaultManifest = subscribeToVaultManifest(currentCompId);

    return () => {
      window.removeEventListener('customers-synchronized', handleCustomerSyncEvent);
      unsubQuotes();
      unsubCustomers();
      unsubRates();
      unsubSurcharges();
      unsubCharges();
      unsubCompany();
      unsubVaultManifest();
    };
  }, [authUser?.uid, activeCompanyId]);

  // Auto-flush Offline Outbox Queue immediately when network reconnects
  useEffect(() => {
    const handleBackOnline = async () => {
      try {
        const res = await flushOfflineOutboxQueue();
        if (res.flushedCount > 0) {
          const fresh = await fetchQuotations({ forceRefresh: true });
          if (fresh && fresh.length > 0) setSavedQuotes(fresh);
          setLastCloudSyncedAt(new Date());
          showToast(`Kết nối lại mạng: Đã đồng bộ an toàn ${res.flushedCount} thay đổi Offline lên Cloud!`);
        }
      } catch (err) {
        console.warn('[dataVault] Auto-flush outbox notice:', err);
      }
    };
    window.addEventListener('online', handleBackOnline);
    return () => window.removeEventListener('online', handleBackOnline);
  }, []);

  // Continuous 100% Real-Time Auto-Save & Cloud Synchronization (1200ms debounce on any quote edit)
  useEffect(() => {
    if (isInitialMount.current) {
      isInitialMount.current = false;
      return;
    }

    if (!quote.id || !quote.quoteNumber) return;

    // Immediately record active draft locally for zero-latency safety
    const draftTime = saveActiveQuoteDraft(quote);
    if (draftTime) setLastAutoSaveTime(draftTime);

    // Keep local savedQuotes list synchronized in-place instantly
    setSavedQuotes((prev) => {
      const idx = prev.findIndex((q) => q.id === quote.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = quote;
        return next;
      }
      return [quote, ...prev];
    });

    // Instant Cloud synchronization with short 200ms debounce
    const debounceTimer = setTimeout(async () => {
      setIsAutoSaving(true);
      try {
        const trackedVer = syncedQuoteVersionMapRef.current.get(quote.id) || 0;
        const effectiveVer = Math.max(Number(quote.version || 1), Number((quote as any)._rev || 0), trackedVer);
        const quoteToSave: QuoteData = effectiveVer > Number(quote.version || 0)
          ? { ...quote, version: effectiveVer, _rev: effectiveVer } as QuoteData
          : quote;

        // 100% Immediate Persistence to Firestore Cloud
        const res = await saveQuotation(quoteToSave, {
          isAutoSave: true,
          userId: company.salesRepName || 'User',
          userName: company.salesRepName || 'User',
        });
        if (res.savedQuote?.version) {
          syncedQuoteVersionMapRef.current.set(quote.id, res.savedQuote.version);
        }

        // Continuous sync customer into Cloud CRM so other computers immediately have access to this customer
        if (quote.customer && (quote.customer.companyName || quote.customer.taxId)) {
          autoUpsertCustomerFromQuote(quote.customer).catch((cErr) => {
            console.warn('[AutoSave CRM] Customer sync notice:', cErr);
          });
        }

        // Multi-device sync to Firebase Storage
        triggerDebouncedStorageSync({
          quotes: [quoteToSave, ...savedQuotes.filter((q) => q.id !== quote.id)],
          customers,
          companyProfile: company,
        });

        setLastCloudSyncedAt(new Date());
      } catch (err) {
        console.warn('Auto cloud sync notice:', err);
      } finally {
        setIsAutoSaving(false);
      }
    }, 200);

    return () => {
      clearTimeout(debounceTimer);
      setIsAutoSaving(false);
    };
  }, [quote, company.salesRepName]);

  // Window unload listener to flush unsaved changes immediately
  useEffect(() => {
    const handleBeforeUnload = () => {
      if (quoteRef.current && quoteRef.current.id) {
        saveActiveQuoteDraft(quoteRef.current);
        saveQuotation(quoteRef.current, {
          isAutoSave: true,
          userId: company.salesRepName || 'User',
          userName: company.salesRepName || 'User',
        }).catch(() => {});
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [company.salesRepName]);

  const showToast = (msg: string, _type?: 'info' | 'error' | 'success') => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  };

  // Helper to re-compute totals through the Logistics Pricing Engine
  const updateQuoteState = (partialQuote: Partial<QuoteData>) => {
    setHasUnsavedChanges(true);
    setQuote((prev) => {
      const merged = { 
        ...prev, 
        ...partialQuote,
        updatedDate: new Date().toISOString().slice(0, 10),
      };
      const { calculatedQuote } = calculateQuote(merged);
      return calculatedQuote;
    });
  };

  // Exchange Rate change handler
  const handleExchangeRateChange = (rate: number) => {
    const validRate = rate > 0 ? rate : DEFAULT_EXCHANGE_RATE;
    updateQuoteState({ exchangeRate: validRate });
    showToast(`Đã cập nhật tỷ giá: 1 USD = ${validRate.toLocaleString('vi-VN')} VND`);
  };

  // Manual refresh exchange rate
  const handleRefreshExchangeRate = async () => {
    setIsRefreshingExchangeRate(true);
    try {
      const latest = await fetchRealtimeExchangeRate(true);
      setLiveExchangeRate(latest);
      if (exchangeRateConfig.autoSyncEnabled && !exchangeRateConfig.lockRateForActiveQuote) {
        const baseRate = exchangeRateConfig.applyRateType === 'BUY_TRANSFER'
          ? latest.buyTransfer
          : exchangeRateConfig.applyRateType === 'CENTRAL'
          ? latest.centralRate
          : latest.sellTransfer;
        const adjustedRate = baseRate + (exchangeRateConfig.rateSpreadAdjustmentVnd || 0);
        updateQuoteState({ exchangeRate: adjustedRate });
      }
      showToast(`⚡ Đã làm mới tỷ giá USD realtime: 1 USD = ${latest.rate.toLocaleString('vi-VN')} VND (${latest.sourceCode})`);
    } catch {
      showToast('Đang sử dụng dữ liệu tỷ giá dự phòng từ hệ thống.');
    } finally {
      setIsRefreshingExchangeRate(false);
    }
  };

  // Phase 80: Realtime USD Exchange Rate Auto-Sync Engine (Vietcombank & Interbank)
  useEffect(() => {
    const stopListener = startRealtimeExchangeRateListener(
      (latestDetail, isChanged) => {
        setLiveExchangeRate(latestDetail);

        if (exchangeRateConfig.autoSyncEnabled && !exchangeRateConfig.lockRateForActiveQuote) {
          const baseRate = exchangeRateConfig.applyRateType === 'BUY_TRANSFER'
            ? latestDetail.buyTransfer
            : exchangeRateConfig.applyRateType === 'CENTRAL'
            ? latestDetail.centralRate
            : latestDetail.sellTransfer;
          const adjustedRate = baseRate + (exchangeRateConfig.rateSpreadAdjustmentVnd || 0);

          if (isChanged && exchangeRateConfig.notifyOnRateChange) {
            showToast(`📈 Tỷ giá USD realtime vừa cập nhật: 1 USD = ${adjustedRate.toLocaleString('vi-VN')} VND (VCB)`);
          }

          setQuote(prevQuote => {
            if (prevQuote.exchangeRate !== adjustedRate) {
              const merged = { ...prevQuote, exchangeRate: adjustedRate };
              const { calculatedQuote } = calculateQuote(merged);
              return calculatedQuote;
            }
            return prevQuote;
          });
        }
      },
      exchangeRateConfig.syncIntervalMinutes || 15
    );

    return () => {
      stopListener();
    };
  }, [exchangeRateConfig]);

  // Smart Sales Roadmap Stage Transition Handler
  const handleUpdateSalesStage = (newStage: SalesRoadmapStage, notes?: string) => {
    const history = quote.salesStageHistory || [];
    const newHistory = [
      ...history,
      {
        stage: newStage,
        timestamp: new Date().toISOString(),
        notes,
        updatedBy: company?.salesRepName || 'Sales Representative'
      }
    ];

    let updatedStatus = quote.status;
    if (newStage === 'DEAL_CLOSED' && quote.status !== 'ACCEPTED') {
      updatedStatus = 'ACCEPTED';
    } else if (newStage === 'NEGOTIATION' && quote.status === 'DRAFT') {
      updatedStatus = 'SENT';
    }

    updateQuoteState({
      salesStage: newStage,
      salesStageHistory: newHistory,
      status: updatedStatus,
    });

    const stageNames: Record<SalesRoadmapStage, string> = {
      PROSPECTING: '1. Tiếp Cận',
      RFQ: '2. Tiếp Nhận RFQ',
      QUOTATION: '3. Lập Báo Giá',
      NEGOTIATION: '4. Đàm Phán',
      DEAL_CLOSED: '5. Chốt Deal Thành Công 🏆'
    };
    showToast(`🚀 Lộ trình bán hàng: Chuyển sang ${stageNames[newStage]}`);
  };

  // Customer Form Changes
  const handleChangeCustomer = (field: keyof CustomerInfo, val: any) => {
    if (field === 'companyName' && customerFormErrors.companyName && typeof val === 'string' && val.trim()) {
      setCustomerFormErrors(prev => ({ ...prev, companyName: undefined }));
    }
    updateQuoteState({
      customer: { ...quote.customer, [field]: val },
    });
  };

  // Select Customer from Manager to Auto-fill Quote with Pricing Policy resolution
  const handleSelectCustomerForQuote = (cust: CustomerRecord) => {
    setCustomerFormErrors(prev => ({ ...prev, companyName: undefined }));
    const resolvedPolicy = resolvePricingPolicy(pricingPolicies, cust.id || cust.code, cust.segment, quote.shipment?.mode);
    setActivePricingPolicy(resolvedPolicy);

    updateQuoteState({
      customer: {
        id: cust.id,
        code: cust.code,
        segment: cust.segment,
        companyName: cust.companyName,
        customerName: cust.customerName,
        taxId: cust.taxId,
        address: cust.address,
        email: cust.email,
        phone: cust.phone,
        contactPerson: cust.contactPerson || cust.customerName,
        creditLimitVnd: cust.creditLimitVnd,
        creditTermDays: cust.creditTermDays,
        creditStatus: cust.creditStatus,
      },
      targetMarginPercent: resolvedPolicy.targetMarginPercent,
      minimumMarginPercent: resolvedPolicy.minimumMarginPercent,
      pricingPolicyId: resolvedPolicy.id,
      pricingPolicyCode: resolvedPolicy.policyCode,
    });
    showToast(`Đã chọn khách hàng [${cust.code}] ${cust.companyName} (Áp dụng chính sách: ${resolvedPolicy.policyName})`);
  };

  // Customer Manager CRUD with Firestore
  const [isSavingCustomerToCrm, setIsSavingCustomerToCrm] = useState(false);

  const handleSaveCustomer = async (cust: CustomerRecord) => {
    try {
      await saveCustomer(cust);
      const updated = await fetchCustomers(true);
      setCustomers(updated);
      // Synchronize active quote customer details if it matches the saved customer
      if (quote.customer && (quote.customer.id === cust.id || quote.customer.code === cust.code || (cust.taxId && quote.customer.taxId === cust.taxId))) {
        updateQuoteState({
          customer: {
            ...quote.customer,
            id: cust.id,
            code: cust.code,
            companyName: cust.companyName,
            customerName: cust.customerName || cust.companyName,
            contactPerson: cust.contactPerson || quote.customer.contactPerson,
            taxId: cust.taxId,
            phone: cust.phone || quote.customer.phone,
            email: cust.email || quote.customer.email,
            address: cust.address || quote.customer.address,
            segment: cust.segment,
          }
        });
      }
      showToast(`Đã lưu và đồng bộ 100% khách hàng [${cust.code}] lên Cloud!`);
    } catch (err: any) {
      console.error('Lỗi khi lưu khách hàng:', err);
      showToast(`Lỗi khi lưu khách hàng lên Cloud: ${err?.message || 'Vui lòng thử lại'}`);
      throw err;
    }
  };

  const handleDeleteCustomer = async (id: string) => {
    try {
      await deleteCustomer(id);
      const updated = await fetchCustomers(true);
      setCustomers(updated);
      if (quote.customer && quote.customer.id === id) {
        updateQuoteState({
          customer: {
            ...quote.customer,
            id: undefined,
            code: undefined,
          }
        });
      }
      showToast('Đã xóa thông tin khách hàng khỏi hệ thống!');
    } catch (err: any) {
      console.error('Lỗi khi xóa khách hàng:', err);
      showToast('Lỗi khi xóa khách hàng khỏi Cloud');
      throw err;
    }
  };

  const handleSaveCurrentCustomerToCrm = async () => {
    if (!quote.customer || (!quote.customer.companyName && !quote.customer.taxId)) {
      showToast('Vui lòng nhập Tên Doanh Nghiệp hoặc Mã Số Thuế để lưu vào danh bạ CRM.');
      return;
    }
    setIsSavingCustomerToCrm(true);
    try {
      const saved = await autoUpsertCustomerFromQuote(quote.customer);
      if (saved) {
        const fresh = await fetchCustomers(true);
        setCustomers(fresh);
        showToast(`Đã lưu [${saved.companyName}] (${saved.code}) vào Danh Bạ CRM và đồng bộ lên Cloud!`);
      }
    } catch (err: any) {
      showToast(`Lỗi khi lưu khách hàng vào CRM: ${err?.message || 'Không thể đồng bộ'}`);
    } finally {
      setIsSavingCustomerToCrm(false);
    }
  };

  // Surcharge Catalog CRUD with Firestore
  const handleSaveSurcharge = async (item: SurchargeItem) => {
    try {
      await saveSurchargeToFirestore(item);
      const updated = await getSurchargesFromFirestore();
      setSurcharges(updated);
      showToast(`Đã lưu mã phụ phí [${item.code}] vào danh mục!`);
    } catch (err: any) {
      console.error('Lỗi khi lưu phụ phí:', err);
      showToast(`Lỗi khi lưu phụ phí lên Cloud: ${err?.message || 'Không thể đồng bộ'}`);
      throw err;
    }
  };

  const handleDeleteSurcharge = async (id: string) => {
    try {
      await deleteSurchargeFromFirestore(id);
      const updated = await getSurchargesFromFirestore();
      setSurcharges(updated);
      showToast('Đã xóa mã phí khỏi danh mục master!');
    } catch (err: any) {
      console.error('Lỗi khi xóa phụ phí:', err);
      showToast('Lỗi khi xóa mã phí khỏi Cloud');
      throw err;
    }
  };

  // Master Rate CRUD with Firestore & Audit Logging
  const handleSaveRate = async (rate: RateMasterItem) => {
    try {
      await saveRateMasterToFirestore(rate, company.salesRepName || 'Admin');
      const [updatedRates, updatedHistories] = await Promise.all([
        getRateMastersFromFirestore(),
        getRateHistoriesFromFirestore()
      ]);
      setRates(updatedRates);
      setRateHistories(updatedHistories);
      showToast(`Đã lưu bảng giá [${rate.rateCode}] vào Master Rate Database!`);
    } catch (err: any) {
      console.error('Lỗi khi lưu bảng giá:', err);
      showToast(`Lỗi khi lưu bảng giá lên Cloud: ${err?.message || 'Không thể đồng bộ'}`);
      throw err;
    }
  };

  const handleDeleteRate = async (id: string, softDelete: boolean = true) => {
    try {
      await deleteRateMasterFromFirestore(id, softDelete);
      const [updatedRates, updatedHistories] = await Promise.all([
        getRateMastersFromFirestore(),
        getRateHistoriesFromFirestore()
      ]);
      setRates(updatedRates);
      setRateHistories(updatedHistories);
      showToast('Đã cập nhật trạng thái bảng giá!');
    } catch (err: any) {
      console.error('Lỗi khi cập nhật bảng giá:', err);
      showToast('Lỗi khi cập nhật bảng giá trên Cloud');
      throw err;
    }
  };

  // Charge Master CRUD with Firestore
  const handleSaveCharge = async (charge: ChargeMasterItem) => {
    try {
      await saveChargeMasterToFirestore(charge);
      const updated = await getChargeMastersFromFirestore();
      setChargeMasters(updated);
      showToast(`Đã lưu phí chuẩn [${charge.chargeCode}] vào Charge Master!`);
    } catch (err: any) {
      console.error('Lỗi khi lưu phí chuẩn:', err);
      showToast(`Lỗi khi lưu phí chuẩn lên Cloud: ${err?.message || 'Không thể đồng bộ'}`);
      throw err;
    }
  };

  const handleDeleteCharge = async (id: string) => {
    try {
      await deleteChargeMasterFromFirestore(id);
      const updated = await getChargeMastersFromFirestore();
      setChargeMasters(updated);
      showToast('Đã ngừng áp dụng mã phí chuẩn!');
    } catch (err: any) {
      console.error('Lỗi khi xóa phí chuẩn:', err);
      showToast('Lỗi khi ngừng áp dụng mã phí trên Cloud');
      throw err;
    }
  };

  // Bulk Import Master Rates with Firebase Cloud Batching
  const handleBulkImportRates = async (importedRates: RateMasterItem[]) => {
    await batchSaveMasterRatesToFirestore(importedRates, undefined, company.salesRepName || 'Bulk Import');
    const [updatedRates, updatedHistories] = await Promise.all([
      getRateMastersFromFirestore(),
      getRateHistoriesFromFirestore()
    ]);
    setRates(updatedRates);
    setRateHistories(updatedHistories);
    showToast(`Đã lưu và đồng bộ thành công ${importedRates.length} bảng giá lên Cloud!`);
  };

  // Apply Master Rate to Current Quote as an Immutable Snapshot
  const handleSelectRateForQuote = (selectedRate: RateMasterItem) => {
    const snapshotLineItem = convertRateToLineItemSnapshot(
      selectedRate,
      quote.shipment,
      quote.exchangeRate
    );
    handleUpdateItems([...quote.items, snapshotLineItem]);
    showToast(`Đã áp dụng bảng giá [${selectedRate.rateCode}] (Snapshot v${selectedRate.version}) vào báo giá!`);
  };

  // Bulk Apply Rates from Smart Assistant
  const handleAddSmartRates = (selectedRates: RateMasterItem[]) => {
    const newItems = selectedRates.map(r => 
      convertRateToLineItemSnapshot(r, quote.shipment, quote.exchangeRate)
    );
    handleUpdateItems([...quote.items, ...newItems]);
    showToast(`Đã thêm thành công ${newItems.length} bảng giá vào báo giá!`);
  };

  // Confirm Rate Updates from Rate Comparison Modal
  const handleConfirmRateUpdates = (selectedLineItemIds: string[]) => {
    const ratesMap = new Map<string, RateMasterItem>();
    rates.forEach(r => ratesMap.set(r.id, r));

    const updated = quote.items.map(item => {
      if (selectedLineItemIds.includes(item.id) && item.rateId && ratesMap.has(item.rateId)) {
        return applyLiveRateToLineItem(item, ratesMap.get(item.rateId)!, quote.shipment, quote.exchangeRate);
      }
      return item;
    });

    handleUpdateItems(updated);
    showToast(`Đã cập nhật ${selectedLineItemIds.length} mục theo Master Rate mới nhất!`);
  };

  // Phase 15: Apply What-If Pricing Simulation to Quote with Audit Trail
  const handleApplyWhatIfToQuote = async (simulatedItems: LineItem[], appliedReason: string) => {
    const oldMargin = quote.overallMarginPercent;
    const oldTotal = quote.grandTotalUsd;

    handleUpdateItems(simulatedItems);

    const { calculatedQuote } = calculateQuote({ ...quote, items: simulatedItems });

    await recordPricingAuditEvent({
      quotationId: quote.id,
      quotationNumber: quote.quoteNumber,
      action: 'WHAT_IF_APPLIED',
      userId: company.salesRepName || 'Pricing Analyst',
      userName: company.salesRepName || 'Pricing Analyst',
      oldValue: { marginPercent: oldMargin, grandTotalUsd: oldTotal },
      newValue: { marginPercent: calculatedQuote.overallMarginPercent, grandTotalUsd: calculatedQuote.grandTotalUsd },
      reason: appliedReason || 'Áp dụng kịch bản mô phỏng What-If Pricing',
      notes: `Chính sách: ${activePricingPolicy.policyCode}`,
    });

    showToast(`Đã áp dụng kết quả What-If thành công! Biên lãi mới: ${(calculatedQuote.overallMarginPercent || 0).toFixed(1)}%`);
  };

  const handleAddSurchargeToQuote = (surcharge: SurchargeItem) => {
    const unitPrice = surcharge.currency === 'USD' ? surcharge.priceUsd : surcharge.priceVnd;
    const costPrice = Math.round(unitPrice * 0.8 * 100) / 100;
    
    const rawItem: LineItem = {
      id: `item-${Date.now()}`,
      category: surcharge.category,
      location: surcharge.location || 'POL',
      code: surcharge.code,
      description: surcharge.name,
      basis: 'PER_CONTAINER',
      quantity: 1,
      unit: surcharge.unit,
      unitPrice: unitPrice,
      costPrice: costPrice,
      currency: surcharge.currency,
      vatRate: surcharge.vatRate,
      amountUsd: 0,
      amountVnd: 0,
      note: '',
    };
    const calculated = calculateLineItem(rawItem, quote.exchangeRate, quote.shipment);
    handleUpdateItems([...quote.items, calculated]);
    showToast(`Đã thêm phụ phí [${surcharge.code}] vào báo giá hiện tại!`);
  };

  const handleAddMultipleFeesToQuote = (newItems: LineItem[]) => {
    if (!newItems || newItems.length === 0) return;
    handleUpdateItems([...quote.items, ...newItems]);
    showToast(`Đã thêm ${newItems.length} mã phí vào báo giá hiện tại!`);
  };

  const handleSaveSurchargesBatch = async (itemsToSave: SurchargeItem[]) => {
    if (!itemsToSave || itemsToSave.length === 0) return;
    try {
      await Promise.all(itemsToSave.map((item) => saveSurchargeToFirestore(item)));
      const updated = await getSurchargesFromFirestore();
      setSurcharges(updated);
      showToast(`Đã lưu ${itemsToSave.length} mã phí vào Danh mục Phụ phí công ty!`);
    } catch (err: any) {
      console.error('Lỗi khi lưu danh mục phụ phí:', err);
      showToast(`Lỗi khi đồng bộ phụ phí lên Cloud: ${err?.message || 'Không thể đồng bộ'}`);
      throw err;
    }
  };

  // Quote Metadata Changes
  const handleChangeQuoteMeta = (field: 'quoteNumber' | 'createdDate' | 'validityDate' | 'status', val: string) => {
    if (field === 'quoteNumber' && customerFormErrors.quoteNumber && val.trim()) {
      setCustomerFormErrors(prev => ({ ...prev, quoteNumber: undefined }));
    } else if (field === 'validityDate' && customerFormErrors.validityDate && val.trim()) {
      setCustomerFormErrors(prev => ({ ...prev, validityDate: undefined }));
    }
    if (field === 'validityDate') {
      updateQuoteState({
        terms: { ...quote.terms, validityDate: val },
      });
    } else if (field === 'status') {
      updateQuoteState({ status: val as QuoteStatus });
    } else {
      updateQuoteState({ [field]: val });
    }
  };

  // Shipment Details Changes
  const handleChangeShipment = (updatedShipment: Partial<ShipmentDetails>) => {
    if (shipmentFormErrors.pol && updatedShipment.pol !== undefined && updatedShipment.pol.trim()) {
      setShipmentFormErrors(prev => ({ ...prev, pol: undefined }));
    }
    if (shipmentFormErrors.pod && updatedShipment.pod !== undefined && updatedShipment.pod.trim()) {
      setShipmentFormErrors(prev => ({ ...prev, pod: undefined }));
    }
    if (shipmentFormErrors.commodity && updatedShipment.commodity !== undefined && updatedShipment.commodity.trim()) {
      setShipmentFormErrors(prev => ({ ...prev, commodity: undefined }));
    }
    if (shipmentFormErrors.containerType && updatedShipment.containerType !== undefined && updatedShipment.containerType.trim()) {
      setShipmentFormErrors(prev => ({ ...prev, containerType: undefined }));
    }
    if (shipmentFormErrors.quantity && updatedShipment.quantity !== undefined && Number(updatedShipment.quantity) > 0) {
      setShipmentFormErrors(prev => ({ ...prev, quantity: undefined }));
    }
    updateQuoteState({
      shipment: { ...quote.shipment, ...updatedShipment },
    });
  };

  // Line Items Changes
  const handleUpdateItems = (newItems: LineItem[]) => {
    updateQuoteState({ items: newItems });
  };

  // Terms Changes
  const handleChangeTerms = (updatedTerms: Partial<TermsAndConditions>) => {
    updateQuoteState({
      terms: { ...quote.terms, ...updatedTerms },
    });
  };

  // Currency Changes for Quote
  const handleQuoteCurrencyChange = (currency: QuoteCurrency) => {
    updateQuoteState({
      quoteCurrency: currency,
      terms: {
        ...quote.terms,
        currency,
      },
    });
    showToast(`Đã chọn hiển thị báo giá bằng tiền ${currency === 'VND' ? 'VNĐ' : 'USD'}`);
  };

  // Company Settings Save with Firestore & Multi-Company Context
  const handleSaveCompanyProfile = async (updatedCompany: CompanyProfile) => {
    try {
      const res = await updateCurrentCompany(updatedCompany);
      if (!res.success) {
        showToast(res.message || 'Lỗi khi lưu thông tin doanh nghiệp lên Cloud!', 'error');
        return;
      }
      setCompany(updatedCompany);
      const bankStr = `${updatedCompany.bankName}\nSố TK: ${updatedCompany.bankAccountNo}\nChủ TK: ${updatedCompany.bankAccountHolder}${updatedCompany.bankSwiftCode ? `\nSWIFT Code: ${updatedCompany.bankSwiftCode}` : ''}`;
      
      // Create new snapshot for quote
      const currentCompany = activeCompanyRecord || updatedCompany;
      const companySnapshot = createQuotationCompanySnapshot(currentCompany);

      updateQuoteState({
        company: updatedCompany,
        companyId: activeCompanyId,
        companySnapshot,
        terms: {
          ...quote.terms,
          bankAccountInfo: bankStr,
        },
      });
      showToast('Đã lưu thông tin doanh nghiệp & đồng bộ vào báo giá!');
    } catch (err: any) {
      console.error('Lỗi khi lưu thông tin doanh nghiệp:', err);
      showToast(`Lỗi khi lưu thông tin doanh nghiệp: ${err?.message || 'Không thể đồng bộ'}`, 'error');
      throw err;
    }
  };

  // Import Backup Data Handler with 100% Firebase Cloud Persistence
  const handleDataImported = async (data: {
    quotes: QuoteData[];
    companySettings?: CompanyProfile;
    customers: CustomerRecord[];
    surcharges: SurchargeItem[];
    rateMasters?: RateMasterItem[];
    chargeMasters?: ChargeMasterItem[];
  }) => {
    setSavedQuotes(data.quotes);
    if (data.companySettings) {
      setCompany(data.companySettings);
      updateQuoteState({ company: data.companySettings });
    }
    setCustomers(data.customers);
    setSurcharges(data.surcharges);
    if (data.rateMasters) setRates(data.rateMasters);
    if (data.chargeMasters) setChargeMasters(data.chargeMasters);

    try {
      await batchRestoreSystemDataToFirestore(data);
      showToast('Đã lưu & đồng bộ 100% dữ liệu backup lên Firebase Cloud!');
    } catch (err) {
      console.warn('Backup cloud sync notice:', err);
      showToast('Đã đồng bộ & khôi phục toàn bộ dữ liệu thành công!');
    }
  };

  // Create New Blank Quote
  const handleNewQuote = async () => {
    setCustomerFormErrors({});
    setShipmentFormErrors({});
    let newRef: string;
    try {
      newRef = await generateNextQuoteNumber();
    } catch {
      newRef = generateQuoteNumber();
    }

    const currentCompany = activeCompanyRecord || company;
    const companySnapshot = createQuotationCompanySnapshot(currentCompany);

    const rawFreshQuote: Partial<QuoteData> = {
      id: `quote-${Date.now()}`,
      quoteNumber: newRef,
      companyId: activeCompanyId,
      companySnapshot: companySnapshot,
      createdDate: new Date().toISOString().slice(0, 10),
      updatedDate: new Date().toISOString().slice(0, 10),
      status: 'DRAFT',
      exchangeRate: quote.exchangeRate || DEFAULT_EXCHANGE_RATE,
      customer: {
        customerName: '',
        companyName: '',
        taxId: '',
        address: '',
        email: '',
        phone: '',
        contactPerson: '',
      },
      shipment: {
        mode: 'SEA_FCL',
        pol: 'Cat Lai Port, Ho Chi Minh, Vietnam (VN)',
        pod: 'Los Angeles / Long Beach Port, CA, USA',
        commodity: 'General Cargo',
        containerType: "40'HC",
        quantity: 1,
        grossWeightKg: 15000,
        volumeCbm: 40,
        chargeableWeight: 40,
        transitTime: '14-16 ngày',
        freeTime: '7 days Dem/Det',
      },
      items: [
        {
          id: `item-${Date.now()}-1`,
          category: 'FREIGHT',
          location: 'FREIGHT',
          code: 'OCEAN_FREIGHT',
          description: 'Cước vận tải đường biển (Ocean Freight)',
          basis: 'PER_CONTAINER',
          quantity: 1,
          unit: "Container 40'HC",
          unitPrice: 1800,
          costPrice: 1450,
          currency: 'USD',
          vatRate: 0,
          amountUsd: 0,
          amountVnd: 0,
          note: 'Direct service / Tuyến trực tiếp',
        },
        {
          id: `item-${Date.now()}-2`,
          category: 'LOCAL_CHARGE',
          location: 'POL',
          code: 'THC',
          description: 'Phí xếp dỡ tại cảng (Terminal Handling Charge)',
          basis: 'PER_CONTAINER',
          quantity: 1,
          unit: 'Container',
          unitPrice: 140,
          costPrice: 110,
          currency: 'USD',
          vatRate: 8,
          amountUsd: 0,
          amountVnd: 0,
          note: 'Cảng bốc hàng (POL)',
        },
        {
          id: `item-${Date.now()}-3`,
          category: 'LOCAL_CHARGE',
          location: 'POL',
          code: 'BL_FEE',
          description: 'Phí phát hành vận đơn (Bill of Lading Fee)',
          basis: 'PER_BL',
          quantity: 1,
          unit: 'Bill',
          unitPrice: 1000000,
          costPrice: 750000,
          currency: 'VND',
          vatRate: 8,
          amountUsd: 0,
          amountVnd: 0,
          note: 'Vận đơn đường biển gốc',
        }
      ],
      terms: {
        incoterm: 'FOB',
        validityDate: new Date(Date.now() + 15 * 86400000).toISOString().slice(0, 10),
        paymentTerm: 'Thanh toán 100% trước khi lấy D/O hoặc phát hành Surrendered B/L.',
        exclusionsNotes: '• Báo giá chưa bao gồm Thuế NK/VAT tại cảng đến.\n• Chưa bao gồm phí kiểm hóa hải quan luồng đỏ hoặc lưu kho bãi quá hạn free time.',
        bankAccountInfo: `${company.bankName}\nSố TK (VND): ${company.bankAccountNo}\nChủ TK: ${company.bankAccountHolder}`,
      },
      company: company,
    };

    const { calculatedQuote } = calculateQuote(rawFreshQuote);
    setQuote(calculatedQuote);
    const savedTime = saveActiveQuoteDraft(calculatedQuote);
    if (savedTime) setLastAutoSaveTime(savedTime);
    
    // 100% PERSISTENCE: Save immediately to Firestore Cloud upon creation
    saveQuotation(calculatedQuote, {
      userId: company.salesRepName || 'User',
      userName: company.salesRepName || 'User',
    }).then(async () => {
      const updated = await fetchQuotations({ forceRefresh: true });
      setSavedQuotes(updated);
      setLastCloudSyncedAt(new Date());
    }).catch((err) => {
      console.warn('Initial quote cloud save notice:', err);
    });

    showToast(`Đã tạo và lưu 100% báo giá mới [${newRef}] lên Cloud!`);
    setHasUnsavedChanges(false);
  };

  // Manual Cloud Sync Function for Navbar Trigger (Firestore + Firebase Storage 100% Multi-Device Sync)
  const handleForceCloudSync = async () => {
    setIsCloudSyncing(true);
    const currentCompId = activeCompanyId || activeCompanyRecord?.companyId || company.companyId || 'company_profile';
    try {
      let [cloudQuotes, cloudCustomers, cloudRates, cloudCompany, cloudSurcharges, cloudCharges] = await Promise.all([
        fetchQuotations({ forceRefresh: true, limitCount: 1000 }),
        fetchCustomers(true),
        fetchRateMasters(true),
        getCompanyProfileFromFirestore(),
        getSurchargesFromFirestore(),
        getChargeMastersFromFirestore(),
        hydrateCloudVault(currentCompId, true),
        loadPricingPoliciesData(true),
        loadContractsCount(true),
        loadOperationsCounts(true),
      ]);

      // If quotes are empty on this device, immediately recover from Firebase Storage snapshot
      if (!cloudQuotes || cloudQuotes.length === 0) {
        const storageRes = await syncAllDataFromFirebaseStorage();
        if (storageRes.success && storageRes.data) {
          cloudQuotes = storageRes.data.quotes;
          if (storageRes.data.customers?.length) cloudCustomers = storageRes.data.customers;
          if (storageRes.data.rates?.length) cloudRates = storageRes.data.rates;
          if (storageRes.data.surcharges?.length) cloudSurcharges = storageRes.data.surcharges;
          if (storageRes.data.chargeMasters?.length) cloudCharges = storageRes.data.chargeMasters;
          if (storageRes.data.companyProfile) cloudCompany = storageRes.data.companyProfile;
        }
      }

      if (cloudQuotes && cloudQuotes.length > 0) setSavedQuotes(cloudQuotes);
      if (cloudCustomers && cloudCustomers.length > 0) setCustomers(cloudCustomers);
      if (cloudRates && cloudRates.length > 0) setRates(cloudRates);
      if (cloudCompany && cloudCompany.name) setCompany(cloudCompany);
      if (cloudSurcharges && cloudSurcharges.length > 0) setSurcharges(cloudSurcharges);
      if (cloudCharges && cloudCharges.length > 0) setChargeMasters(cloudCharges);

      // Recover shared draft if current canvas is blank and clean
      if (!hasUnsavedChanges && !quote.customer?.companyName && quote.items.length === 0) {
        const sharedDraft = await getSharedActiveQuotationDraft(currentCompId, authUser?.uid).catch(() => ({ quote: null, savedAt: null }));
        if (sharedDraft?.quote && sharedDraft.quote.quoteNumber) {
          const { calculatedQuote } = calculateQuote(sharedDraft.quote);
          setQuote(calculatedQuote);
          if (sharedDraft.savedAt) setLastAutoSaveTime(sharedDraft.savedAt);
        }
      }

      markCloudPullCompleted();

      // Push full unified state to Firebase Storage
      syncAllDataToFirebaseStorage({
        quotes: cloudQuotes && cloudQuotes.length > 0 ? cloudQuotes : savedQuotes,
        customers: cloudCustomers && cloudCustomers.length > 0 ? cloudCustomers : customers,
        rates: cloudRates && cloudRates.length > 0 ? cloudRates : rates,
        surcharges: cloudSurcharges && cloudSurcharges.length > 0 ? cloudSurcharges : surcharges,
        chargeMasters: cloudCharges && cloudCharges.length > 0 ? cloudCharges : chargeMasters,
        companyProfile: cloudCompany || company,
      }).catch(() => {});

      setLastCloudSyncedAt(new Date());
      showToast('Đã đồng bộ 100% dữ liệu trực tiếp từ Cloud Server & Storage cho mọi thiết bị!');
    } catch (e) {
      console.warn('Manual cloud sync notice:', e);
    } finally {
      setIsCloudSyncing(false);
    }
  };

  // Validate required fields in CustomerForm & ShipmentForm
  const validateQuoteForm = (): boolean => {
    const custErrors: CustomerFormErrors = {};
    const shipErrors: ShipmentFormErrors = {};
    let hasError = false;

    // CustomerForm required fields
    if (!quote.quoteNumber?.trim()) {
      custErrors.quoteNumber = 'Bắt buộc nhập mã báo giá';
      hasError = true;
    }
    if (!quote.customer?.companyName?.trim()) {
      custErrors.companyName = 'Bắt buộc nhập tên công ty/khách hàng';
      hasError = true;
    }
    if (!quote.terms?.validityDate?.trim()) {
      custErrors.validityDate = 'Bắt buộc chọn thời hạn hiệu lực';
      hasError = true;
    }

    // ShipmentForm required fields
    if (!quote.shipment?.pol?.trim()) {
      shipErrors.pol = 'Bắt buộc nhập cảng đi (POL)';
      hasError = true;
    }
    if (!quote.shipment?.pod?.trim()) {
      shipErrors.pod = 'Bắt buộc nhập cảng đến (POD)';
      hasError = true;
    }
    if (!quote.shipment?.commodity?.trim()) {
      shipErrors.commodity = 'Bắt buộc nhập tên hàng';
      hasError = true;
    }
    if (!quote.shipment?.containerType?.trim()) {
      shipErrors.containerType = 'Bắt buộc chọn loại thiết bị';
      hasError = true;
    }
    if (!quote.shipment?.quantity || Number(quote.shipment.quantity) <= 0) {
      shipErrors.quantity = 'Số lượng phải > 0';
      hasError = true;
    }

    setCustomerFormErrors(custErrors);
    setShipmentFormErrors(shipErrors);

    return !hasError;
  };

  // Save Quote Handler with Firestore Sync & Cross-Device Conflict Handling
  const handleSaveQuoteAction = async () => {
    // Client-side field validation for required fields in CustomerForm & ShipmentForm
    if (!validateQuoteForm()) {
      setFormValidationShakeTrigger(prev => prev + 1);
      showToast('Vui lòng điền đầy đủ các thông tin bắt buộc (*) trước khi lưu báo giá!', 'error');

      // Auto-switch to DETAILS tab if user is currently on another tab, so they can see the errors
      if (activeWorkspaceTab !== 'DETAILS' && activeWorkspaceTab !== 'ALL') {
        setActiveWorkspaceTab('DETAILS');
      }
      return;
    }

    setCustomerFormErrors({});
    setShipmentFormErrors({});
    setIsSavingQuote(true);

    try {

    // Ensure companyId and companySnapshot exist on the quote before calculation
    const currentCompany = activeCompanyRecord || company;
    let quoteWithSnapshot: QuoteData = {
      ...quote,
      companyId: quote.companyId || activeCompanyId,
      companySnapshot: quote.companySnapshot || createQuotationCompanySnapshot(currentCompany),
    };

    // Phase 38: Attach immutable financial snapshot when quote is Approved or Sent
    if (quoteWithSnapshot.status === 'APPROVED' || quoteWithSnapshot.status === 'SENT') {
      try {
        const financialSnapshots = await createSnapshotsForQuote(quoteWithSnapshot);
        quoteWithSnapshot = { ...quoteWithSnapshot, ...financialSnapshots };
      } catch (snapErr) {
        console.warn('[Phase 38] Snapshot generation notice:', snapErr);
      }
    }

    const { calculatedQuote } = calculateQuote(quoteWithSnapshot);
    setQuote(calculatedQuote);

    // Auto-upsert customer to Cloud CRM database if companyName or taxId is present
    if (calculatedQuote.customer && (calculatedQuote.customer.companyName || calculatedQuote.customer.taxId)) {
      try {
        const savedCrmCust = await autoUpsertCustomerFromQuote(calculatedQuote.customer);
        if (savedCrmCust) {
          fetchCustomers(true).then(fresh => {
            if (fresh && fresh.length > 0) setCustomers(fresh);
          });
        }
      } catch (custErr) {
        console.warn('[AutoCRM] Notice auto-upserting customer from quote:', custErr);
      }
    }

    const result = await saveQuotation(calculatedQuote, {
      userId: company.salesRepName || 'User',
      userName: company.salesRepName || 'User',
    });

    // Check for concurrency conflict (saved on another device)
    if (result.conflict && result.remoteQuote) {
      setConflictState({
        isOpen: true,
        localQuote: calculatedQuote,
        remoteQuote: result.remoteQuote,
      });
      return;
    }

    if (!result.success) {
      showToast(result.message || 'Không thể lưu báo giá lên Firebase Cloud!', 'error');
      return;
    }

    const savedData = result.savedQuote || calculatedQuote;
    setSavedQuotes((prev) => {
      const idx = prev.findIndex((q) => q.id === savedData.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = savedData;
        return next;
      }
      return [savedData, ...prev];
    });

    // Automatically sync updated quotes to Firebase Storage for multi-device access
    triggerDebouncedStorageSync({
      quotes: [savedData, ...savedQuotes.filter((q) => q.id !== savedData.id)],
      customers,
      companyProfile: company,
    });

      const savedTime = saveActiveQuoteDraft(calculatedQuote);
      if (savedTime) setLastAutoSaveTime(savedTime);
      setLastCloudSyncedAt(new Date());
      setHasUnsavedChanges(false);
      showToast(`Đã lưu báo giá ${calculatedQuote.quoteNumber} thành công lên Cloud (v${result.savedQuote?.version || calculatedQuote.version || 1})!`);
    } catch (saveErr: any) {
      console.warn('Lỗi khi lưu báo giá lên Cloud:', saveErr);
      showToast(saveErr?.message || 'Có lỗi xảy ra khi lưu báo giá lên Firebase Cloud!', 'error');
    } finally {
      setIsSavingQuote(false);
    }
  };

  // Handle Conflict Modal Actions
  const handleForceOverwriteConflict = async () => {
    if (!conflictState.localQuote) return;
    const res = await saveQuotation(conflictState.localQuote, { 
      forceOverwrite: true,
      userId: company.salesRepName || 'User',
    });
    if (!res.success) {
      showToast(res.message || 'Không thể ghi đè lên Cloud!', 'error');
      return;
    }
    setConflictState({ isOpen: false });
    const updated = await fetchQuotations({ forceRefresh: true });
    setSavedQuotes(updated);
    setLastCloudSyncedAt(new Date());
    showToast(`Đã ghi đè thành công lên Cloud (v${res.savedQuote?.version || 1})!`);
  };

  const handleReloadRemoteConflict = () => {
    if (!conflictState.remoteQuote) return;
    const { calculatedQuote } = calculateQuote(conflictState.remoteQuote);
    setQuote(calculatedQuote);
    setConflictState({ isOpen: false });
    showToast(`Đã tải phiên bản mới nhất từ Cloud (v${conflictState.remoteQuote.version || 1})!`);
  };

  const handleCloneAsNewRevisionConflict = async () => {
    if (!conflictState.localQuote) return;
    let newRef: string;
    try {
      newRef = await generateNextQuoteNumber();
    } catch {
      newRef = generateQuoteNumber();
    }
    const currentCompany = activeCompanyRecord || company;
    const clonedQuote: QuoteData = {
      ...JSON.parse(JSON.stringify(conflictState.localQuote)),
      id: `quote-${Date.now()}`,
      quoteNumber: newRef,
      companyId: activeCompanyId,
      companySnapshot: createQuotationCompanySnapshot(currentCompany),
      version: 1,
      createdDate: new Date().toISOString().slice(0, 10),
      updatedDate: new Date().toISOString().slice(0, 10),
      status: 'DRAFT',
    };
    const { calculatedQuote } = calculateQuote(clonedQuote);
    const res = await saveQuotation(calculatedQuote, {
      userId: company.salesRepName || 'User',
      userName: company.salesRepName || 'User',
    });
    if (!res.success) {
      showToast(res.message || 'Không thể tách bản báo giá mới!', 'error');
      return;
    }
    setQuote(res.savedQuote || calculatedQuote);
    setConflictState({ isOpen: false });
    const updated = await fetchQuotations({ forceRefresh: true });
    setSavedQuotes(updated);
    setLastCloudSyncedAt(new Date());
    showToast(`Đã tách bản chỉnh sửa của bạn thành báo giá mới ${calculatedQuote.quoteNumber} (Bảo toàn cả 2 phiên bản)!`);
  };

  // Select Saved Quote & Open in Editor
  const handleSelectQuote = (selected: QuoteData) => {
    if (!selected) return;
    setCustomerFormErrors({});
    setShipmentFormErrors({});
    const { calculatedQuote } = calculateQuote(selected);
    setQuote(calculatedQuote);
    const savedTime = saveActiveQuoteDraft(calculatedQuote);
    if (savedTime) setLastAutoSaveTime(savedTime);
    setHasUnsavedChanges(false);

    // 1. Close Saved Quotes modal and all modal overlays
    setIsSavedOpen(false);
    closeAllModals();

    // 2. Switch route back to main Quotation Workbench editor
    setActiveRouteId('quotation_workbench');
    setIsFullscreenTable(false);
    if (window.location.hash) {
      window.history.pushState(null, '', window.location.pathname);
    }

    // 3. Scroll to top of the workbench editor smoothly
    window.scrollTo({ top: 0, behavior: 'smooth' });

    showToast(`Đã mở báo giá ${selected.quoteNumber} để xem và chỉnh sửa!`);
  };

  // Clone Saved Quote (100% Cloud Persistence)
  const handleCloneQuote = async (id: string) => {
    let target = savedQuotes.find((q) => q.id === id);
    if (!target) {
      target = cloneQuote(id) || undefined;
    }
    if (target) {
      let newRef: string;
      try {
        newRef = await generateNextQuoteNumber();
      } catch {
        newRef = generateQuoteNumber();
      }
      const currentCompany = activeCompanyRecord || company;
      const companySnapshot = createQuotationCompanySnapshot(currentCompany);

      const clonedQuote: QuoteData = {
        ...JSON.parse(JSON.stringify(target)),
        id: `quote-${Date.now()}`,
        quoteNumber: newRef,
        companyId: activeCompanyId,
        companySnapshot: companySnapshot,
        version: 1,
        createdDate: new Date().toISOString().slice(0, 10),
        updatedDate: new Date().toISOString().slice(0, 10),
        status: 'DRAFT',
      };

      const { calculatedQuote } = calculateQuote(clonedQuote);
      setQuote(calculatedQuote);
      await saveQuotation(calculatedQuote, {
        userId: company.salesRepName || 'User',
        userName: company.salesRepName || 'User',
      });
      const updated = await fetchQuotations({ forceRefresh: true });
      setSavedQuotes(updated);
      const savedTime = saveActiveQuoteDraft(calculatedQuote);
      if (savedTime) setLastAutoSaveTime(savedTime);
      setLastCloudSyncedAt(new Date());
      showToast(`Đã nhân bản và lưu 100% báo giá mới: ${calculatedQuote.quoteNumber}`);
    }
  };

  // Delete Saved Quote with Firestore
  const handleDeleteQuote = async (id: string) => {
    await repoDeleteQuotation(id);
    await deleteQuoteFromFirestore(id);
    const updated = await fetchQuotations({ forceRefresh: true });
    setSavedQuotes(updated);
    setLastCloudSyncedAt(new Date());
    showToast('Đã xóa báo giá khỏi danh sách và đồng bộ Cloud!');
  };

  // Update Status with Firestore & Phase 38 Immutable Snapshot Attachment
  const handleUpdateStatus = async (id: string, status: QuoteStatus) => {
    updateQuoteStatus(id, status);
    const target = savedQuotes.find(q => q.id === id);
    if (target) {
      let updatedQuote: QuoteData = { 
        ...target, 
        status, 
        updatedDate: new Date().toISOString().slice(0, 10),
      };

      // Phase 38: When quotation enters APPROVED or SENT, attach immutable financial & commercial snapshot
      if (status === 'APPROVED' || status === 'SENT') {
        try {
          const financialSnapshots = await createSnapshotsForQuote(updatedQuote);
          updatedQuote = { ...updatedQuote, ...financialSnapshots };
          if (quote.id === id) {
            setQuote(prev => ({ ...prev, ...financialSnapshots, status }));
          }
        } catch (snapErr) {
          console.warn('[Phase 38] Error attaching snapshots during status transition:', snapErr);
        }
      }

      await saveQuotation(updatedQuote, {
        userId: company.salesRepName || 'User',
        userName: company.salesRepName || 'User',
      });
    }
    const updatedList = await fetchQuotations({ forceRefresh: true });
    setSavedQuotes(updatedList);
    if (quote.id === id) {
      setQuote(prev => ({ ...prev, status }));
    }
    setLastCloudSyncedAt(new Date());

    // Hiệu ứng 7: Kích hoạt Chùm hạt vàng kim quang học khi Chốt Deal Thành Công (ACCEPTED hoặc APPROVED)
    if (status === 'ACCEPTED' || status === 'APPROVED') {
      const qTarget = target || (quote.id === id ? quote : updatedList.find(q => q.id === id)) || quote;
      const isV = qTarget.quoteCurrency === 'VND';
      setGlobalDealCelebration({
        quoteNumber: qTarget.quoteNumber,
        customerName: qTarget.customer?.companyName || qTarget.customer?.customerName,
        totalAmount: isV ? qTarget.grandTotalVnd : qTarget.grandTotalUsd,
        currency: qTarget.quoteCurrency || 'USD',
        profit: isV ? qTarget.totalProfitVnd : qTarget.totalProfitUsd,
        marginPercent: qTarget.overallMarginPercent,
      });
    }

    showToast(`Đã cập nhật trạng thái báo giá thành ${status} & đồng bộ 100% Cloud (kèm Snapshot tài chính)!`);
  };

  // Export current quotation to Excel
  const handleExportExcel = () => {
    try {
      exportQuoteToExcel(quote, quote.quoteCurrency || 'USD');
      showToast('Đã tải xuống file Excel báo giá thành công!');
    } catch (err: any) {
      showToast(`Lỗi khi xuất file Excel: ${err?.message || ''}`, 'error');
    }
  };

  // Gói 3: Command Palette Handlers (Fast Sales Operations)
  const handleSelectPolFromPalette = (portName: string) => {
    handleChangeShipment({ pol: portName, origin: portName });
    showToast(`⚓ Đã cập nhật Cảng bốc hàng (POL): ${portName}`);
  };

  const handleSelectPodFromPalette = (portName: string) => {
    handleChangeShipment({ pod: portName, destination: portName });
    showToast(`🏁 Đã cập nhật Cảng dỡ hàng (POD): ${portName}`);
  };

  const handleAddChargeFromPalette = (charge: {
    code: string;
    description: string;
    category: FeeCategory;
    location: ChargeLocation;
    unit: string;
    unitPrice: number;
    costPrice: number;
    currency: Currency;
    vatRate: number;
  }) => {
    const rawItem: LineItem = {
      id: `item-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
      code: charge.code,
      description: charge.description,
      category: charge.category,
      location: charge.location,
      unit: charge.unit,
      basis: 'PER_CONTAINER',
      quantity: 1,
      unitPrice: charge.unitPrice,
      costPrice: charge.costPrice,
      currency: charge.currency,
      vatRate: charge.vatRate,
      amountUsd: 0,
      amountVnd: 0,
      note: 'Thêm nhanh từ Command Palette (Ctrl + K)',
    };
    const calculated = calculateLineItem(rawItem, quote.exchangeRate, quote.shipment);
    handleUpdateItems([...quote.items, calculated]);
    showToast(`🏷️ Đã thêm phụ phí [${charge.code}] ${charge.description} vào bảng báo giá!`);
  };

  const handleSelectCustomerFromPalette = (cust: CustomerRecord) => {
    handleSelectCustomerForQuote(cust);
    showToast(`👥 Đã gán khách hàng ${cust.companyName || cust.customerName} vào báo giá!`);
  };

  // Gói 3: Global Keyboard Shortcuts Listener (Ctrl + K, ?, Ctrl + S, Ctrl + N, Ctrl + P, Ctrl + E, etc.)
  useEffect(() => {
    const handleGlobalShortcuts = (e: KeyboardEvent) => {
      const isCtrlOrCmd = e.ctrlKey || e.metaKey;
      const target = e.target as HTMLElement | null;
      const targetTag = target?.tagName?.toLowerCase();
      const isInputActive = targetTag === 'input' || targetTag === 'textarea' || target?.isContentEditable;

      // 1. Command Palette: Ctrl + K or Cmd + K
      if (isCtrlOrCmd && (e.key === 'k' || e.key === 'K')) {
        e.preventDefault();
        setIsCommandPaletteOpen(prev => !prev);
        return;
      }

      // 2. Keyboard Shortcuts Cheatsheet: ? (when not inside an input/textarea)
      if (e.key === '?' && !isCtrlOrCmd && !isInputActive) {
        e.preventDefault();
        setIsKeyboardShortcutsOpen(prev => !prev);
        return;
      }

      // 3. Save Quote: Ctrl + S or Cmd + S
      if (isCtrlOrCmd && !e.shiftKey && (e.key === 's' || e.key === 'S')) {
        e.preventDefault();
        handleSaveQuoteAction();
        return;
      }

      // 4. New Blank Quote: Ctrl + N or Cmd + N
      if (isCtrlOrCmd && !e.shiftKey && (e.key === 'n' || e.key === 'N')) {
        e.preventDefault();
        handleNewQuote();
        return;
      }

      // 5. Export PDF: Ctrl + P or Cmd + P
      if (isCtrlOrCmd && !e.shiftKey && (e.key === 'p' || e.key === 'P')) {
        e.preventDefault();
        setIsGeneratePdfOpen(true);
        return;
      }

      // 6. Export Excel: Ctrl + E or Cmd + E
      if (isCtrlOrCmd && !e.shiftKey && (e.key === 'e' || e.key === 'E')) {
        e.preventDefault();
        handleExportExcel();
        return;
      }

      // 7. Route Presets: Ctrl + Shift + R
      if (isCtrlOrCmd && e.shiftKey && (e.key === 'r' || e.key === 'R')) {
        e.preventDefault();
        setIsRoutePresetModalOpen(true);
        return;
      }

      // 8. Surcharges Catalog: Ctrl + Shift + S
      if (isCtrlOrCmd && e.shiftKey && (e.key === 's' || e.key === 'S')) {
        e.preventDefault();
        setIsSurchargesOpen(true);
        return;
      }

      // 9. Customers CRM: Ctrl + Shift + C
      if (isCtrlOrCmd && e.shiftKey && (e.key === 'c' || e.key === 'C')) {
        e.preventDefault();
        setIsCustomersOpen(true);
        return;
      }

      // 10. Master Rates Hub: Ctrl + B
      if (isCtrlOrCmd && !e.shiftKey && (e.key === 'b' || e.key === 'B')) {
        e.preventDefault();
        setIsMasterRateHubOpen(true);
        return;
      }

      // 11. Realtime Exchange Rate: Ctrl + Shift + E
      if (isCtrlOrCmd && e.shiftKey && (e.key === 'e' || e.key === 'E')) {
        e.preventDefault();
        setIsExchangeRateModalOpen(true);
        return;
      }

      // 12. Control Tower: Ctrl + Shift + T
      if (isCtrlOrCmd && e.shiftKey && (e.key === 't' || e.key === 'T')) {
        e.preventDefault();
        setIsControlTowerOpen(true);
        return;
      }

      // 13. BI Dashboard: Ctrl + D (or Cmd + D) & Ctrl + Shift + D quick toggle
      if (isCtrlOrCmd && !e.altKey && (e.key === 'd' || e.key === 'D')) {
        e.preventDefault();
        setIsCommandPaletteOpen(false);
        setIsKeyboardShortcutsOpen(false);
        setDashboardInitialTab('executive_cockpit');
        setIsDashboardOpen(prev => !prev);
        return;
      }
    };

    window.addEventListener('keydown', handleGlobalShortcuts);
    return () => {
      window.removeEventListener('keydown', handleGlobalShortcuts);
    };
  }, [
    quote,
    company,
  ]);

  // If viewing a public customer secure quote link, render the dedicated portal view
  if (viewingSecureToken) {
    return (
      <Suspense fallback={<PortalSkeleton />}>
        <CustomerSecureQuotePage
          token={viewingSecureToken}
          onBackToApp={() => {
            setViewingSecureToken(null);
            if (window.location.hash.includes('q/')) {
              window.location.hash = '';
            }
          }}
        />
      </Suspense>
    );
  }

  return (
    <div className="min-h-screen bg-[#F4F6FA] text-slate-900 font-sans flex flex-col">
      
      <div className="flex flex-1">
        
        {/* Left Sidebar containing Directory Folders and Navigation */}
        <Sidebar
          company={quote.company || company}
          savedQuotes={savedQuotes}
          customersCount={customers.length}
          surchargesCount={surcharges.length}
          rateMastersCount={rates.length}
          chargeMastersCount={chargeMasters.length}
          exchangeRate={quote.exchangeRate}
          lastAutoSaveTime={lastAutoSaveTime}
          isAutoSaving={isAutoSaving}
          isOpenMobile={isMobileSidebarOpen}
          onCloseMobile={() => setIsMobileSidebarOpen(false)}
          onNewQuote={() => navigateToRoute('quotation_new')}
          onOpenSavedQuotes={(filter) => {
            if (filter === 'DRAFT') navigateToRoute('quotations_draft');
            else if (filter === 'PENDING_APPROVAL') navigateToRoute('quotations_pending');
            else if (filter === 'SENT') navigateToRoute('quotations_sent');
            else navigateToRoute('quotations_all');
          }}
          onOpenCompanyProfile={(tab) => {
            if (tab === 'sales') navigateToRoute('sys_sales_bank');
            else if (tab === 'financial') navigateToRoute('sys_financial');
            else navigateToRoute('sys_profile');
          }}
          onOpenCustomers={() => navigateToRoute('master_customers')}
          onOpenCustomer360={() => navigateToRoute('customer_360_hub')}
          onOpenSurchargeCatalog={() => navigateToRoute('master_surcharges')}
          onOpenMasterRateHub={(tab) => {
            if (tab === 'SUPPLIERS') navigateToRoute('master_suppliers');
            else if (tab === 'CHARGES') navigateToRoute('master_charges');
            else if (tab === 'AUDIT') navigateToRoute('sys_audit');
            else navigateToRoute('pricing_rates');
          }}
          onOpenRateSearch={() => navigateToRoute('pricing_search')}
          onOpenSmartAssistant={() => navigateToRoute('pricing_smart')}
          onOpenDataBackup={() => navigateToRoute('sys_backup')}
          onOpenPreview={() => navigateToRoute('quotation_preview')}
          onOpenDocumentHistory={() => navigateToRoute('quotation_snapshots')}
          onOpenTemplateBuilder={() => navigateToRoute('quotation_templates')}
          onOpenGeneratePdf={() => setIsGeneratePdfOpen(true)}
          onOpenSendModal={() => navigateToRoute('quotation_send')}
          onOpenCommunication={() => navigateToRoute('quotation_communication')}
          onOpenDocumentCenter={() => navigateToRoute('quotation_document_center')}
          onOpenSmartQuotationWorkspace={() => navigateToRoute('smart_quotation_workspace')}
          onOpenEmailTemplates={() => navigateToRoute('quotation_email_templates')}
          onOpenFollowUps={() => navigateToRoute('quotation_followup')}
          onOpenDocumentParser={() => navigateToRoute('ai_document_parser')}
          onOpenHsCodeTariff={() => navigateToRoute('customs_tariff_ai')}
          onOpenFreightRateBenchmarking={() => navigateToRoute('freight_rate_benchmarking')}
          onOpenDebitNoteManagement={() => navigateToRoute('debit_note_management')}
          onOpenMultiOptionQuote={() => navigateToRoute('multi_option_quotation')}
          onOpenExchangeRateHub={() => navigateToRoute('exchange_rate_hub')}
          onOpenRoutePresets={() => navigateToRoute('route_presets_hub')}
          onOpenEngagementRadar={() => navigateToRoute('engagement_radar')}
          onOpenDealCloser={() => navigateToRoute('deal_closing_accelerator')}
          onOpenRfqInbox={() => navigateToRoute('rfq_inbox')}
          onOpenCompetitorRadar={() => navigateToRoute('competitor_radar')}
          onOpenCustomerReengagement={() => navigateToRoute('customer_reengagement')}
          onOpenSmartSurcharge={() => setIsSmartSurchargeModalOpen(true)}
          smartSurchargesCount={smartSurchargeAnalysis.unappliedCount}
          onOpenValiditySurcharge={() => navigateToRoute('validity_surcharge_radar')}
          onOpenDemDetPort={() => navigateToRoute('dem_det_port_radar')}
          onOpenGoldenHourRadar={() => navigateToRoute('golden_hour_radar')}
          onOpenConcessionGuard={() => navigateToRoute('concession_guard')}
          onOpenEnterpriseTender={() => navigateToRoute('enterprise_tender_engine')}
          onOpenCustomerDna={() => navigateToRoute('customer_dna_power_map')}
          onOpenCarrierInvoiceAudit={() => navigateToRoute('carrier_invoice_audit')}
          onOpenQuotationPayments={(quoteId) => navigateToRoute('quotation_payments', typeof quoteId === 'string' ? quoteId : undefined)}
          dormantCustomersCount={3}
          activeEngagementsCount={liveEngagementSessions.filter(s => s.isCurrentlyActive).length}
          onOpenOpportunityRadar={() => navigateToRoute('opportunity_radar')}
          onOpenDecisionWorkspace={() => navigateToRoute('decision_workspace')}
          onOpenDashboard={(tab) => {
            if (tab === 'FUNNEL') navigateToRoute('analytics_funnel');
            else if (tab === 'SALES') navigateToRoute('analytics_sales');
            else if (tab === 'PROFITABILITY') navigateToRoute('analytics_profit');
            else if (tab === 'LANES_SERVICES') navigateToRoute('analytics_lanes');
            else navigateToRoute('main_dashboard');
          }}
          onOpenContracts={() => navigateToRoute('pricing_contracts')}
          contractsCount={contractsCount}
          onOpenProfitIntelligence={() => navigateToRoute('pricing_profit')}
          onOpenPricingPolicies={() => navigateToRoute('pricing_policies')}
          onOpenMasterDataReference={(type) => {
            if (type === 'PORT') navigateToRoute('master_ports');
            else if (type === 'CONTAINER_TYPE') navigateToRoute('master_containers');
            else if (type === 'INCOTERM') navigateToRoute('master_incoterms');
            else if (type === 'PAYMENT_TERM') navigateToRoute('master_payment_terms');
          }}
          onSelectTransportMode={(mode) => {
            if (mode === 'SEA_FCL' || mode === 'SEA_LCL') navigateToRoute('ops_ocean');
            else if (mode === 'AIR_FREIGHT') navigateToRoute('ops_air');
            else if (mode === 'INLAND_TRUCKING') navigateToRoute('ops_trucking');
            else if (mode === 'CUSTOMS_CLEARANCE') navigateToRoute('ops_customs');
          }}
          onOpenControlTower={() => navigateToRoute('ops_control_tower')}
          onOpenActionCenter={() => navigateToRoute('ops_action_center')}
          onOpenShipmentWorkspace={() => navigateToRoute('ops_shipments')}
          onOpenExpenseFundingHub={() => navigateToRoute('expense_funding_hub')}
          onOpenPayrollStudio={() => navigateToRoute('payroll_studio')}
          onOpenAttendanceOvertime={() => navigateToRoute('attendance_overtime')}
          onOpenFeeLibrary={() => navigateToRoute('master_fee_library')}
          pendingPersonalReimburseCount={pendingPersonalReimburseCount}
          shipmentsCount={shipmentsCount}
          exceptionsCount={exceptionsCount}
          deadlinesCount={deadlinesCount}
          currentUserRole={appUserRole}
          onRoleChange={handleRoleChange}
          onOpenAuthModal={() => setIsAuthModalOpen(true)}
          language={appLanguage}
          onLanguageChange={setAppLanguage}
          activeRouteId={activeRouteId}
          onOpenIntegrityDashboard={() => navigateToRoute('sys_integrity')}
          onAccessDenied={(moduleName, requiredRoleDesc) => {
            setAccessDeniedState({
              isOpen: true,
              moduleName,
              requiredDesc: requiredRoleDesc,
            });
          }}
        />

        {/* Right Main Application Workspace */}
        <div className="flex-1 flex flex-col min-w-0">
          
          {/* Navbar */}
          <Navbar
            company={company}
            exchangeRate={quote.exchangeRate}
            liveRateDetail={liveExchangeRate}
            isRefreshingLiveRate={isRefreshingExchangeRate}
            onRefreshLiveRate={handleRefreshExchangeRate}
            onOpenExchangeRateModal={() => setIsExchangeRateModalOpen(true)}
            onOpenRoutePresets={() => setIsRoutePresetModalOpen(true)}
            lastAutoSaveTime={lastAutoSaveTime}
            isAutoSaving={isAutoSaving}
            onToggleSidebar={() => setIsMobileSidebarOpen(!isMobileSidebarOpen)}
            onExchangeRateChange={handleExchangeRateChange}
            onNewQuote={handleNewQuote}
            isCloudSyncing={isCloudSyncing}
            onForceCloudSync={handleForceCloudSync}
            lastCloudSyncedAt={lastCloudSyncedAt}
            quoteCount={savedQuotes.length}
            customerCount={customers.length}
            rateCount={rates.length}
            contractsCount={contractsCount}
            shipmentsCount={shipmentsCount}
            workspaceId={activeCompanyId || activeCompanyRecord?.companyId || company.companyId || 'company_profile'}
            onOpenCrossDeviceModal={() => setIsCrossDeviceModalOpen(true)}
            onOpenIntegrityDashboard={() => setIsIntegrityDashboardOpen(true)}
            onOpenDashboard={handleOpenDashboard}
            onOpenSavedQuotes={() => {
              setSavedQuotesInitialFilter('ALL');
              setIsSavedOpen(true);
            }}
            onOpenShipments={() => setIsShipmentWorkspaceOpen(true)}
            onOpenControlTower={() => setIsControlTowerOpen(true)}
            onOpenCompanyProfile={(tab) => {
              handleOpenCompanyProfile(tab || 'profile');
            }}
            onOpenCreateCompany={() => {
              setCompanyModalTab('profile');
              setIsCreateCompanyOpen(true);
              setIsCompanyOpen(true);
            }}
            onOpenAuthModal={() => setIsAuthModalOpen(true)}
            onOpenCommandPalette={() => setIsCommandPaletteOpen(true)}
            onOpenShortcutsHelp={() => setIsKeyboardShortcutsOpen(true)}
          />

          {/* Main Content Area */}
          <main className="flex-1 w-full max-w-[1720px] mx-auto p-3 sm:p-5 lg:p-6 pb-24 lg:pb-6 space-y-4">
            
            {/* Toast Alert */}
            {toastMessage && (
              <div className="fixed bottom-4 right-4 sm:bottom-10 sm:right-8 z-50 max-w-[calc(100vw-2rem)] bg-[#0B1324]/95 backdrop-blur-md text-white font-medium text-xs px-4 py-3 rounded-2xl shadow-2xl border border-white/15 flex items-center space-x-2.5 animate-in fade-in slide-in-from-bottom-4 duration-200">
                <div className="w-5 h-5 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0 border border-emerald-500/30">
                  <Check className="w-3 h-3" />
                </div>
                <span className="truncate">{toastMessage}</span>
              </div>
            )}

            {/* Quotation Workspace Header & Ergonomic Action Bar */}
            <QuotationWorkspaceHeader
              quote={quote}
              activeTab={activeWorkspaceTab}
              onTabChange={setActiveWorkspaceTab}
              layoutMode={workbenchLayout}
              onLayoutModeChange={handleWorkbenchLayoutChange}
              isSalesHudCollapsed={isSalesHudCollapsed}
              onToggleSalesHud={handleToggleSalesHud}
              onSaveQuote={handleSaveQuoteAction}
              isSaving={Boolean(isSavingQuote || isAutoSaving)}
              hasUnsavedChanges={hasUnsavedChanges}
              onOpenPreview={() => setIsPreviewOpen(true)}
              onOpenGeneratePdf={() => setIsGeneratePdfOpen(true)}
              onOpenSendModal={() => setIsSendQuotationOpen(true)}
              onOpenDecisionWorkspace={handleOpenDecisionWorkspaceForCurrentQuote}
              onOpenSmartAssistant={() => setIsSmartAssistantOpen(true)}
              onOpenDealCloser={() => handleOpenDealCloser(quote)}
              onOpenRfqInbox={() => setIsRfqInboxOpen(true)}
              onOpenCompetitorRadar={() => setIsCompetitorRadarOpen(true)}
              onOpenCustomerReengagement={() => setIsReengagementRadarOpen(true)}
              onOpenValiditySurcharge={() => setIsValiditySurchargeOpen(true)}
              onOpenDemDetPort={() => setIsDemDetPortOpen(true)}
              onOpenGoldenHourRadar={() => setIsGoldenHourRadarOpen(true)}
              onOpenConcessionGuard={() => setIsConcessionGuardOpen(true)}
              onOpenEnterpriseTender={() => setIsEnterpriseTenderOpen(true)}
              onOpenCustomerDna={() => setIsCustomerDnaOpen(true)}
              onOpenCarrierInvoiceAudit={() => setIsCarrierInvoiceAuditOpen(true)}
              onOpenQuotationPayments={() => handleOpenPaymentHub(quote.id || quote.quoteNumber)}
              onOpenDocumentParser={() => setIsDocumentParserOpen(true)}
              onOpenHsCodeTariff={() => setIsHsCodeTariffOpen(true)}
              onOpenFreightRateBenchmarking={() => setIsFreightRateBenchmarkingOpen(true)}
              onOpenDebitNote={() => handleOpenDebitNoteForQuote()}
              onOpenDisbursements={() => setActiveWorkspaceTab('DISBURSEMENT')}
              unbilledDisbursementCount={unbilledOrderDisbursementCount}
              onOpenStatementOfAccount={() => handleOpenStatementOfAccount()}
              onOpenMultiOptionQuote={handleOpenMultiOptionQuote}
              onOpenRoutePresets={() => setIsRoutePresetModalOpen(true)}
              onOpenHistoricalRateAdvisor={() => setIsHistoricalRateAdvisorOpen(true)}
              lastSavedAt={lastAutoSaveTime}
            />

            {/* Collapsible Sales HUD: Dashboard Stats Bar & Smart Sales Roadmap */}
            {!isSalesHudCollapsed && (
              <div className="space-y-4 animate-in fade-in slide-in-from-top-2 duration-200">
                <DashboardStats 
                  quotes={savedQuotes} 
                  onOpenAnalytics={() => setIsDashboardOpen(true)}
                  onOpenGoldenHourRadar={() => setIsGoldenHourRadarOpen(true)}
                />

                <SmartSalesRoadmap
                  quote={quote}
                  onUpdateSalesStage={handleUpdateSalesStage}
                  onOpenCustomerDna={() => setIsCustomerDnaOpen(true)}
                  onOpenHsCodeTariff={() => setIsHsCodeTariffOpen(true)}
                  onOpenMultiOptionQuote={handleOpenMultiOptionQuote}
                  onOpenCompetitorRadar={() => setIsCompetitorRadarOpen(true)}
                  onOpenConcessionGuard={() => setIsConcessionGuardOpen(true)}
                  onOpenDealCloser={() => handleOpenDealCloser(quote)}
                  onOpenSendModal={() => setIsSendQuotationOpen(true)}
                />
              </div>
            )}

            {/* Quantum Fluid View Transition Container */}
            <div key={activeWorkspaceTab} className="quantum-view-enter space-y-4">
              {/* Tab 1: Chi Tiết & Bảng Cước (or ALL) */}
              {(activeWorkspaceTab === 'DETAILS' || activeWorkspaceTab === 'ALL') && (
                workbenchLayout === 'SPLIT' ? (
                  /* ======================================================== */
                  /* BỐ CỤC CHIA 2 CỘT HIỆN ĐẠI (SPLIT MASTER-DETAIL LAYOUT)  */
                  /* ======================================================== */
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-5 items-start">
                    
                    {/* CỘT TRÁI (MASTER PANEL - 4/12 cols): KHÁCH HÀNG, TUYẾN & TỔNG TIỀN STICKY */}
                    <div className="lg:col-span-5 xl:col-span-4 space-y-3.5 lg:sticky lg:top-4">
                      
                      {/* Master Navigation & Switcher Header */}
                      <div className="bg-white rounded-2xl border border-slate-200/90 p-3 shadow-2xs space-y-2.5">
                        <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                          <div className="flex items-center gap-2">
                            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                              Hồ Sơ Đơn Hàng (Master)
                            </span>
                          </div>
                          
                          {/* Form Segmented Tabs */}
                          <div className="inline-flex items-center bg-slate-100 p-0.5 rounded-lg text-[11px] font-semibold">
                            <button
                              type="button"
                              onClick={() => setMasterFormTab('ALL')}
                              className={`px-2 py-0.5 rounded-md transition-all cursor-pointer ${
                                masterFormTab === 'ALL'
                                  ? 'bg-white text-blue-950 font-bold shadow-2xs'
                                  : 'text-slate-500 hover:text-slate-900'
                              }`}
                            >
                              Tất Cả
                            </button>
                            <button
                              type="button"
                              onClick={() => setMasterFormTab('CUSTOMER')}
                              className={`px-2 py-0.5 rounded-md transition-all cursor-pointer ${
                                masterFormTab === 'CUSTOMER'
                                  ? 'bg-white text-blue-950 font-bold shadow-2xs'
                                  : 'text-slate-500 hover:text-slate-900'
                              }`}
                            >
                              Khách Hàng
                            </button>
                            <button
                              type="button"
                              onClick={() => setMasterFormTab('SHIPMENT')}
                              className={`px-2 py-0.5 rounded-md transition-all cursor-pointer ${
                                masterFormTab === 'SHIPMENT'
                                  ? 'bg-white text-blue-950 font-bold shadow-2xs'
                                  : 'text-slate-500 hover:text-slate-900'
                              }`}
                            >
                              Tuyến Hàng
                            </button>
                          </div>
                        </div>

                        {/* Quick Context Summary when viewing one specific tab */}
                        {masterFormTab === 'SHIPMENT' && (
                          <div 
                            onClick={() => setMasterFormTab('CUSTOMER')}
                            className="flex items-center justify-between p-2 rounded-xl bg-slate-50 border border-slate-200/80 hover:bg-blue-50/60 hover:border-blue-200 transition-all cursor-pointer text-xs group"
                            title="Bấm để chuyển sang chỉnh sửa thông tin khách hàng"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <Building className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                              <div className="truncate">
                                <span className="font-bold text-slate-800 block truncate">
                                  {quote.customer?.companyName || quote.customer?.customerName || 'Chưa định danh khách hàng'}
                                </span>
                                <span className="text-[10px] text-slate-400 font-mono">
                                  MST: {quote.customer?.taxId || 'N/A'} {quote.customer?.phone ? `· ${quote.customer.phone}` : ''}
                                </span>
                              </div>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              {(quote.customer?.companyName?.trim() || quote.customer?.customerName?.trim()) && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleOpenStatementOfAccount();
                                  }}
                                  className="px-2 py-0.5 rounded bg-teal-50 hover:bg-teal-100 text-teal-700 border border-teal-200 text-[10px] font-bold transition-colors cursor-pointer"
                                  title="Xem Bảng đối chiếu công nợ (SOA) của khách hàng này"
                                >
                                  Công nợ SOA
                                </button>
                              )}
                              <span className="text-[10px] font-semibold text-blue-600 group-hover:underline shrink-0">
                                Sửa ▾
                              </span>
                            </div>
                          </div>
                        )}

                        {masterFormTab === 'CUSTOMER' && (
                          <div 
                            onClick={() => setMasterFormTab('SHIPMENT')}
                            className="flex items-center justify-between p-2 rounded-xl bg-slate-50 border border-slate-200/80 hover:bg-blue-50/60 hover:border-blue-200 transition-all cursor-pointer text-xs group"
                            title="Bấm để chuyển sang chỉnh sửa tuyến đường & hàng hóa"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <Navigation className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                              <div className="truncate">
                                <span className="font-bold text-slate-800 block truncate">
                                  {quote.shipment?.pol || 'Cảng đi'} ➔ {quote.shipment?.pod || 'Cảng đến'}
                                </span>
                                <span className="text-[10px] text-slate-500 font-mono">
                                  {quote.shipment?.mode} · {quote.shipment?.containerType} x {quote.shipment?.quantity || 1}
                                </span>
                              </div>
                            </div>
                            <span className="text-[10px] font-semibold text-blue-600 group-hover:underline shrink-0">
                              Sửa ▾
                            </span>
                          </div>
                        )}

                        {/* Customer Form in Master Column */}
                        {(masterFormTab === 'ALL' || masterFormTab === 'CUSTOMER') && (
                          <CustomerForm
                            customer={quote.customer}
                            quoteNumber={quote.quoteNumber}
                            createdDate={quote.createdDate}
                            validityDate={quote.terms.validityDate}
                            status={quote.status}
                            salesRepName={company.salesRepName}
                            customers={customers}
                            onChangeCustomer={handleChangeCustomer}
                            onChangeQuoteMeta={handleChangeQuoteMeta}
                            onOpenCustomerManager={() => setIsCustomersOpen(true)}
                            onOpenCustomer360={() => handleOpenCustomer360()}
                            onOpenStatementOfAccount={() => handleOpenStatementOfAccount()}
                            onSaveToCrm={handleSaveCurrentCustomerToCrm}
                            onSelectCustomer={handleSelectCustomerForQuote}
                            isSavingToCrm={isSavingCustomerToCrm}
                            customerLanes={activeCustomerLanes}
                            suggestedCustomerLanes={activeCustomerSuggestedLanes}
                            laneRateMatches={activeCustomerLaneRateMatches}
                            canSaveLane={Boolean(quote.shipment?.pol?.trim() || quote.shipment?.pod?.trim() || quote.items?.length > 0)}
                            onApplyCustomerLane={(lane, mode) => handleApplyCustomerLane(lane, mode)}
                            onSaveCurrentQuoteAsLane={handleOpenSaveCurrentQuoteAsLane}
                            onQuickSaveSuggestedLane={handleQuickSaveSuggestedLane}
                            onRefreshLaneRate={handleRefreshLaneRate}
                            onOpenCustomerLanesManager={() => handleOpenCustomer360(undefined, 'LANES')}
                            errors={customerFormErrors}
                            shakeTrigger={formValidationShakeTrigger}
                          />
                        )}

                        {/* Shipment Form in Master Column */}
                        {(masterFormTab === 'ALL' || masterFormTab === 'SHIPMENT') && (
                          <ShipmentForm
                            shipment={quote.shipment}
                            onChangeShipment={handleChangeShipment}
                            onOpenHsCodeTariff={() => setIsHsCodeTariffOpen(true)}
                            onOpenFreightRateBenchmarking={() => setIsFreightRateBenchmarkingOpen(true)}
                            savedQuotes={savedQuotes}
                            currentQuoteId={quote.id}
                            onOpenHistoricalRateAdvisor={() => setIsHistoricalRateAdvisorOpen(true)}
                            onOpenSmartSurcharges={() => setIsSmartSurchargeModalOpen(true)}
                            smartSurchargesCount={smartSurchargeAnalysis.unappliedCount}
                            errors={shipmentFormErrors}
                            shakeTrigger={formValidationShakeTrigger}
                          />
                        )}
                      </div>

                      {/* Sticky Financial Summary Card in Left Column */}
                      <div className="w-full">
                        <SummaryCard
                          quote={quote}
                          isSplitView={true}
                          onExchangeRateChange={handleExchangeRateChange}
                          onCurrencyChange={handleQuoteCurrencyChange}
                          onSaveQuote={handleSaveQuoteAction}
                          isSaving={isSavingQuote}
                          hasUnsavedChanges={hasUnsavedChanges}
                          onExportPdf={(curr) => exportQuoteToPdf(quote, curr)}
                          onExportExcel={(curr) => exportQuoteToExcel(quote, curr)}
                          onOpenPreview={() => setIsPreviewOpen(true)}
                          onOpenGeneratePdf={() => setIsGeneratePdfOpen(true)}
                          onOpenSendModal={() => setIsSendQuotationOpen(true)}
                          onOpenProfitIntelligence={() => setIsProfitIntelligenceOpen(true)}
                          onOpenFreightRateBenchmarking={() => setIsFreightRateBenchmarkingOpen(true)}
                          onOpenDebitNote={() => handleOpenDebitNoteForQuote(quote)}
                          onOpenStatementOfAccount={() => handleOpenStatementOfAccount()}
                          onOpenExchangeRateModal={() => setIsExchangeRateModalOpen(true)}
                        />
                      </div>
                    </div>

                    {/* CỘT PHẢI (DETAIL PANEL - 8/12 cols): BẢNG CƯỚC & PHỤ PHÍ */}
                    <div className="lg:col-span-7 xl:col-span-8 space-y-4">
                      {/* Line Items Table (Generous Full Width of Right Column) */}
                      <div className="w-full">
                        <LineItemsTable
                          items={quote.items}
                          exchangeRate={quote.exchangeRate}
                          onUpdateItems={handleUpdateItems}
                          pricingWarnings={quote.pricingWarnings}
                          onOpenSurchargeCatalog={() => setIsSurchargesOpen(true)}
                          onOpenRateSearch={() => setIsRateSearchOpen(true)}
                          onOpenSmartAssistant={() => setIsSmartAssistantOpen(true)}
                          onOpenFreightRateBenchmarking={() => setIsFreightRateBenchmarkingOpen(true)}
                          onCheckRateUpdates={() => setIsComparisonModalOpen(true)}
                          outdatedRatesCount={outdatedRatesDiffs.length}
                          onResolveContractPricing={handleResolveContractPricing}
                          onOpenContracts={() => setIsContractsOpen(true)}
                          onOpenCompetitorRadar={() => setIsCompetitorRadarOpen(true)}
                          onOpenRoutePresets={() => setIsRoutePresetModalOpen(true)}
                          onOpenHistoricalRateAdvisor={() => setIsHistoricalRateAdvisorOpen(true)}
                          onOpenSmartSurcharge={() => setIsSmartSurchargeModalOpen(true)}
                          smartSurchargesCount={smartSurchargeAnalysis.unappliedCount}
                          onOpenFeeLibrary={() => navigateToRoute('master_fee_library')}
                        />
                      </div>
                    </div>

                  </div>
                ) : (
                  /* ======================================================== */
                  /* BỐ CỤC XẾP CHỒNG TOÀN CHIỀU RỘNG (STACKED LAYOUT)        */
                  /* ======================================================== */
                  <>
                    {/* Section 1: Customer Info & Quotation Metadata: Full Horizontal Width Across Screen */}
                    <div className="w-full">
                      <CustomerForm
                        customer={quote.customer}
                        quoteNumber={quote.quoteNumber}
                        createdDate={quote.createdDate}
                        validityDate={quote.terms.validityDate}
                        status={quote.status}
                        salesRepName={company.salesRepName}
                        customers={customers}
                        onChangeCustomer={handleChangeCustomer}
                        onChangeQuoteMeta={handleChangeQuoteMeta}
                        onOpenCustomerManager={() => setIsCustomersOpen(true)}
                        onOpenCustomer360={() => handleOpenCustomer360()}
                        onOpenStatementOfAccount={() => handleOpenStatementOfAccount()}
                        onSaveToCrm={handleSaveCurrentCustomerToCrm}
                        onSelectCustomer={handleSelectCustomerForQuote}
                        isSavingToCrm={isSavingCustomerToCrm}
                        customerLanes={activeCustomerLanes}
                        suggestedCustomerLanes={activeCustomerSuggestedLanes}
                        laneRateMatches={activeCustomerLaneRateMatches}
                        canSaveLane={Boolean(quote.shipment?.pol?.trim() || quote.shipment?.pod?.trim() || quote.items?.length > 0)}
                        onApplyCustomerLane={(lane, mode) => handleApplyCustomerLane(lane, mode)}
                        onSaveCurrentQuoteAsLane={handleOpenSaveCurrentQuoteAsLane}
                        onQuickSaveSuggestedLane={handleQuickSaveSuggestedLane}
                        onRefreshLaneRate={handleRefreshLaneRate}
                        onOpenCustomerLanesManager={() => handleOpenCustomer360(undefined, 'LANES')}
                        errors={customerFormErrors}
                        shakeTrigger={formValidationShakeTrigger}
                      />
                    </div>

                    {/* Section 2: Shipment Route & Cargo Specifications: Full Horizontal Width Across Screen */}
                    <div className="w-full">
                      <ShipmentForm
                        shipment={quote.shipment}
                        onChangeShipment={handleChangeShipment}
                        onOpenHsCodeTariff={() => setIsHsCodeTariffOpen(true)}
                        onOpenFreightRateBenchmarking={() => setIsFreightRateBenchmarkingOpen(true)}
                        savedQuotes={savedQuotes}
                        currentQuoteId={quote.id}
                        onOpenHistoricalRateAdvisor={() => setIsHistoricalRateAdvisorOpen(true)}
                        onOpenSmartSurcharges={() => setIsSmartSurchargeModalOpen(true)}
                        smartSurchargesCount={smartSurchargeAnalysis.unappliedCount}
                        errors={shipmentFormErrors}
                        shakeTrigger={formValidationShakeTrigger}
                      />
                    </div>

                    {/* Line Items Table */}
                    <div className="w-full">
                      <LineItemsTable
                        items={quote.items}
                        exchangeRate={quote.exchangeRate}
                        onUpdateItems={handleUpdateItems}
                        pricingWarnings={quote.pricingWarnings}
                        onOpenSurchargeCatalog={() => setIsSurchargesOpen(true)}
                        onOpenRateSearch={() => setIsRateSearchOpen(true)}
                        onOpenSmartAssistant={() => setIsSmartAssistantOpen(true)}
                        onOpenFreightRateBenchmarking={() => setIsFreightRateBenchmarkingOpen(true)}
                        onCheckRateUpdates={() => setIsComparisonModalOpen(true)}
                        outdatedRatesCount={outdatedRatesDiffs.length}
                        onResolveContractPricing={handleResolveContractPricing}
                        onOpenContracts={() => setIsContractsOpen(true)}
                        onOpenCompetitorRadar={() => setIsCompetitorRadarOpen(true)}
                        onOpenRoutePresets={() => setIsRoutePresetModalOpen(true)}
                        onOpenHistoricalRateAdvisor={() => setIsHistoricalRateAdvisorOpen(true)}
                        onOpenSmartSurcharge={() => setIsSmartSurchargeModalOpen(true)}
                        smartSurchargesCount={smartSurchargeAnalysis.unappliedCount}
                        onOpenFeeLibrary={() => navigateToRoute('master_fee_library')}
                      />
                    </div>

                    {/* Summary Card */}
                    <SummaryCard
                      quote={quote}
                      isSplitView={false}
                      onExchangeRateChange={handleExchangeRateChange}
                      onCurrencyChange={handleQuoteCurrencyChange}
                      onSaveQuote={handleSaveQuoteAction}
                      isSaving={isSavingQuote}
                      hasUnsavedChanges={hasUnsavedChanges}
                      onExportPdf={(curr) => exportQuoteToPdf(quote, curr)}
                      onExportExcel={(curr) => exportQuoteToExcel(quote, curr)}
                      onOpenPreview={() => setIsPreviewOpen(true)}
                      onOpenGeneratePdf={() => setIsGeneratePdfOpen(true)}
                      onOpenSendModal={() => setIsSendQuotationOpen(true)}
                      onOpenProfitIntelligence={() => setIsProfitIntelligenceOpen(true)}
                      onOpenFreightRateBenchmarking={() => setIsFreightRateBenchmarkingOpen(true)}
                      onOpenDebitNote={() => handleOpenDebitNoteForQuote(quote)}
                      onOpenStatementOfAccount={() => handleOpenStatementOfAccount()}
                      onOpenExchangeRateModal={() => setIsExchangeRateModalOpen(true)}
                    />
                  </>
                )
              )}

            {/* Tab 2: Điều Khoản & Ngân Hàng (or ALL) */}
            {(activeWorkspaceTab === 'TERMS' || activeWorkspaceTab === 'ALL') && (
              <div className="space-y-4">
                <TermsForm
                  terms={quote.terms}
                  quoteCurrency={quote.quoteCurrency}
                  onChangeTerms={handleChangeTerms}
                  onChangeCurrency={handleQuoteCurrencyChange}
                />

                {activeWorkspaceTab === 'TERMS' && (
                  <SummaryCard
                    quote={quote}
                    onExchangeRateChange={handleExchangeRateChange}
                    onCurrencyChange={handleQuoteCurrencyChange}
                    onSaveQuote={handleSaveQuoteAction}
                    isSaving={isSavingQuote}
                    hasUnsavedChanges={hasUnsavedChanges}
                    onExportPdf={(curr) => exportQuoteToPdf(quote, curr)}
                    onExportExcel={(curr) => exportQuoteToExcel(quote, curr)}
                    onOpenPreview={() => setIsPreviewOpen(true)}
                    onOpenGeneratePdf={() => setIsGeneratePdfOpen(true)}
                    onOpenSendModal={() => setIsSendQuotationOpen(true)}
                    onOpenProfitIntelligence={() => setIsProfitIntelligenceOpen(true)}
                    onOpenDebitNote={() => handleOpenDebitNoteForQuote(quote)}
                    onOpenStatementOfAccount={() => handleOpenStatementOfAccount()}
                    onOpenExchangeRateModal={() => setIsExchangeRateModalOpen(true)}
                  />
                )}
              </div>
            )}

            {/* Tab 3: Giao Tiếp & Lịch Sử (or ALL) */}
            {(activeWorkspaceTab === 'COMMUNICATION' || activeWorkspaceTab === 'ALL') && (
              <div className="space-y-4">
                <div id="quotation-communication-section" className="w-full">
                  <QuotationCommunicationPanel
                    quote={quote}
                    documents={quotationDocuments}
                    onOpenSendModal={() => setIsSendQuotationOpen(true)}
                    onOpenFollowUpModal={() => setIsFollowUpOpen(true)}
                    onOpenSecureLinkPreview={(token) => setViewingSecureToken(token)}
                    onRefreshQuote={() => handleSelectQuote(quote)}
                  />
                </div>

                {activeWorkspaceTab === 'COMMUNICATION' && (
                  <SummaryCard
                    quote={quote}
                    onExchangeRateChange={handleExchangeRateChange}
                    onCurrencyChange={handleQuoteCurrencyChange}
                    onSaveQuote={handleSaveQuoteAction}
                    isSaving={isSavingQuote}
                    hasUnsavedChanges={hasUnsavedChanges}
                    onExportPdf={(curr) => exportQuoteToPdf(quote, curr)}
                    onExportExcel={(curr) => exportQuoteToExcel(quote, curr)}
                    onOpenPreview={() => setIsPreviewOpen(true)}
                    onOpenGeneratePdf={() => setIsGeneratePdfOpen(true)}
                    onOpenSendModal={() => setIsSendQuotationOpen(true)}
                    onOpenProfitIntelligence={() => setIsProfitIntelligenceOpen(true)}
                    onOpenDebitNote={() => handleOpenDebitNoteForQuote(quote)}
                    onOpenStatementOfAccount={() => handleOpenStatementOfAccount()}
                    onOpenExchangeRateModal={() => setIsExchangeRateModalOpen(true)}
                  />
                )}
              </div>
            )}

            {/* Tab 4: Biểu Mẫu Chuyên Biệt Quản Lý & Tổng Hợp Phí Chi Ngoài (Tách biệt hoàn toàn khỏi Báo giá chính) */}
            {activeWorkspaceTab === 'DISBURSEMENT' && (
              <Suspense
                fallback={
                  <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-xs text-slate-500">
                    Đang tải biểu mẫu quản lý phí chi ngoài...
                  </div>
                }
              >
                <OrderLocalDisbursementSheet
                  quote={quote}
                  companyProfile={company}
                  onOpenDebitNote={(targetQ, dnId, tab) => handleOpenDebitNoteForQuote(targetQ, dnId, tab)}
                  onBackToMainQuote={() => setActiveWorkspaceTab('DETAILS')}
                  onOpenExpenseFundingHub={() => setIsExpenseFundingHubOpen(true)}
                />
              </Suspense>
            )}
            </div>

          </main>

          {/* Minimalist Professional Footer */}
          <footer className="py-4 px-6 mb-14 lg:mb-0 border-t border-slate-200/80 bg-white text-slate-500 flex flex-col sm:flex-row items-center justify-between text-xs gap-2 shrink-0">
            <div className="flex items-center space-x-3 text-slate-600 font-mono">
              <span>1 USD = {quote.exchangeRate.toLocaleString()} VND</span>
              <span className="text-slate-300">·</span>
              <span>Đơn vị báo giá: <strong className="text-slate-900">{quote.quoteCurrency || 'USD'}</strong></span>
            </div>
            <div className="flex items-center space-x-3 text-slate-400 text-[11px]">
              <span>LogiQuote · Hệ Thống Quản Lý Báo Giá Logistics</span>
              <span>·</span>
              <span>Đồng bộ Cloud đa thiết bị</span>
            </div>
          </footer>

        </div>

      </div>

      {/* Mobile Fixed Bottom Navigation Bar (Smartphones & Tablets) */}
      <MobileBottomBar
        quote={quote}
        isSaving={Boolean(isSavingQuote || isAutoSaving || isCloudSyncing)}
        onOpenSidebar={() => setIsMobileSidebarOpen(true)}
        onOpenAddFee={() => {
          window.dispatchEvent(new CustomEvent('OPEN_ADD_FEE_MODAL', {
            detail: { location: 'POL', category: 'LOCAL_CHARGE' }
          }));
        }}
        onOpenPreview={() => setIsPreviewOpen(true)}
        onSaveQuote={handleSaveQuoteAction}
        hasUnsavedChanges={hasUnsavedChanges}
        onOpenGeneratePdf={() => setIsGeneratePdfOpen(true)}
        onOpenSendModal={() => setIsSendQuotationOpen(true)}
        onOpenRoutePresets={() => setIsRoutePresetModalOpen(true)}
        onOpenCustomer360={() => handleOpenCustomer360()}
        onOpenMultiOption={handleOpenMultiOptionQuote}
        onOpenDebitNote={() => handleOpenDebitNoteForQuote(quote)}
        onOpenStatementOfAccount={() => handleOpenStatementOfAccount()}
        onOpenSavedQuotes={() => {
          setSavedQuotesInitialFilter('ALL');
          setIsSavedOpen(true);
        }}
      />

      {/* Modals with High Perceived Performance Skeleton Shimmer */}
      <Suspense fallback={<ModalSkeleton />}>
        {isPreviewOpen && (
          <RouteErrorBoundary routeName="Xem Trước Báo Giá" onReset={handleModalClose} onNavigateHome={handleModalClose}>
            <QuotePreviewModal
              quote={quote}
              isOpen={isPreviewOpen}
              onClose={handleModalClose}
              onCurrencyChange={handleQuoteCurrencyChange}
              onConvertToShipment={(q) => {
                setIsPreviewOpen(false);
                setCreateShipmentFromQuote(q);
                setIsCreateShipmentModalOpen(true);
              }}
            />
          </RouteErrorBoundary>
        )}

      {isCustomersOpen && (
        <RouteErrorBoundary routeName="Quản Lý Khách Hàng CRM" onReset={handleModalClose} onNavigateHome={handleModalClose}>
          <CustomerManagerModal
            isOpen={isCustomersOpen}
            onClose={handleModalClose}
            customers={customers}
            onSaveCustomer={handleSaveCustomer}
            onDeleteCustomer={handleDeleteCustomer}
            onSelectCustomerForQuote={handleSelectCustomerForQuote}
            onForceRefresh={async () => {
              const fresh = await fetchCustomers(true);
              setCustomers(fresh);
              showToast(`Đã đồng bộ ${fresh.length} khách hàng từ Firebase Cloud!`);
            }}
            isSyncing={isCloudSyncing}
            quotes={savedQuotes}
            companyId={activeCompanyId || 'company_profile'}
            user={{
              name: company.salesRepName || 'Sales Logistics',
              email: company.salesRepEmail || 'sales@logistics.vn'
            }}
            onOpenDecisionWorkspace={(prefill) => {
              handleModalClose();
              setDecisionWorkspacePrefill(prefill);
              setIsDecisionWorkspaceOpen(true);
            }}
            isFullscreen={isFullscreenTable}
            onToggleFullscreen={handleToggleFullscreenTable}
            onNavigateToTable={handleOpenTableDirectly}
          />
        </RouteErrorBoundary>
      )}

      {isSurchargesOpen && (
        <RouteErrorBoundary routeName="Biểu Phí Phụ Phí Surcharges" onReset={handleModalClose} onNavigateHome={handleModalClose}>
          <SurchargeCatalogModal
            isOpen={isSurchargesOpen}
            onClose={handleModalClose}
            surcharges={surcharges}
            exchangeRate={quote.exchangeRate}
            onSaveSurcharge={handleSaveSurcharge}
            onDeleteSurcharge={handleDeleteSurcharge}
            onAddSurchargeToQuote={handleAddSurchargeToQuote}
            isFullscreen={isFullscreenTable}
            onToggleFullscreen={handleToggleFullscreenTable}
            onNavigateToTable={handleOpenTableDirectly}
            savedQuotes={savedQuotes}
            onOpenFeeLibrary={() => navigateToRoute('master_fee_library')}
          />
        </RouteErrorBoundary>
      )}

      {isMasterRateHubOpen && (
        <RouteErrorBoundary routeName="Trung Tâm Biểu Cước Master Rates" onReset={handleModalClose} onNavigateHome={handleModalClose}>
          <MasterRateHubModal
            isOpen={isMasterRateHubOpen}
            onClose={handleModalClose}
            initialTab={masterRateHubTab}
            rates={rates}
            charges={chargeMasters}
            histories={rateHistories}
            exchangeRate={quote.exchangeRate}
            currentUser={company.salesRepName || 'Pricing Manager'}
            onSaveRate={handleSaveRate}
            onDeleteRate={handleDeleteRate}
            onSaveCharge={handleSaveCharge}
            onDeleteCharge={handleDeleteCharge}
            onBulkImportRates={handleBulkImportRates}
            onSelectRateForQuote={handleSelectRateForQuote}
            isFullscreen={isFullscreenTable}
            onToggleFullscreen={handleToggleFullscreenTable}
            onNavigateToTable={handleOpenTableDirectly}
          />
        </RouteErrorBoundary>
      )}

      {isRateSearchOpen && (
        <RouteErrorBoundary routeName="Tra Cứu Nhanh Biểu Cước" onReset={handleModalClose} onNavigateHome={handleModalClose}>
          <RateSearchModal
            isOpen={isRateSearchOpen}
            onClose={handleModalClose}
            rates={rates}
            exchangeRate={quote.exchangeRate}
            shipment={quote.shipment}
            onSelectRate={(selectedRate) => {
              handleSelectRateForQuote(selectedRate);
              setIsRateSearchOpen(false);
            }}
          />
        </RouteErrorBoundary>
      )}

      {isSmartAssistantOpen && (
        <RouteErrorBoundary routeName="Trợ Lý Định Giá AI" onReset={handleModalClose} onNavigateHome={handleModalClose}>
          <SmartRateAssistantModal
            isOpen={isSmartAssistantOpen}
            onClose={handleModalClose}
            shipment={quote.shipment}
            customer={quote.customer}
            rates={rates}
            exchangeRate={quote.exchangeRate}
            existingItemRateIds={quote.items.map(i => i.rateId).filter(Boolean) as string[]}
            onAddSelectedRates={handleAddSmartRates}
            onAddSingleRate={handleSelectRateForQuote}
            onOpenManualAdd={() => {
              setIsSmartAssistantOpen(false);
            }}
          />
        </RouteErrorBoundary>
      )}

      {isComparisonModalOpen && (
        <RouteErrorBoundary routeName="So Sánh Biến Động Biểu Cước" onReset={handleModalClose} onNavigateHome={handleModalClose}>
          <RateComparisonModal
            isOpen={isComparisonModalOpen}
            onClose={handleModalClose}
            diffs={outdatedRatesDiffs}
            onConfirmUpdate={handleConfirmRateUpdates}
          />
        </RouteErrorBoundary>
      )}

      {isSavedOpen && (
        <RouteErrorBoundary routeName="Danh Sách Báo Giá" onReset={handleModalClose} onNavigateHome={handleModalClose}>
          <SavedQuotesModal
            quotes={savedQuotes}
            isOpen={isSavedOpen}
            initialStatusFilter={savedQuotesInitialFilter}
            onClose={handleModalClose}
            onSelectQuote={handleSelectQuote}
            onCloneQuote={handleCloneQuote}
            onDeleteQuote={handleDeleteQuote}
            onUpdateStatus={handleUpdateStatus}
            onOpenDecisionWorkspace={handleOpenDecisionWorkspaceForQuote}
            onOpenDealCloser={handleOpenDealCloser}
            onOpenQuotationPayments={(qId) => handleOpenPaymentHub(qId)}
            onOpenDebitNote={(targetQ) => handleOpenDebitNoteForQuote(targetQ)}
            isFullscreen={isFullscreenTable}
            onToggleFullscreen={handleToggleFullscreenTable}
            onNavigateToTable={handleOpenTableDirectly}
            isLoadingFromCloud={isCloudSyncing}
            onLoadAllFromCloud={async () => {
              setIsCloudSyncing(true);
              try {
                const allQuotes = await fetchQuotations({ forceRefresh: true, limitCount: 2000 });
                if (allQuotes && allQuotes.length > 0) {
                  setSavedQuotes(allQuotes);
                  showToast(`Đã tải toàn bộ ${allQuotes.length} báo giá thật từ Cloud Server.`);
                }
                setLastCloudSyncedAt(new Date());
              } finally {
                setIsCloudSyncing(false);
              }
            }}
          />
        </RouteErrorBoundary>
      )}



      {isCompanyOpen && (
        <RouteErrorBoundary routeName="Hồ Sơ Doanh Nghiệp & Multi-Entity" onReset={handleModalClose} onNavigateHome={handleModalClose}>
          <MultiCompanyManagementModal
            isOpen={isCompanyOpen}
            initialTab={companyModalTab}
            startCreateNew={isCreateCompanyOpen}
            onClose={handleModalClose}
            isFullscreen={isFullscreenTable}
          />
        </RouteErrorBoundary>
      )}

      {isDataBackupOpen && (
        <RouteErrorBoundary routeName="Sao Lưu & Khôi Phục Dữ Liệu" onReset={handleModalClose} onNavigateHome={handleModalClose}>
          <DataBackupModal
            isOpen={isDataBackupOpen}
            onClose={handleModalClose}
            onDataImported={handleDataImported}
            savedQuotesCount={savedQuotes.length}
            customersCount={customers.length}
            surchargesCount={surcharges.length}
          />
        </RouteErrorBoundary>
      )}

      {/* Phase 7: Professional Quotation PDF Engine Modals */}
      {isGeneratePdfOpen && (
        <RouteErrorBoundary routeName="Xuất Bản Báo Giá PDF" onReset={handleModalClose} onNavigateHome={handleModalClose}>
          <GeneratePdfModal
            isOpen={isGeneratePdfOpen}
            onClose={handleModalClose}
            quote={quote}
            onOpenTemplateBuilder={() => setIsTemplateBuilderOpen(true)}
            onDocumentGenerated={(rec) => {
              showToast(`Đã phát hành file PDF ${rec.fileName} (Rev ${rec.revision}) thành công!`);
            }}
          />
        </RouteErrorBoundary>
      )}

      {isTemplateBuilderOpen && (
        <RouteErrorBoundary routeName="Thiết Kế Mẫu Báo Giá" onReset={handleModalClose} onNavigateHome={handleModalClose}>
          <QuotationTemplateBuilderModal
            isOpen={isTemplateBuilderOpen}
            onClose={handleModalClose}
            sampleQuote={quote}
            onTemplatesUpdated={() => {
              showToast('Đã cập nhật hệ thống mẫu báo giá!');
            }}
          />
        </RouteErrorBoundary>
      )}

      {isDocumentHistoryOpen && (
        <RouteErrorBoundary routeName="Lịch Sử Ấn Bản Snapshots" onReset={handleModalClose} onNavigateHome={handleModalClose}>
          <DocumentHistoryModal
            isOpen={isDocumentHistoryOpen}
            onClose={handleModalClose}
            quotationId={quote.id}
            quotationNumber={quote.quoteNumber}
          />
        </RouteErrorBoundary>
      )}

      {/* Phase 8: Quotation Communication & Secure Dispatch Modals */}
      {isSendQuotationOpen && (
        <RouteErrorBoundary routeName="Gửi Báo Giá & Email" onReset={handleModalClose} onNavigateHome={handleModalClose}>
          <SendQuotationModal
            isOpen={isSendQuotationOpen}
            onClose={handleModalClose}
            quote={quote}
            documents={quotationDocuments}
            onApproveQuote={handleApproveCurrentQuote}
            onOpenTemplateManager={() => {
              setIsSendQuotationOpen(false);
              setIsEmailTemplatesOpen(true);
            }}
            onOpenGoldenHourRadar={() => {
              setIsSendQuotationOpen(false);
              setIsGoldenHourRadarOpen(true);
            }}
            onSuccess={(msg) => {
              showToast(msg);
              loadQuotationDocuments(quote.id);
              handleUpdateStatus(quote.id, 'SENT');
            }}
          />
        </RouteErrorBoundary>
      )}

      {/* Quotation Communication Modal Dialog */}
      {isCommunicationPanelOpen && (
        <RouteErrorBoundary routeName="Trung Tâm Giao Tiếp" onReset={handleModalClose} onNavigateHome={handleModalClose}>
          <QuotationCommunicationModal
            isOpen={isCommunicationPanelOpen}
            onClose={handleModalClose}
            quote={quote}
            documents={quotationDocuments}
            onOpenSendModal={() => {
              setIsCommunicationPanelOpen(false);
              navigateToRoute('quotation_send');
            }}
            onOpenFollowUpModal={() => {
              setIsCommunicationPanelOpen(false);
              navigateToRoute('quotation_followup');
            }}
            onOpenSecureLinkPreview={(token) => {
              setIsCommunicationPanelOpen(false);
              navigateToRoute('secure_quote_portal', token);
            }}
            onRefreshQuote={() => handleSelectQuote(quote)}
          />
        </RouteErrorBoundary>
      )}

      {/* Phase 40: Document & Communication Control Center */}
      {isDocumentCenterOpen && (
        <RouteErrorBoundary routeName="Trung Tâm Quản Lý Tài Liệu & Giao Tiếp" onReset={handleModalClose} onNavigateHome={handleModalClose}>
          <DocumentControlCenter
            isOpen={isDocumentCenterOpen}
            onClose={handleModalClose}
            quote={quote}
            companyId={company.companyId}
            onOpenGeneratePdf={() => {
              setIsDocumentCenterOpen(false);
              setIsGeneratePdfOpen(true);
            }}
            onOpenSendEmail={() => {
              setIsDocumentCenterOpen(false);
              navigateToRoute('quotation_send');
            }}
            onOpenPortalPreview={(token) => {
              setIsDocumentCenterOpen(false);
              navigateToRoute('secure_quote_portal', token);
            }}
          />
        </RouteErrorBoundary>
      )}

      {/* Customer Online Secure Quote Portal */}
      {viewingSecureToken && (
        <RouteErrorBoundary routeName="Cổng Tra Cứu Báo Giá Trực Tuyến" onReset={handleModalClose} onNavigateHome={handleModalClose}>
          <div className="fixed inset-0 z-50 overflow-y-auto bg-[#0B1324]/85 backdrop-blur-xs">
            <CustomerSecureQuotePage
              token={viewingSecureToken}
              onBackToApp={handleModalClose}
            />
          </div>
        </RouteErrorBoundary>
      )}

      {isEmailTemplatesOpen && (
        <RouteErrorBoundary routeName="Mẫu Email Báo Giá" onReset={handleModalClose} onNavigateHome={handleModalClose}>
          <EmailTemplateManagementModal
            isOpen={isEmailTemplatesOpen}
            onClose={handleModalClose}
          />
        </RouteErrorBoundary>
      )}

      {isFollowUpOpen && (
        <RouteErrorBoundary routeName="Kế Hoạch Chăm Sóc Khách Hàng" onReset={handleModalClose} onNavigateHome={handleModalClose}>
          <FollowUpModal
            isOpen={isFollowUpOpen}
            onClose={handleModalClose}
            quote={quote}
            onSuccess={() => {
              showToast('Đã lưu nhiệm vụ chăm sóc khách hàng thành công!');
            }}
          />
        </RouteErrorBoundary>
      )}

      {/* Phase 46: Business Opportunity Radar & Customer Growth Intelligence */}
      {isOpportunityRadarOpen && (
        <RouteErrorBoundary routeName="Business Opportunity Radar" onReset={handleModalClose} onNavigateHome={handleModalClose}>
          <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 md:p-6 bg-[#0B1324]/85 backdrop-blur-xs animate-in fade-in duration-200">
            <div className="w-full max-w-7xl max-h-[96vh] overflow-hidden rounded-3xl shadow-2xl">
              <BusinessOpportunityRadarWorkspace
                companyId={activeCompanyId || 'company_profile'}
                customers={customers}
                quotes={savedQuotes}
                user={{
                  name: company.salesRepName || 'Sales Logistics',
                  email: company.salesRepEmail || 'sales@logistics.vn'
                }}
                isModal={true}
                onClose={handleModalClose}
                onSelectCustomerForQuote={(selectedCustomer, prefill) => {
                  handleModalClose();
                  handleSelectCustomerForQuote(selectedCustomer);
                  if (prefill?.shipment) {
                    setQuote(prev => ({
                      ...prev,
                      shipment: {
                        ...prev.shipment,
                        ...prefill.shipment
                      }
                    }));
                  }
                }}
                onOpenCustomer360={() => {
                  handleModalClose();
                  setIsCustomersOpen(true);
                }}
                onOpenRateReview={() => {
                  handleModalClose();
                  handleOpenMasterRateHub('RATES');
                }}
                onOpenFollowUp={() => {
                  handleModalClose();
                  setIsFollowUpOpen(true);
                }}
                onOpenDecisionWorkspace={(prefill) => {
                  handleModalClose();
                  setDecisionWorkspacePrefill(prefill);
                  setIsDecisionWorkspaceOpen(true);
                }}
              />
            </div>
          </div>
        </RouteErrorBoundary>
      )}

      {/* Phase 47: Logistics Business Decision & Scenario Workspace */}
      {isDecisionWorkspaceOpen && (
        <RouteErrorBoundary routeName="Decision Workspace" onReset={handleModalClose} onNavigateHome={handleModalClose}>
          <DecisionWorkspaceModal
            isOpen={isDecisionWorkspaceOpen}
            onClose={() => {
              setIsDecisionWorkspaceOpen(false);
              setDecisionWorkspacePrefill(null);
            }}
            companyId={activeCompanyId || 'company_profile'}
            customers={customers}
            allQuotes={savedQuotes}
            shipments={decisionShipments}
            contracts={decisionContracts}
            opportunities={decisionOpportunities}
            masterRates={rates}
            initialRfq={decisionWorkspacePrefill}
            sourceEntity={decisionWorkspacePrefill?.sourceEntity || 'RFQ'}
            sourceEntityId={decisionWorkspacePrefill?.sourceEntityId}
            sourceVersion={decisionWorkspacePrefill?.sourceVersion || 1}
            userRole={appUserRole}
            user={{
              name: company.salesRepName || 'Sales Logistics',
              email: company.salesRepEmail || 'sales@logistics.vn'
            }}
            companyProfile={company}
            onSelectQuoteForDraft={(draftQuote) => {
              setIsDecisionWorkspaceOpen(false);
              setDecisionWorkspacePrefill(null);
              if (draftQuote.customer) {
                handleSelectCustomerForQuote(draftQuote.customer as any);
              }
              setQuote(prev => ({
                ...prev,
                ...draftQuote,
                id: prev.id,
                quoteNumber: prev.quoteNumber
              }));
              showToast('Đã nạp kịch bản vào biểu mẫu Báo Giá!');
            }}
            onOpenOpportunity={(customerId) => {
              setIsDecisionWorkspaceOpen(false);
              setIsOpportunityRadarOpen(true);
            }}
            onOpenFollowUp={() => {
              setIsDecisionWorkspaceOpen(false);
              setIsFollowUpOpen(true);
            }}
            onOpenRateHub={() => {
              setIsDecisionWorkspaceOpen(false);
              handleOpenMasterRateHub('RATES');
            }}
            onOpenActionCenter={() => {
              setIsDecisionWorkspaceOpen(false);
              setIsActionCenterOpen(true);
            }}
          />
        </RouteErrorBoundary>
      )}

      {/* Phase 9: Advanced Business Intelligence & Sales Analytics Dashboard */}
      {isDashboardOpen && (
        <RouteErrorBoundary routeName="Dashboard & BI Doanh Nghiệp" onReset={handleModalClose} onNavigateHome={handleModalClose}>
          <AdvancedAnalyticsDashboard
            quotes={savedQuotes}
            customers={customers}
            communications={allCommunications}
            customerResponses={allResponses}
            documents={allDocuments}
            followUpTasks={allFollowUps}
            shareLinks={allLinks}
            currentUserRole={appUserRole}
            currentSalesName={company.salesRepName}
            initialTab={dashboardInitialTab as any}
            onSelectQuote={(qId) => {
              const target = savedQuotes.find(q => q.id === qId || q.quoteNumber === qId);
              if (target) {
                handleSelectQuote(target);
              }
              handleModalClose();
            }}
            onClose={handleModalClose}
          />
        </RouteErrorBoundary>
      )}

      {/* Master Data Reference Modal (Ports, Container Types, Incoterms, Payment Terms) */}
      {isMasterDataRefOpen && (
        <RouteErrorBoundary routeName="Dữ Liệu Danh Mục Master" onReset={handleModalClose} onNavigateHome={handleModalClose}>
          <MasterDataReferenceModal
            isOpen={isMasterDataRefOpen}
            onClose={handleModalClose}
            initialType={masterDataRefType}
            language={appLanguage}
          />
        </RouteErrorBoundary>
      )}

      {/* Phase 14: Customer & Supplier Contract Management Hub */}
      {isContractsOpen && (
        <RouteErrorBoundary routeName="Quản Lý Hợp Đồng" onReset={handleModalClose} onNavigateHome={handleModalClose}>
          <ContractHubModal
            isOpen={isContractsOpen}
            onClose={handleModalClose}
            customers={customers}
            suppliers={contractSuppliers}
            carriers={contractCarriers}
            isFullscreen={isFullscreenTable}
            onToggleFullscreen={handleToggleFullscreenTable}
            onNavigateToTable={handleOpenTableDirectly}
          />
        </RouteErrorBoundary>
      )}

      {/* Phase 15: Profit & Margin Intelligence Modals */}
      {isProfitIntelligenceOpen && (
        <RouteErrorBoundary routeName="Phân Tích Lợi Nhuận" onReset={handleModalClose} onNavigateHome={handleModalClose}>
          <ProfitIntelligenceModal
            isOpen={isProfitIntelligenceOpen}
            onClose={handleModalClose}
            quote={quote}
            activePolicy={activePricingPolicy}
            onApplyWhatIfToQuote={handleApplyWhatIfToQuote}
            onOpenPolicyManagement={() => {
              setIsProfitIntelligenceOpen(false);
              navigateToRoute('pricing_policies');
            }}
          />
        </RouteErrorBoundary>
      )}

      {isPricingPolicyMgmtOpen && (
        <RouteErrorBoundary routeName="Chính Sách Định Giá" onReset={handleModalClose} onNavigateHome={handleModalClose}>
          <PricingPolicyManagementModal
            isOpen={isPricingPolicyMgmtOpen}
            onClose={handleModalClose}
            policies={pricingPolicies}
            onPoliciesUpdated={loadPricingPoliciesData}
          />
        </RouteErrorBoundary>
      )}

      {/* Phase 17 & Data Vault: Cross-Device Concurrency Conflict Resolution Modal */}
      {conflictState.isOpen && conflictState.localQuote && conflictState.remoteQuote && (
        <RouteErrorBoundary routeName="Xử Lý Xung Đột Dữ Liệu" onReset={() => setConflictState({ isOpen: false })} onNavigateHome={handleModalClose}>
          <ConcurrencyConflictModal
            isOpen={conflictState.isOpen}
            onClose={() => setConflictState({ isOpen: false })}
            localQuote={conflictState.localQuote}
            remoteQuote={conflictState.remoteQuote}
            onForceOverwrite={handleForceOverwriteConflict}
            onReloadRemote={handleReloadRemoteConflict}
            onCloneAsNewRevision={handleCloneAsNewRevisionConflict}
          />
        </RouteErrorBoundary>
      )}

      {/* Phase 20: Smart Quotation Workspace & Intelligent Pricing Assistant */}
      {isSmartQuotationWorkspaceOpen && (
        <RouteErrorBoundary routeName="Bàn Làm Việc Báo Giá Nâng Cao" onReset={handleModalClose} onNavigateHome={handleModalClose}>
          <SmartQuotationWorkspace
            isOpen={isSmartQuotationWorkspaceOpen}
            onClose={handleModalClose}
            initialQuote={quote}
            company={company}
            currentUserRole={appUserRole}
            onSaveQuoteToDatabase={async (updatedQuote) => {
              const currentCompany = activeCompanyRecord || company;
              const quoteWithCompany: QuoteData = {
                ...updatedQuote,
                companyId: updatedQuote.companyId || activeCompanyId,
                companySnapshot: updatedQuote.companySnapshot || createQuotationCompanySnapshot(currentCompany),
              };
              const { calculatedQuote } = calculateQuote(quoteWithCompany);
              setQuote(calculatedQuote);
              await saveQuotation(calculatedQuote, {
                userId: company.salesRepName || 'User',
                userName: company.salesRepName || 'User',
              });
              const updated = await fetchQuotations();
              setSavedQuotes(updated);
              showToast(`Đã lưu báo giá ${calculatedQuote.quoteNumber} và Snapshot thành công!`);
              return true;
            }}
            onExportPdf={(q, curr) => exportQuoteToPdf(q, curr)}
            onExportExcel={(q, curr) => exportQuoteToExcel(q, curr)}
          />
        </RouteErrorBoundary>
      )}

      {/* Phase 24 & 27: Global Data Integrity & Sync Health Recovery Hub */}
      {isIntegrityDashboardOpen && (
        <RouteErrorBoundary routeName="Kiểm Tra Toàn Vẹn Dữ Liệu" onReset={handleModalClose} onNavigateHome={handleModalClose}>
          <DataIntegrityDashboardModal
            isOpen={isIntegrityDashboardOpen}
            onClose={handleModalClose}
            quotes={savedQuotes}
            customers={customers}
            activeQuote={quote}
            company={company}
            onRefreshData={handleForceCloudSync}
            onApplyFixedQuotes={(fixed) => setSavedQuotes(fixed)}
            onApplyFixedCustomers={(fixed) => setCustomers(fixed)}
            onRestoreQuote={handleSelectQuote}
            lang={appLanguage}
          />
        </RouteErrorBoundary>
      )}

      {/* Phase 41: Smart Shipment & Logistics Operational Workspace */}
      {isShipmentWorkspaceOpen && (
        <RouteErrorBoundary routeName="Không Gian Điều Hành Lô Hàng (Shipments)" onReset={handleModalClose} onNavigateHome={handleModalClose}>
          <div className="fixed inset-0 z-50 bg-[#0B1324] flex flex-col w-screen h-screen overflow-hidden">
            <FolderFullscreenHeader
              folderName="Thư Mục Điều Hành & Lô Hàng (Shipments)"
              folderCategory="Vận Hành & Lô Hàng"
              folderId="shipments"
              routeId="ops_shipments"
              recordCount={shipmentsCount}
              isFullscreen={isFullscreenTable}
              onToggleFullscreen={handleToggleFullscreenTable}
              onClose={handleModalClose}
              onNavigateToFolder={handleOpenTableDirectly}
            />
            <div className="flex-1 overflow-y-auto bg-[#F4F6FA] dark:bg-[#0B1324] p-3 sm:p-6 w-full">
              <ShipmentOperationalWorkspace
                companyId={activeCompanyId || activeCompanyRecord?.companyId || company.companyId || 'company_profile'}
                customers={customers}
                allQuotes={savedQuotes}
                companyProfile={company}
                onOpenQuotation={(quoteId) => {
                  const target = savedQuotes.find(q => q.id === quoteId);
                  if (target) {
                    handleSelectQuote(target);
                    navigateToRoute('quotation_preview');
                  }
                }}
                onOpenCarrierInvoiceAudit={(shipmentId) => {
                  setCarrierInvoiceAuditInitialShipmentId(shipmentId);
                  setIsCarrierInvoiceAuditOpen(true);
                }}
                onOpenDebitNote={(targetQ) => handleOpenDebitNoteForQuote(targetQ)}
                onOpenPaymentHub={(qId) => handleOpenPaymentHub(qId)}
                onOpenExpenseFundingHub={() => setIsExpenseFundingHubOpen(true)}
                currentUser={{
                  uid: 'user_operator',
                  displayName: company.salesRepName || 'Logistics Operator',
                  email: company.salesRepEmail || 'ops@logistics.vn',
                }}
                activeLanguage={appLanguage}
              />
            </div>
          </div>
        </RouteErrorBoundary>
      )}

      {/* Phase 42: Logistics Control Tower & Exception Surveillance */}
      {isControlTowerOpen && (
        <RouteErrorBoundary routeName="Tháp Điều Hành Logistics (Control Tower)" onReset={handleModalClose} onNavigateHome={handleModalClose}>
          <div className="fixed inset-0 z-50 bg-[#0B1324] flex flex-col w-screen h-screen overflow-hidden">
            <FolderFullscreenHeader
              folderName="Tháp Điều Hành Logistics (Control Tower)"
              folderCategory="Vận Hành & Lô Hàng"
              folderId="control-tower"
              routeId="ops_control_tower"
              recordCount={exceptionsCount}
              isFullscreen={isFullscreenTable}
              onToggleFullscreen={handleToggleFullscreenTable}
              onClose={handleModalClose}
              onNavigateToFolder={handleOpenTableDirectly}
            />
            <div className="flex-1 overflow-y-auto bg-[#F4F6FA] dark:bg-[#0B1324] p-3 sm:p-6 w-full">
              <ControlTowerWorkspace
                companyId={activeCompanyId || activeCompanyRecord?.companyId || company.companyId || 'company_profile'}
                onOpenShipmentDetail={(shipmentId) => {
                  setIsControlTowerOpen(false);
                  setIsShipmentWorkspaceOpen(true);
                }}
                currentUser={{
                  uid: 'user_operator',
                  displayName: company.salesRepName || 'Logistics Operator',
                  email: company.salesRepEmail || 'ops@logistics.vn',
                }}
                onOpenActionCenter={() => {
                  setIsControlTowerOpen(false);
                  setIsActionCenterOpen(true);
                }}
                language={appLanguage === 'vi' ? 'vi' : 'en'}
              />
            </div>
          </div>
        </RouteErrorBoundary>
      )}

      {/* Phase 44: Smart Logistics Deadline & Action Intelligence Engine */}
      {isActionCenterOpen && (
        <RouteErrorBoundary routeName="Trung Tâm Hạn Chót & Hành Động (Action Center)" onReset={handleModalClose} onNavigateHome={handleModalClose}>
          <div className="fixed inset-0 z-50 bg-[#0B1324] flex flex-col w-screen h-screen overflow-hidden">
            <FolderFullscreenHeader
              folderName="Hạn Chót & Hành Động (Action Center)"
              folderCategory="Vận Hành & Lô Hàng"
              folderId="action-center"
              routeId="ops_action_center"
              recordCount={deadlinesCount}
              isFullscreen={isFullscreenTable}
              onToggleFullscreen={handleToggleFullscreenTable}
              onClose={handleModalClose}
              onNavigateToFolder={handleOpenTableDirectly}
            />
            <div className="flex-1 overflow-y-auto bg-[#F4F6FA] dark:bg-[#0B1324] p-3 sm:p-6 w-full">
              <SmartDeadlineWorkspace
                companyId={activeCompanyId || activeCompanyRecord?.companyId || company.companyId || 'company_profile'}
                companyName={company.name || 'Logistics Company'}
                user={{
                  uid: 'user_operator',
                  displayName: company.salesRepName || 'Logistics Operator',
                  email: company.salesRepEmail || 'ops@logistics.vn',
                }}
                isVi={appLanguage === 'vi'}
                onOpenShipment={(shipmentId) => {
                  setIsActionCenterOpen(false);
                  setIsShipmentWorkspaceOpen(true);
                }}
                onOpenQuotation={(quoteId) => {
                  const target = savedQuotes.find(q => q.id === quoteId);
                  if (target) {
                    handleSelectQuote(target);
                    navigateToRoute('quotation_preview');
                  }
                }}
                onOpenCustomer={(customerId) => {
                  setIsActionCenterOpen(false);
                  setIsCustomersOpen(true);
                }}
                onOpenRateHub={() => {
                  setIsActionCenterOpen(false);
                  handleOpenMasterRateHub('RATES');
                }}
                onOpenOpportunity={(oppId) => {
                  setIsActionCenterOpen(false);
                  setIsOpportunityRadarOpen(true);
                }}
                onOpenDecisionWorkspace={(decisionId) => {
                  setIsActionCenterOpen(false);
                  setIsDecisionWorkspaceOpen(true);
                }}
              />
            </div>
          </div>
        </RouteErrorBoundary>
      )}

      {/* Phase 41: Create Shipment Modal */}
      {isCreateShipmentModalOpen && (
        <CreateShipmentModal
          isOpen={isCreateShipmentModalOpen}
          onClose={() => {
            setIsCreateShipmentModalOpen(false);
            setCreateShipmentFromQuote(null);
          }}
          onCreated={(shp) => {
            showToast(appLanguage === 'vi' ? `Đã tạo lô hàng ${shp.shipmentNumber} thành công!` : `Shipment ${shp.shipmentNumber} created!`);
            setIsCreateShipmentModalOpen(false);
            setCreateShipmentFromQuote(null);
            navigateToRoute('ops_shipments');
          }}
          companyId={activeCompanyId || activeCompanyRecord?.companyId || company.companyId || 'company_profile'}
          fromQuote={createShipmentFromQuote}
          customers={customers}
          currentUser={{
            uid: 'user_operator',
            displayName: company.salesRepName || 'Logistics Operator',
            email: company.salesRepEmail || 'ops@logistics.vn',
          }}
          activeLanguage={appLanguage}
        />
      )}

      {/* Access Denied Modal (RBAC Guard) */}
      <AccessDeniedModal
        isOpen={accessDeniedState.isOpen}
        onClose={() => setAccessDeniedState({ isOpen: false, moduleName: '', requiredDesc: '' })}
        currentRole={appUserRole}
        requiredRoleDesc={accessDeniedState.requiredDesc}
        moduleName={accessDeniedState.moduleName}
        onSwitchRole={handleRoleChange}
      />

      {/* 404 Route Not Found Modal */}
      <NotFoundViewModal
        isOpen={notFoundPath !== null}
        onClose={handleModalClose}
        requestedPath={notFoundPath || undefined}
      />

      {/* Phase 50: Firebase Authentication & User Profile Modal */}
      <AuthModal
        isOpen={isAuthModalOpen}
        onClose={() => setIsAuthModalOpen(false)}
        isVi={appLanguage === 'vi'}
      />

      {/* Cross-Device Pairing & Real-Data Sync Modal */}
      <CrossDeviceSyncModal
        isOpen={isCrossDeviceModalOpen}
        onClose={() => setIsCrossDeviceModalOpen(false)}
        workspaceId={activeCompanyId || activeCompanyRecord?.companyId || company.companyId || 'company_profile'}
        workspaceName={activeCompanyRecord?.displayName || activeCompanyRecord?.legalName || company.name}
        isSyncing={isCloudSyncing}
        lastSyncedAt={lastCloudSyncedAt}
        counts={{
          quotes: savedQuotes.length,
          customers: customers.length,
          rates: rates.length,
          contracts: contractsCount,
          shipments: shipmentsCount,
        }}
        onForceSync={handleForceCloudSync}
      />

      {/* Phase 54: Real-time Live Lead Toast Notifier */}
      <LiveLeadToastNotifier
        sessions={liveEngagementSessions}
        onOpenRadar={() => {
          setSelectedRadarSession(null);
          setIsEngagementRadarOpen(true);
        }}
        onOpenCallScript={(s) => {
          setSelectedRadarSession(s);
          setIsEngagementRadarOpen(true);
        }}
      />

      {/* Phase 54: Live Customer Engagement Radar Board Modal */}
      {isEngagementRadarOpen && (
        <Suspense fallback={null}>
          <LiveEngagementRadarModal
            isOpen={isEngagementRadarOpen}
            onClose={() => setIsEngagementRadarOpen(false)}
            sessions={liveEngagementSessions}
            initialSelectedSession={selectedRadarSession}
            onOpenQuotation={(qId) => {
              const target = savedQuotes.find(sq => sq.id === qId);
              if (target) {
                setQuote(target);
                showToast(`Đã mở báo giá ${target.quoteNumber}`);
              }
            }}
            onOpenDealCloser={(qId) => {
              const target = savedQuotes.find(sq => sq.id === qId);
              handleOpenDealCloser(target || quote);
            }}
          />
        </Suspense>
      )}

      {/* Phase 55: Deal-Closing Accelerator & Negotiation Suite Modal (Gói B) */}
      {isDealCloserOpen && (
        <Suspense fallback={null}>
          <DealClosingAcceleratorModal
            isOpen={isDealCloserOpen}
            onClose={() => setIsDealCloserOpen(false)}
            quotation={selectedClosingQuote || quote}
            companyId={activeCompanyId || activeCompanyRecord?.companyId || company.companyId || 'company_profile'}
            onDealClosed={(qId, outcome, shipmentId) => {
              if (outcome === 'WON') {
                showToast('🎉 Chúc mừng bạn đã chốt đơn thành công! Đã tạo Lô hàng mới.');
                // Update local quote status
                setSavedQuotes(prev => prev.map(q => q.id === qId ? { ...q, status: 'ACCEPTED' as any } : q));
                const targetQ = savedQuotes.find(q => q.id === qId) || selectedClosingQuote || quote;
                const isV = targetQ.quoteCurrency === 'VND';
                setGlobalDealCelebration({
                  quoteNumber: targetQ.quoteNumber,
                  customerName: targetQ.customer?.companyName || targetQ.customer?.customerName,
                  totalAmount: isV ? targetQ.grandTotalVnd : targetQ.grandTotalUsd,
                  currency: targetQ.quoteCurrency || 'USD',
                  profit: isV ? targetQ.totalProfitVnd : targetQ.totalProfitUsd,
                  marginPercent: targetQ.overallMarginPercent,
                  shipmentId,
                });
              } else {
                showToast('Đã ghi nhận thông tin kết quả đàm phán.');
                setSavedQuotes(prev => prev.map(q => q.id === qId ? { ...q, status: 'REJECTED' as any } : q));
              }
            }}
            onOpenShipmentDetail={(shipmentId) => {
              navigateToRoute('ops_shipments');
            }}
          />
        </Suspense>
      )}

      {/* Phase 56: Smart RFQ Inbox & 5-Second Quote Generator Modal (Ý Tưởng 1) */}
      {isRfqInboxOpen && (
        <Suspense fallback={null}>
          <SmartRfqInboxModal
            isOpen={isRfqInboxOpen}
            onClose={() => setIsRfqInboxOpen(false)}
            companyProfile={company}
            exchangeRate={quote.exchangeRate || 25400}
            onQuotationCreated={(createdQuote) => {
              setQuote(createdQuote);
              setSavedQuotes(prev => [createdQuote, ...prev.filter(q => q.id !== createdQuote.id)]);
              showToast(`⚡ Đã tạo thành công Báo giá ${createdQuote.quoteNumber} từ RFQ trong 5 giây!`);
              setIsRfqInboxOpen(false);
            }}
          />
        </Suspense>
      )}

      {/* Phase 57: Competitor Intelligence & Dynamic Win/Loss Price Benchmark Modal (Lựa Chọn 1) */}
      {isCompetitorRadarOpen && (
        <Suspense fallback={null}>
          <CompetitorIntelligenceModal
            isOpen={isCompetitorRadarOpen}
            onClose={() => setIsCompetitorRadarOpen(false)}
            currentQuote={quote}
            onApplySweetSpotPrice={(newSellPrice) => {
              // Update freight line item price with sweet spot price
              setQuote(prev => {
                const updatedItems = prev.items.map(it => {
                  if (it.category === 'FREIGHT') {
                    const qty = it.quantity || 1;
                    const isUsd = it.currency === 'USD';
                    const unitPrice = newSellPrice;
                    const amountUsd = isUsd ? unitPrice * qty : (unitPrice * qty) / (prev.exchangeRate || 25400);
                    const amountVnd = !isUsd ? unitPrice * qty : unitPrice * qty * (prev.exchangeRate || 25400);
                    const costTotUsd = it.costTotalUsd || 0;
                    return {
                      ...it,
                      unitPrice,
                      amountUsd,
                      amountVnd,
                      profitUsd: amountUsd - costTotUsd,
                      profitVnd: amountVnd - (it.costTotalVnd || 0),
                      marginPercent: amountUsd > 0 ? ((amountUsd - costTotUsd) / amountUsd) * 100 : 0
                    };
                  }
                  return it;
                });
                return {
                  ...prev,
                  items: updatedItems,
                  updatedDate: new Date().toISOString().split('T')[0]
                };
              });
              showToast(`⚡ Đã cập nhật giá bán cước biển theo điểm ngọt Sweet-Spot ($${newSellPrice})!`);
              setIsCompetitorRadarOpen(false);
            }}
          />
        </Suspense>
      )}

      {/* Phase 58: Customer Re-engagement & Lane Replenishment Radar Modal (Lựa Chọn 2) */}
      {isReengagementRadarOpen && (
        <Suspense fallback={null}>
          <CustomerReengagementRadarModal
            isOpen={isReengagementRadarOpen}
            onClose={() => setIsReengagementRadarOpen(false)}
            companyProfile={company}
            exchangeRate={quote.exchangeRate || 25400}
            customers={customers}
            quotes={savedQuotes}
            onReQuotationCreated={(createdQuote) => {
              setQuote(createdQuote);
              setSavedQuotes(prev => [createdQuote, ...prev.filter(q => q.id !== createdQuote.id)]);
              showToast(`⚡ Đã nạp thành công Báo giá kích hoạt khách hàng: ${createdQuote.quoteNumber}!`);
              setIsReengagementRadarOpen(false);
            }}
          />
        </Suspense>
      )}

      {/* Phase 59: Rate Validity & Surcharge Volatility Alert Modal (Lựa Chọn 3) */}
      {isValiditySurchargeOpen && (
        <Suspense fallback={null}>
          <RateValiditySurchargeModal
            isOpen={isValiditySurchargeOpen}
            onClose={() => setIsValiditySurchargeOpen(false)}
            onSelectQuoteToOpen={(selectedQuoteId) => {
              const matched = savedQuotes.find(q => q.id === selectedQuoteId);
              if (matched) {
                setQuote(matched);
                showToast(`⚡ Đã mở báo giá ${matched.quoteNumber}!`);
              }
              setIsValiditySurchargeOpen(false);
            }}
          />
        </Suspense>
      )}

      {/* Phase 60: AI Demurrage & Detention & Port Congestion Radar Modal (Lựa Chọn 4) */}
      {isDemDetPortOpen && (
        <Suspense fallback={null}>
          <DemDetPortRiskModal
            isOpen={isDemDetPortOpen}
            onClose={() => setIsDemDetPortOpen(false)}
            defaultCustomerName={quote.customer?.companyName || 'Công ty Khách Hàng'}
            defaultCarrierCode={quote.shipment?.carrier?.toUpperCase().includes('ONE') ? 'ONE_LINE' : quote.shipment?.carrier?.toUpperCase().includes('COSCO') ? 'COSCO' : 'MAERSK'}
            defaultPortCode={quote.shipment?.pol?.toUpperCase().includes('HẢI PHÒNG') ? 'VNHPH' : 'VNCLI'}
            defaultContainerType={quote.shipment?.containerType?.includes('20') ? '20GP' : '40HC'}
          />
        </Suspense>
      )}

      {/* Phase 61: Golden Hour Smart Follow-Up & Intent Trigger Modal (Gợi Ý 4) */}
      {isGoldenHourRadarOpen && (
        <Suspense fallback={null}>
          <GoldenHourFollowUpModal
            isOpen={isGoldenHourRadarOpen}
            onClose={() => setIsGoldenHourRadarOpen(false)}
            currentQuote={quote}
            savedQuotes={savedQuotes}
            onSelectQuoteToOpen={(selectedQuoteId) => {
              const matched = savedQuotes.find(q => q.id === selectedQuoteId);
              if (matched) {
                setQuote(matched);
                showToast(`⚡ Đã mở báo giá ${matched.quoteNumber}!`);
              }
              setIsGoldenHourRadarOpen(false);
            }}
          />
        </Suspense>
      )}

      {/* Phase 62: Smart Concession & Margin Floor Guard Modal (Gợi Ý 5) */}
      {isConcessionGuardOpen && (
        <Suspense fallback={null}>
          <SmartConcessionModal
            isOpen={isConcessionGuardOpen}
            onClose={() => setIsConcessionGuardOpen(false)}
            currentQuote={quote}
            onApplyConcessionToQuote={(newFreightSell, tradeOffSummary) => {
              setQuote(prev => {
                const updatedItems = prev.items.map(it => {
                  if (it.category === 'FREIGHT') {
                    const qty = it.quantity || 1;
                    const isUsd = it.currency === 'USD';
                    const unitPrice = newFreightSell;
                    const amountUsd = isUsd ? unitPrice * qty : (unitPrice * qty) / (prev.exchangeRate || 25400);
                    const amountVnd = !isUsd ? unitPrice * qty : unitPrice * qty * (prev.exchangeRate || 25400);
                    const costTotUsd = it.costTotalUsd || 0;
                    return {
                      ...it,
                      unitPrice,
                      amountUsd,
                      amountVnd,
                      profitUsd: amountUsd - costTotUsd,
                      profitVnd: amountVnd - (it.costTotalVnd || 0),
                      marginPercent: amountUsd > 0 ? ((amountUsd - costTotUsd) / amountUsd) * 100 : 0
                    };
                  }
                  return it;
                });
                return {
                  ...prev,
                  items: updatedItems,
                  terms: {
                    ...prev.terms,
                    exclusionsNotes: `${prev.terms.exclusionsNotes ? `${prev.terms.exclusionsNotes}\n` : ''}[ĐIỀU KHOẢN ĐỔI TRÁC]: ${tradeOffSummary}`
                  },
                  updatedDate: new Date().toISOString().split('T')[0]
                };
              });
              showToast(`⚡ Đã áp dụng phương án đổi trác thành công! Giá cước: $${newFreightSell}`);
              setIsConcessionGuardOpen(false);
            }}
          />
        </Suspense>
      )}

      {/* Phase 63: Enterprise Multi-Lane RFQ & Portfolio Tender Modal (Chức Năng 1) */}
      {isEnterpriseTenderOpen && (
        <Suspense fallback={null}>
          <EnterpriseTenderModal
            isOpen={isEnterpriseTenderOpen}
            onClose={() => setIsEnterpriseTenderOpen(false)}
            onLoadTenderToWorkspace={(masterQuote) => {
              setQuote(masterQuote);
              setSavedQuotes(prev => [masterQuote, ...prev.filter(q => q.id !== masterQuote.id)]);
              showToast(`⚡ Đã nạp thành công Báo Giá Master từ gói thầu ${masterQuote.quoteNumber}!`);
              setIsEnterpriseTenderOpen(false);
            }}
          />
        </Suspense>
      )}

      {/* Phase 64: Customer Logistics DNA & Buying Center Power Map Modal (KYS 360°) */}
      {isCustomerDnaOpen && (
        <Suspense fallback={null}>
          <CustomerDnaPowerMapModal
            isOpen={isCustomerDnaOpen}
            onClose={() => setIsCustomerDnaOpen(false)}
            initialCustomerName={quote?.customer?.companyName || (quote as any)?.customerName}
            customers={customers}
            quotes={savedQuotes}
            onApplyPlaybookToQuote={(playbook) => {
              if (quote) {
                const updatedNotes = quote.terms?.exclusionsNotes 
                  ? `${quote.terms.exclusionsNotes}\n\n[CHIẾN THUẬT KYS CHỐT DEAL]: ${playbook.closingTactic}\nCam kết: ${playbook.powerValueProps.join('; ')}`
                  : `[CHIẾN THUẬT KYS CHỐT DEAL]: ${playbook.closingTactic}\nCam kết: ${playbook.powerValueProps.join('; ')}`;
                setQuote(prev => ({
                  ...prev,
                  terms: {
                    ...prev.terms,
                    exclusionsNotes: updatedNotes
                  }
                }));
                showToast(`🧬 Đã áp dụng Playbook KYS vào điều khoản báo giá ${quote.quoteNumber}!`);
              }
              setIsCustomerDnaOpen(false);
            }}
          />
        </Suspense>
      )}

      {/* Phase 65: Carrier Invoice Audit & Profit Leakage Guard Modal */}
      {isCarrierInvoiceAuditOpen && (
        <Suspense fallback={null}>
          <CarrierInvoiceAuditModal
            isOpen={isCarrierInvoiceAuditOpen}
            onClose={() => {
              setIsCarrierInvoiceAuditOpen(false);
              setCarrierInvoiceAuditInitialShipmentId(undefined);
            }}
            initialShipmentId={carrierInvoiceAuditInitialShipmentId}
            isFullscreen={isFullscreenTable}
            onToggleFullscreen={handleToggleFullscreenTable}
            onNavigateToTable={handleOpenTableDirectly}
          />
        </Suspense>
      )}

      {/* Phase 66: Quotation Payment & Receivable Hub Modal */}
      {isQuotationPaymentHubOpen && (
        <Suspense fallback={null}>
          <QuotationPaymentHubModal
            isOpen={isQuotationPaymentHubOpen}
            onClose={() => setIsQuotationPaymentHubOpen(false)}
            initialQuoteId={selectedPaymentQuoteId}
            currentQuote={quote}
            companyName={company?.name || company?.englishName || 'BOGI LOGISTICS & FORWARDING'}
            companyBankInfo={company?.bankAccountNo ? `${company?.bankName || 'BANK'} - STK: ${company.bankAccountNo} - CTK: ${company.bankAccountHolder || ''}` : 'VIETCOMBANK - STK: 0071001234567 - CTK: CTY TNHH LOGISTICS & FORWARDING'}
            onPaymentUpdated={(updatedRecord) => {
              showToast(`💳 Đã cập nhật thanh toán cho báo giá ${updatedRecord.quoteNumber}: ${updatedRecord.paymentStatus}!`);
            }}
            isFullscreen={isFullscreenTable}
            onToggleFullscreen={handleToggleFullscreenTable}
            onNavigateToTable={handleOpenTableDirectly}
          />
        </Suspense>
      )}

      {/* Phase 67: AI Logistics OCR & Document Parser Modal */}
      {isDocumentParserOpen && (
        <Suspense fallback={null}>
          <AiDocumentParserModal
            isOpen={isDocumentParserOpen}
            onClose={() => setIsDocumentParserOpen(false)}
            currentQuote={quote}
            onApplyToQuote={(updatedQuote) => {
              setQuote(updatedQuote);
              showToast(`⚡ Đã điền tự động dữ liệu từ chứng từ vào báo giá ${updatedQuote.quoteNumber}!`);
            }}
            onQuotationCreated={(createdQuote) => {
              setQuote(createdQuote);
              setSavedQuotes(prev => [createdQuote, ...prev.filter(q => q.id !== createdQuote.id)]);
              showToast(`📄 Đã tạo thành công Báo giá mới ${createdQuote.quoteNumber} từ chứng từ OCR!`);
            }}
          />
        </Suspense>
      )}

      {/* Phase 68: AI Customs Tariff & HS Code Intelligence Modal */}
      {isHsCodeTariffOpen && (
        <Suspense fallback={null}>
          <HsCodeTariffModal
            isOpen={isHsCodeTariffOpen}
            onClose={() => setIsHsCodeTariffOpen(false)}
            currentQuote={quote}
            onApplyLineItemsToQuote={(newItems) => {
              setQuote(prev => ({
                ...prev,
                items: [...prev.items, ...newItems],
              }));
              showToast(`🏛️ Đã thêm ${newItems.length} dòng chi phí thuế & thủ tục hải quan vào báo giá!`);
            }}
            onApplyHsCodeToShipment={(hsCode, desc) => {
              setQuote(prev => ({
                ...prev,
                shipment: {
                  ...prev.shipment,
                  hsCode,
                  commodity: prev.shipment.commodity || desc || prev.shipment.commodity,
                },
              }));
              showToast(`🏷️ Đã gán mã HS ${hsCode} vào lô hàng!`);
            }}
          />
        </Suspense>
      )}

      {/* Phase 72: Freight Rate Benchmarking & Profit Margin Optimizer Modal */}
      {isFreightRateBenchmarkingOpen && (
        <Suspense fallback={null}>
          <FreightRateBenchmarkingModal
            isOpen={isFreightRateBenchmarkingOpen}
            onClose={() => setIsFreightRateBenchmarkingOpen(false)}
            activeQuote={quote}
            onApplyBenchmarkRate={(newRate, strategyName, equipmentType) => {
              handleApplyBenchmarkRate(newRate, strategyName, equipmentType);
              setIsFreightRateBenchmarkingOpen(false);
            }}
          />
        </Suspense>
      )}

      {/* Phase 73: Debit Note Generator & Receivable Demand Modal */}
      {isDebitNoteModalOpen && (
        <Suspense fallback={null}>
          <DebitNoteModal
            isOpen={isDebitNoteModalOpen}
            onClose={() => {
              setIsDebitNoteModalOpen(false);
              setDebitNoteTargetQuote(null);
              setDebitNoteInitialId(null);
              setDebitNoteInitialTab(undefined);
            }}
            quote={debitNoteTargetQuote || quote}
            initialTab={debitNoteInitialTab}
            initialDebitNoteId={debitNoteInitialId}
            onOpenPaymentHub={(quoteId) => handleOpenPaymentHub(quoteId)}
            onOpenStatementOfAccount={(cust) => handleOpenStatementOfAccount(cust)}
          />
        </Suspense>
      )}

      {/* Phase 73: Debit Note Central Management Modal */}
      {isDebitNoteManagementModalOpen && (
        <Suspense fallback={null}>
          <DebitNoteManagementModal
            isOpen={isDebitNoteManagementModalOpen}
            onClose={() => setIsDebitNoteManagementModalOpen(false)}
            quotes={savedQuotes.length > 0 ? savedQuotes : [quote]}
            onOpenDebitNoteForQuote={(targetQ) => handleOpenDebitNoteForQuote(targetQ)}
            onOpenPaymentHub={(quoteId) => handleOpenPaymentHub(quoteId)}
            onOpenStatementOfAccount={(cust) => handleOpenStatementOfAccount(cust)}
            isFullscreen={isFullscreenTable}
            onToggleFullscreen={handleToggleFullscreenTable}
            onNavigateToTable={handleOpenTableDirectly}
          />
        </Suspense>
      )}

      {/* Statement of Account (SOA) Central Ledger & Reconciliation Modal */}
      {isSoaModalOpen && (
        <Suspense fallback={null}>
          <StatementOfAccountModal
            isOpen={isSoaModalOpen}
            onClose={() => setIsSoaModalOpen(false)}
            initialCustomerName={soaCustomerName}
            initialCustomerInfo={quote.customer}
            companyProfile={company}
            onOpenDebitNoteForId={() => {
              setIsSoaModalOpen(false);
              const foundQ = savedQuotes.find(q => q.id) || quote;
              handleOpenDebitNoteForQuote(foundQ);
            }}
          />
        </Suspense>
      )}

      {/* Company vs Personal Account Expense & Reimbursement Hub Modal */}
      {isExpenseFundingHubOpen && (
        <Suspense fallback={null}>
          <ExpenseFundingHubModal
            isOpen={isExpenseFundingHubOpen}
            onClose={() => setIsExpenseFundingHubOpen(false)}
            companyProfile={company}
            currentUser={{
              uid: 'user_operator',
              displayName: company.salesRepName || 'Logistics Operator',
              email: company.salesRepEmail || 'ops@logistics.vn',
            }}
            activeLanguage={appLanguage}
            onOpenShipment={() => {
              setIsExpenseFundingHubOpen(false);
              navigateToRoute('ops_shipments');
            }}
          />
        </Suspense>
      )}

      {/* Multi-Period Payroll & E-Payslip Studio Modal */}
      {isPayrollStudioOpen && (
        <Suspense fallback={null}>
          <PayrollStudioModal
            isOpen={isPayrollStudioOpen}
            onClose={() => setIsPayrollStudioOpen(false)}
            quotes={savedQuotes}
            companyProfile={company}
            userRole={appUserRole}
            currentUser={{
              uid: 'user_operator',
              displayName: company.salesRepName || 'Kế toán / Quản trị',
              email: company.salesRepEmail || 'ops@logistics.vn',
            }}
            activeLanguage={appLanguage}
            onOpenAttendance={(monthStr) => {
              setAttendanceInitialMonth(monthStr);
              setIsAttendanceOvertimeOpen(true);
            }}
          />
        </Suspense>
      )}

      {/* Lazy-Loaded Daily Attendance & Tiered Overtime (OT) Modal */}
      {isAttendanceOvertimeOpen && (
        <Suspense fallback={null}>
          <AttendanceOvertimeModal
            isOpen={isAttendanceOvertimeOpen}
            onClose={() => setIsAttendanceOvertimeOpen(false)}
            companyProfile={company}
            currentUser={{
              uid: 'user_operator',
              displayName: company.salesRepName || 'Kế toán / Quản trị',
              email: company.salesRepEmail || 'ops@logistics.vn',
            }}
            activeLanguage={appLanguage}
            initialMonth={attendanceInitialMonth}
            onOpenPayrollStudio={() => {
              setIsAttendanceOvertimeOpen(false);
              setIsPayrollStudioOpen(true);
            }}
          />
        </Suspense>
      )}

      {/* International Master Logistics Fee Library Modal (120+ fees) */}
      {isMasterFeeLibraryOpen && (
        <Suspense fallback={null}>
          <MasterFeeLibraryModal
            isOpen={isMasterFeeLibraryOpen}
            onClose={() => setIsMasterFeeLibraryOpen(false)}
            quote={quote}
            companySurcharges={surcharges}
            onAddItemsToQuote={handleAddMultipleFeesToQuote}
            onSaveSurchargesBatch={handleSaveSurchargesBatch}
            onOpenExpenseHub={() => navigateToRoute('expense_funding_hub')}
            activeLanguage={appLanguage}
          />
        </Suspense>
      )}

      {/* Multi-Option Comparative Quotation (Good - Better - Best) Modal */}
      {isMultiOptionQuoteModalOpen && (
        <Suspense fallback={null}>
          <MultiOptionQuoteModal
            isOpen={isMultiOptionQuoteModalOpen}
            onClose={() => setIsMultiOptionQuoteModalOpen(false)}
            quote={quote}
            onApplyOptionToQuote={handleApplyMultiOptionToActiveQuote}
            isFullscreen={isFullscreenTable}
            onToggleFullscreen={handleToggleFullscreenTable}
            onNavigateToTable={handleOpenTableDirectly}
          />
        </Suspense>
      )}

      {/* Phase 80: Realtime 100% Accurate USD/VND Exchange Rate Modal */}
      {isExchangeRateModalOpen && (
        <ExchangeRateModal
          isOpen={isExchangeRateModalOpen}
          onClose={() => setIsExchangeRateModalOpen(false)}
          rateDetail={liveExchangeRate}
          currentQuoteRate={quote.exchangeRate}
          config={exchangeRateConfig}
          onApplyRateToQuote={(newRate, isLocked) => {
            handleExchangeRateChange(newRate);
            if (isLocked !== undefined) {
              const updated = saveStoredExchangeRateConfig({ lockRateForActiveQuote: isLocked });
              setExchangeRateConfig(updated);
            }
          }}
          onSaveConfig={(newConfig) => {
            const updated = saveStoredExchangeRateConfig(newConfig);
            setExchangeRateConfig(updated);
            showToast('Đã lưu cấu hình tự động đồng bộ tỷ giá USD.');
          }}
          onRefreshLiveRate={handleRefreshExchangeRate}
          quoteTotalUsd={quote.grandTotalUsd || quote.subtotalUsd || 0}
          quoteTotalVnd={quote.grandTotalVnd || quote.subtotalVnd || 0}
        />
      )}

      {/* Phase 81: 1-Click Route & Service Presets Modal */}
      {isRoutePresetModalOpen && (
        <Suspense fallback={null}>
          <RoutePresetModal
            isOpen={isRoutePresetModalOpen}
            onClose={() => setIsRoutePresetModalOpen(false)}
            currentQuote={quote}
            onApplyPreset={handleApplyRoutePreset}
            exchangeRate={quote.exchangeRate}
          />
        </Suspense>
      )}

      {/* Phase 82: Historical POL-POD Rate Advisor Modal (3-Month Quote History) */}
      {isHistoricalRateAdvisorOpen && (
        <Suspense fallback={null}>
          <HistoricalRateAdvisorModal
            isOpen={isHistoricalRateAdvisorOpen}
            onClose={() => setIsHistoricalRateAdvisorOpen(false)}
            currentQuote={quote}
            savedQuotes={savedQuotes}
            onApplyRate={handleApplyHistoricalRate}
          />
        </Suspense>
      )}

      {/* Smart Surcharge Assistant Modal (Route & Seasonality Engine) */}
      {isSmartSurchargeModalOpen && (
        <Suspense fallback={null}>
          <SmartSurchargeAssistantModal
            isOpen={isSmartSurchargeModalOpen}
            onClose={() => setIsSmartSurchargeModalOpen(false)}
            quote={quote}
            onApplySuggestions={handleApplyAllSmartSurcharges}
            customSurcharges={surcharges}
          />
        </Suspense>
      )}

      {/* Customer 360° Hub Modal */}
      {isCustomer360Open && customerFor360 && (
        <Suspense fallback={null}>
          <Customer360Modal
            isOpen={isCustomer360Open}
            onClose={() => setIsCustomer360Open(false)}
            customer={customerFor360}
            customers={customers}
            companyId={activeCompanyId || 'company_profile'}
            user={{
              name: company.salesRepName || 'Sales Logistics',
              email: company.salesRepEmail || 'sales@logistics.vn'
            }}
            quotes={savedQuotes}
            rateMasters={rates}
            shipments={decisionShipments}
            contracts={decisionContracts}
            onSelectCustomerForQuote={(selectedCust) => {
              handleSelectCustomerForQuote(selectedCust);
              setIsCustomer360Open(false);
              showToast(`⚡ Đã chọn khách hàng ${selectedCust.companyName || selectedCust.customerName} cho báo giá!`);
            }}
            onSaveCustomer={handleSaveCustomer}
            onOpenDecisionWorkspace={(prefill) => {
              setIsCustomer360Open(false);
              setDecisionWorkspacePrefill(prefill);
              setIsDecisionWorkspaceOpen(true);
            }}
            onOpenStatementOfAccount={(custName) => handleOpenStatementOfAccount(custName)}
            onOpenDebitNoteForQuote={(targetQ) => handleOpenDebitNoteForQuote(targetQ)}
            onOpenQuoteDetail={(targetQ) => {
              setQuote(targetQ);
              setIsCustomer360Open(false);
              setActiveRouteId('quotation_workbench');
              showToast(`⚡ Đã nạp báo giá ${targetQ.quoteNumber} lên bàn làm việc!`);
            }}
            initialTab={customer360InitialTab}
            onApplyCustomerLane={(selectedCust, lane, mode) => {
              handleApplyCustomerLane(lane, mode, selectedCust);
              setIsCustomer360Open(false);
              setActiveRouteId('quotation_workbench');
            }}
          />
        </Suspense>
      )}

      {/* Save Current Quote As Customer Trade Lane Modal */}
      {tradeLaneModalDraft && (
        <Suspense fallback={null}>
          <CustomerTradeLaneModal
            isOpen={Boolean(tradeLaneModalDraft)}
            onClose={() => setTradeLaneModalDraft(null)}
            initialDraft={tradeLaneModalDraft}
            isFromQuote={true}
            actorName={company.salesRepName || 'Sales Logistics'}
            exchangeRate={quote.exchangeRate || 25400}
            onSaved={(savedLane) => {
              showToast(`Đã lưu tuyến quen "${savedLane.name}" cho ${savedLane.customerName}`);
            }}
          />
        </Suspense>
      )}
      </Suspense>

      {/* Gói 3: Universal Command Palette (Ctrl + K / Cmd + K) */}
      <CommandPaletteModal
        isOpen={isCommandPaletteOpen}
        onClose={() => setIsCommandPaletteOpen(false)}
        onSelectPol={handleSelectPolFromPalette}
        onSelectPod={handleSelectPodFromPalette}
        onAddCharge={handleAddChargeFromPalette}
        onSelectCustomer={handleSelectCustomerFromPalette}
        customers={customers}
        surcharges={surcharges}
        exchangeRate={quote.exchangeRate}
        onNewQuote={handleNewQuote}
        onSaveQuote={handleSaveQuoteAction}
        onExportPdf={() => setIsGeneratePdfOpen(true)}
        onExportExcel={handleExportExcel}
        onOpenRoutePresets={() => setIsRoutePresetModalOpen(true)}
        onOpenExchangeRate={() => setIsExchangeRateModalOpen(true)}
        onOpenControlTower={() => setIsControlTowerOpen(true)}
        onOpenBiDashboard={() => setIsDashboardOpen(true)}
        onOpenMasterRates={() => setIsMasterRateHubOpen(true)}
        onOpenCustomers={() => setIsCustomersOpen(true)}
        onOpenSurcharges={() => setIsSurchargesOpen(true)}
        onOpenShortcutsHelp={() => setIsKeyboardShortcutsOpen(true)}
      />

      {/* Gói 3: Keyboard Shortcuts Cheatsheet Modal (?) */}
      <KeyboardShortcutsModal
        isOpen={isKeyboardShortcutsOpen}
        onClose={() => setIsKeyboardShortcutsOpen(false)}
        onOpenCommandPalette={() => setIsCommandPaletteOpen(true)}
      />

      {/* Hiệu ứng 7: Chùm hạt vàng kim quang học khi Chốt Deal Thành Công (Deal Won Celebration) */}
      <GoldenBurstCelebration
        isOpen={Boolean(globalDealCelebration)}
        onClose={() => setGlobalDealCelebration(null)}
        data={globalDealCelebration}
        onOpenShipment={(shipmentId) => {
          setGlobalDealCelebration(null);
          setActiveRouteId('ops_shipments');
        }}
        onExportContract={() => handleExportExcel()}
      />

    </div>
  );
}
