import { AppRouteId, RouteDefinition } from './routeTypes';
import { UserRole, ROLE_PERMISSIONS } from '../types/analytics';

export const APP_ROUTES: Record<AppRouteId, RouteDefinition> = {
  // Main
  main_dashboard: {
    id: 'main_dashboard',
    path: '/dashboard',
    hash: '#dashboard',
    titleVi: 'Dashboard & BI Tổng Quan',
    titleEn: 'Analytics Dashboard & BI',
    group: 'main',
    descriptionVi: 'Chỉ số KPI, doanh thu, lợi nhuận và hiệu suất tổng thể',
    descriptionEn: 'KPI metrics, revenue, profit and overall performance',
  },
  quotation_workbench: {
    id: 'quotation_workbench',
    path: '/',
    hash: '#workbench',
    titleVi: 'Bàn Làm Việc Báo Giá Chính',
    titleEn: 'Quotation Workbench',
    group: 'main',
    descriptionVi: 'Bàn làm việc tính giá và lập báo giá logistics',
    descriptionEn: 'Main quotation calculation and operational workspace',
  },

  // Quotation
  smart_quotation_workspace: {
    id: 'smart_quotation_workspace',
    path: '/smart-workspace',
    hash: '#smart-workspace',
    titleVi: 'Workspace Báo Giá Thông Minh',
    titleEn: 'Smart Quotation Workspace',
    group: 'quotation',
    descriptionVi: 'Môi trường làm việc báo giá tối ưu hóa UX/UI',
    descriptionEn: 'Enhanced quotation workspace',
  },
  quotation_new: {
    id: 'quotation_new',
    path: '/quotations/new',
    hash: '#quotations/new',
    titleVi: 'Tạo Báo Giá Mới',
    titleEn: 'Create Quotation',
    group: 'quotation',
    descriptionVi: 'Khởi tạo báo giá mới với số báo giá tự động',
    descriptionEn: 'Initialize new quotation with auto-increment number',
  },
  quotations_all: {
    id: 'quotations_all',
    path: '/quotations',
    hash: '#quotations',
    titleVi: 'Tất Cả Báo Giá',
    titleEn: 'All Quotations',
    group: 'quotation',
    descriptionVi: 'Quản lý toàn bộ danh sách báo giá trên hệ thống',
    descriptionEn: 'Manage all quotations in the system',
  },
  quotations_draft: {
    id: 'quotations_draft',
    path: '/quotations/draft',
    hash: '#quotations/draft',
    titleVi: 'Báo Giá Bản Nháp',
    titleEn: 'Draft Quotations',
    group: 'quotation',
    descriptionVi: 'Các báo giá đang trong quá trình soạn thảo',
    descriptionEn: 'Quotations currently in draft mode',
  },
  quotations_pending: {
    id: 'quotations_pending',
    path: '/quotations/pending',
    hash: '#quotations/pending',
    titleVi: 'Báo Giá Chờ Duyệt',
    titleEn: 'Pending Approval',
    group: 'quotation',
    descriptionVi: 'Các báo giá cần cấp quản lý phê duyệt điều khoản',
    descriptionEn: 'Quotations waiting for manager approval',
  },
  quotations_sent: {
    id: 'quotations_sent',
    path: '/quotations/sent',
    hash: '#quotations/sent',
    titleVi: 'Báo Giá Đã Gửi',
    titleEn: 'Sent Quotations',
    group: 'quotation',
    descriptionVi: 'Báo giá đã phát hành và gửi tới khách hàng',
    descriptionEn: 'Quotations issued and dispatched to clients',
  },
  quotation_preview: {
    id: 'quotation_preview',
    path: '/quotations/preview',
    hash: '#quotations/preview',
    titleVi: 'Xem Trước Bản In (A4)',
    titleEn: 'Print Preview (A4)',
    group: 'quotation',
    descriptionVi: 'Xem trước bố cục chuẩn A4 trước khi in hoặc xuất',
    descriptionEn: 'Preview standard A4 layout before printing or exporting',
  },
  quotation_snapshots: {
    id: 'quotation_snapshots',
    path: '/quotations/snapshots',
    hash: '#quotations/snapshots',
    titleVi: 'Lịch Sử & Bản Ghi Snapshot',
    titleEn: 'Quote Snapshots & Versions',
    group: 'quotation',
    descriptionVi: 'Xem lại các phiên bản snapshot và PDF đã phát hành',
    descriptionEn: 'Review immutable snapshots and published PDFs',
  },
  quotation_templates: {
    id: 'quotation_templates',
    path: '/quotations/templates',
    hash: '#quotations/templates',
    titleVi: 'Mẫu Báo Giá Tùy Chỉnh',
    titleEn: 'Quotation Templates',
    group: 'quotation',
    descriptionVi: 'Thiết kế và cấu hình các mẫu in báo giá',
    descriptionEn: 'Design and configure print templates',
  },
  quotation_send: {
    id: 'quotation_send',
    path: '/quotations/send',
    hash: '#quotations/send',
    titleVi: 'Gửi Email Báo Giá',
    titleEn: 'Send Quotation Email',
    group: 'quotation',
    descriptionVi: 'Gửi báo giá qua email kèm link tra cứu bảo mật',
    descriptionEn: 'Send quote via email with secure tracking link',
  },
  quotation_communication: {
    id: 'quotation_communication',
    path: '/quotations/communication',
    hash: '#quotations/communication',
    titleVi: 'Trung Tâm Giao Tiếp & Phản Hồi',
    titleEn: 'Communication & Response Center',
    group: 'quotation',
    descriptionVi: 'Lịch sử tương tác, email và phản hồi trực tiếp từ khách hàng',
    descriptionEn: 'Interaction timeline, email logs and customer responses',
  },
  quotation_document_center: {
    id: 'quotation_document_center',
    path: '/quotations/document-center',
    hash: '#quotations/document-center',
    titleVi: 'Trung Tâm Tài Liệu & Giao Tiếp',
    titleEn: 'Document & Communication Control Center',
    group: 'quotation',
    descriptionVi: 'Quản lý tập trung tài liệu, PDF, phụ lục, email và lịch sử tương tác khách hàng (Phase 40)',
    descriptionEn: 'Unified management for quotations, PDFs, attachments, emails, and customer delivery',
  },
  quotation_email_templates: {
    id: 'quotation_email_templates',
    path: '/quotations/email-templates',
    hash: '#quotations/email-templates',
    titleVi: 'Mẫu Email Gửi Khách',
    titleEn: 'Email Templates',
    group: 'quotation',
    descriptionVi: 'Quản lý các mẫu thư chào giá chuyên nghiệp',
    descriptionEn: 'Manage standardized quotation email templates',
  },
  quotation_followup: {
    id: 'quotation_followup',
    path: '/quotations/follow-up',
    hash: '#quotations/follow-up',
    titleVi: 'Lịch Nhắc Chăm Sóc Khách',
    titleEn: 'Follow-Up Schedule',
    group: 'quotation',
    descriptionVi: 'Quản lý lịch hẹn và tác vụ theo dõi báo giá',
    descriptionEn: 'Schedule and manage customer follow-up actions',
  },
  ai_document_parser: {
    id: 'ai_document_parser',
    path: '/documents/ocr-parser',
    hash: '#documents/ocr-parser',
    titleVi: 'Trích Xuất Chứng Từ AI (OCR)',
    titleEn: 'AI Logistics Document OCR Parser',
    group: 'quotation',
    descriptionVi: 'Trích xuất tự động dữ liệu B/L, Booking, Invoice & Tờ khai hải quan bằng AI (Phase 67)',
    descriptionEn: 'Automated multimodal OCR extraction for Bills of Lading, Bookings, Invoices & Customs declarations',
  },
  customs_tariff_ai: {
    id: 'customs_tariff_ai',
    path: '/customs/tariff-ai',
    hash: '#customs/tariff-ai',
    titleVi: 'Tra Cứu Mã HS & Tính Thuế XNK AI',
    titleEn: 'AI Customs Tariff & HS Code Intelligence',
    group: 'quotation',
    descriptionVi: 'Phân loại mã HS 8 số, tra cứu thuế ưu đãi FTA và tự động tính thuế hải quan DDP/DAP bằng AI (Phase 68)',
    descriptionEn: '8-digit HS Code classification, FTA preferential tariff comparison and automated customs duty calculator',
  },
  freight_rate_benchmarking: {
    id: 'freight_rate_benchmarking',
    path: '/pricing/freight-rate-benchmark',
    hash: '#pricing/freight-rate-benchmark',
    titleVi: 'Đối Soát Giá Thị Trường & Tối Ưu Biên Lợi Nhuận AI',
    titleEn: 'Freight Rate Benchmarking & Profit Margin Optimizer',
    group: 'pricing',
    descriptionVi: 'Đối soát dải cước thị trường (SCFI/Drewry/Xeneta), mô phỏng tỷ lệ chốt thầu (Win Rate) & 3 chiến lược định giá tối ưu (Phase 72)',
    descriptionEn: 'Freight spot rate benchmarking (SCFI/Drewry/Xeneta), win probability simulation curve and AI profit margin optimizer',
  },
  rfq_inbox: {
    id: 'rfq_inbox',
    path: '/quotations/rfq-inbox',
    hash: '#quotations/rfq-inbox',
    titleVi: 'Hộp Thư RFQ & Tạo Giá 5s (AI)',
    titleEn: 'Smart RFQ Inbox & 5-Second Quote',
    group: 'quotation',
    descriptionVi: 'Bóc tách tự động yêu cầu hỏi cước từ Zalo, Email, Excel & sinh báo giá trong 5 giây (Ý Tưởng 1 - Phase 56)',
    descriptionEn: 'AI RFQ parsing from Zalo/Email chats and instant 5-second quotation generator',
  },
  engagement_radar: {
    id: 'engagement_radar',
    path: '/radar/engagement',
    hash: '#radar/engagement',
    titleVi: 'Radar Tương Tác Khách Hàng (Live)',
    titleEn: 'Live Customer Engagement Radar',
    group: 'quotation',
    descriptionVi: 'Radar phát hiện khách hàng đang xem báo giá theo thời gian thực (Phase 54)',
    descriptionEn: 'Real-time telemetry tracking when customers view quotations',
  },
  deal_closing_accelerator: {
    id: 'deal_closing_accelerator',
    path: '/quotations/deal-closer',
    hash: '#quotations/deal-closer',
    titleVi: 'Trợ Lý Đàm Phán & Chốt Đơn (Deal Closer)',
    titleEn: 'Deal-Closing Accelerator & Negotiation Suite',
    group: 'quotation',
    descriptionVi: 'Bộ công cụ đàm phán tức thì, bảo vệ biên lợi nhuận, vũ khí giá trị gia tăng & kịch bản chốt sale (Gói B - Phase 55)',
    descriptionEn: 'Instant negotiation simulator, margin safeguard, value-add concessions & objection battlecards',
  },
  competitor_radar: {
    id: 'competitor_radar',
    path: '/radar/competitors',
    hash: '#radar/competitors',
    titleVi: 'Radar Đối Thủ & Dự Báo Win-Rate (AI)',
    titleEn: 'Competitor Intel & Win-Rate Benchmark',
    group: 'quotation',
    descriptionVi: 'Radar giá cước thị trường, điểm ngọt Sweet-Spot và vũ khí khắc chế đối thủ cạnh tranh (Lựa Chọn 1 - Phase 57)',
    descriptionEn: 'Market price benchmark spectrum, sweet-spot price recommendation, and competitor battlecards',
  },
  customer_reengagement: {
    id: 'customer_reengagement',
    path: '/radar/re-engagement',
    hash: '#radar/re-engagement',
    titleVi: 'Đánh Thức Khách Hàng Cũ & Đơn Lặp Lại',
    titleEn: 'Customer Re-engagement & Replenishment',
    group: 'quotation',
    descriptionVi: 'Nhận diện khách trễ chu kỳ xuất khẩu, đón đầu trước đối thủ và tái chào giá 1-chạm (Lựa Chọn 2 - Phase 58)',
    descriptionEn: 'Shipper cadence detection, churn risk warning, and 1-click re-quote pitch engine',
  },
  validity_surcharge_radar: {
    id: 'validity_surcharge_radar',
    path: '/quotations/validity-surcharge',
    hash: '#quotations/validity-surcharge',
    titleVi: 'Hiệu Lực Báo Giá & Phụ Phí GRI',
    titleEn: 'Validity & Surcharge Radar',
    group: 'quotation',
    descriptionVi: 'Radar giám sát đếm ngược hiệu lực cước, biến động phụ phí hãng tàu (GRI/PSS/ETS) & cập nhật giá 1-click (Phase 59)',
    descriptionEn: 'Rate validity countdown monitor, carrier surcharge volatility radar, and 1-click bulk re-pricing engine',
  },
  dem_det_port_radar: {
    id: 'dem_det_port_radar',
    path: '/quotations/dem-det-port',
    hash: '#quotations/dem-det-port',
    titleVi: 'Bộ Tính DEM/DET & Kẹt Cảng',
    titleEn: 'DEM/DET & Port Risk Radar',
    group: 'quotation',
    descriptionVi: 'Mô phỏng phí lưu bãi container lũy tiến, ma trận Free-Time hãng tàu & radar tắc nghẽn cảng biển toàn cầu (Phase 60)',
    descriptionEn: 'AI Demurrage & Detention progressive cost calculator, carrier free-time matrix, and port congestion risk radar',
  },
  golden_hour_radar: {
    id: 'golden_hour_radar',
    path: '/quotations/golden-hour',
    hash: '#quotations/golden-hour',
    titleVi: 'Giờ Vàng Chốt Đơn & Ý Định Mua',
    titleEn: 'Golden Hour Follow-Up Radar',
    group: 'quotation',
    descriptionVi: 'Bắt nhịp khung giờ vàng chốt đơn, đọc vị ý định mua hàng & kịch bản cuộc gọi thần tốc (Phase 61 - Gợi Ý 4)',
    descriptionEn: 'Golden hour closing radar, buyer intent detection, and instant ice-breaker call script engine',
  },
  concession_guard: {
    id: 'concession_guard',
    path: '/quotations/concession-guard',
    hash: '#quotations/concession-guard',
    titleVi: 'Trợ Lý Đổi Trác & Sàn Lợi Nhuận',
    titleEn: 'Smart Concession & Margin Guard',
    group: 'quotation',
    descriptionVi: 'Trợ lý đổi trác điều khoản win-win và phòng thủ sàn biên lợi nhuận khi khách hàng ép giảm giá (Phase 62 - Gợi Ý 5)',
    descriptionEn: 'Smart concession tradeoff assistant and margin floor guard for win-win discount negotiations',
  },
  enterprise_tender_engine: {
    id: 'enterprise_tender_engine',
    path: '/quotations/enterprise-tender',
    hash: '#quotations/enterprise-tender',
    titleVi: 'Đấu Thầu Nhà Máy (Tender)',
    titleEn: 'Enterprise Tender Engine',
    group: 'quotation',
    descriptionVi: 'Cỗ máy đấu thầu ma trận tuyến nhà máy quy mô lớn & tối ưu hóa biên lợi nhuận danh mục (Phase 63 - Chức Năng 1)',
    descriptionEn: 'Enterprise multi-lane tender matrix engine, portfolio margin optimization, and executive tender deck',
  },
  customer_dna_power_map: {
    id: 'customer_dna_power_map',
    path: '/quotations/customer-dna',
    hash: '#quotations/customer-dna',
    titleVi: 'Giải Mã Khách Hàng (DNA & Power Map)',
    titleEn: 'Customer DNA & Org Power Map',
    group: 'quotation',
    descriptionVi: 'Trung tâm giải mã khách hàng 360°, bóc tách hồ sơ gen logistics, khẩu vị mua hàng, vết sẹo tâm lý & sơ đồ quyền lực bộ sậu nhà máy (Phase 64 - KYS 360°)',
    descriptionEn: 'Customer Logistics DNA, buying persona, past scars, and factory buying center org power map for thorough shipper understanding',
  },
  quotation_payments: {
    id: 'quotation_payments',
    path: '/quotations/payments',
    hash: '#quotations/payments',
    titleVi: 'Kiểm Soát Thanh Toán & Thu Nợ',
    titleEn: 'Payment & Receivable Hub',
    group: 'quotation',
    descriptionVi: 'Trung tâm kiểm soát thanh toán, theo dõi công nợ từng đợt, tự động phát hiện trễ hạn và xuất thư nhắc nợ 1-click (Phase 66)',
    descriptionEn: 'Quotation payment tracking, multi-tranche receipts, automated overdue detection, and 1-click dunning reminder letters',
  },
  debit_note_management: {
    id: 'debit_note_management',
    path: '/quotations/debit-notes',
    hash: '#quotations/debit-notes',
    titleVi: 'Quản Lý Debit Note (Giấy Báo Nợ)',
    titleEn: 'Debit Note Demand Generator',
    group: 'quotation',
    descriptionVi: 'Lập và quản lý Debit Note theo từng báo giá, tự động tính cước, phí phát sinh, xuất PDF A4 song ngữ và tích hợp mã thanh toán VietQR 24/7',
    descriptionEn: 'Generate and manage customer debit notes for quotations with multi-currency VAT calculation, Unicode A4 PDF export, and dynamic VietQR banking integration',
  },
  multi_option_quotation: {
    id: 'multi_option_quotation',
    path: '/quotations/multi-option',
    hash: '#quotations/multi-option',
    titleVi: 'Báo Giá Đa Phương Án So Sánh (Good - Better - Best)',
    titleEn: 'Multi-Option Comparative Quotation',
    group: 'quotation',
    descriptionVi: 'Ma trận so sánh 3 phương án cước Tiết kiệm - Khuyên dùng - Hỏa tốc giúp tăng tỷ lệ chốt đơn và bảo vệ lợi nhuận biên',
    descriptionEn: 'Multi-tier Good-Better-Best quotation comparison engine to increase win-rate and upsell premium logistics services',
  },
  route_presets_hub: {
    id: 'route_presets_hub',
    path: '/quotations/route-presets',
    hash: '#quotations/route-presets',
    titleVi: 'Bộ Mẫu Báo Giá Trọn Gói Theo Tuyến',
    titleEn: 'Route & Service Presets Library',
    group: 'quotation',
    descriptionVi: 'Khởi tạo nhanh báo giá hoàn chỉnh chỉ với 1 chạm: Tự động điền cước chính, trọn bộ Local charges cảng đi (POL), cảng đến (POD), phụ phí an ninh và điều khoản chuẩn quốc tế',
    descriptionEn: 'Instant 1-click comprehensive quotation builder with preconfigured freight, POL/POD local charges, security surcharges, and international terms',
  },
  historical_rate_advisor: {
    id: 'historical_rate_advisor',
    path: '/quotations/historical-rates',
    hash: '#quotations/historical-rates',
    titleVi: 'Gợi Ý Giá Cước Lịch Sử Tuyến (3 Tháng)',
    titleEn: 'Historical POL-POD Rate Advisor',
    group: 'quotation',
    descriptionVi: 'Gợi ý giá cước vận tải dựa trên dữ liệu lịch sử các báo giá đã thực hiện cho cùng cặp cảng (POL-POD) trong 3 tháng gần nhất để hỗ trợ người dùng đưa ra con số báo giá cạnh tranh hơn',
    descriptionEn: 'Freight rate recommendation engine based on 90-day historical quotations for the same POL-POD pair with win-rate boosting tiers',
  },
  opportunity_radar: {
    id: 'opportunity_radar',
    path: '/radar/opportunities',
    hash: '#radar/opportunities',
    titleVi: 'Radar Cơ Hội Kinh Doanh',
    titleEn: 'Business Opportunity Radar',
    group: 'quotation',
    descriptionVi: 'Hệ thống radar nhận diện và khai phóng cơ hội tăng trưởng, bán chéo, tái chào giá và giữ chân khách hàng (Phase 46)',
    descriptionEn: 'Intelligence engine for detecting customer growth, cross-service, re-quotation and retention opportunities',
  },
  decision_workspace: {
    id: 'decision_workspace',
    path: '/decision/workspace',
    hash: '#decision/workspace',
    titleVi: 'Phòng Quyết Định & Kịch Bản Cước',
    titleEn: 'Decision & Scenario Workspace',
    group: 'quotation',
    descriptionVi: 'Không gian ra quyết định thương mại, mô phỏng kịch bản what-if, kiểm soát rủi ro và đánh giá biên lãi trước khi báo giá (Phase 47)',
    descriptionEn: 'Logistics commercial decision orchestration, what-if scenario simulator, risk detection, and readiness checklist',
  },

  // Pricing
  pricing_rates: {
    id: 'pricing_rates',
    path: '/rates',
    hash: '#rates',
    titleVi: 'Bảng Giá & Quản Lý Cước',
    titleEn: 'Rate Master Hub',
    group: 'pricing',
    descriptionVi: 'Quản lý biểu cước chuẩn, cước mua, cước bán',
    descriptionEn: 'Manage buy and sell master freight rates',
  },
  pricing_contracts: {
    id: 'pricing_contracts',
    path: '/contracts',
    hash: '#contracts',
    titleVi: 'Quản Lý Hợp Đồng Giá',
    titleEn: 'Contracts Hub',
    group: 'pricing',
    descriptionVi: 'Theo dõi hợp đồng khách hàng, cam kết sản lượng và hạn mức',
    descriptionEn: 'Track customer contracts, volume commitments and credit limits',
  },
  pricing_policies: {
    id: 'pricing_policies',
    path: '/pricing/policies',
    hash: '#pricing/policies',
    titleVi: 'Chính Sách Giá & Margin',
    titleEn: 'Pricing Policies & Margins',
    group: 'pricing',
    requiredPermission: 'admin_manager',
    allowedRoles: ['ADMIN', 'SALES_MANAGER'],
    descriptionVi: 'Cấu hình biên lợi nhuận tối thiểu và chính sách chiết khấu',
    descriptionEn: 'Configure minimum margins and discount policies',
  },
  pricing_profit: {
    id: 'pricing_profit',
    path: '/pricing/profit',
    hash: '#pricing/profit',
    titleVi: 'Phân Tích Lợi Nhuận & What-If',
    titleEn: 'Profit Intelligence & Simulation',
    group: 'pricing',
    requiredPermission: 'profitability.view',
    descriptionVi: 'Mô phỏng doanh thu, chi phí và biên lợi nhuận chi tiết',
    descriptionEn: 'Simulate revenue, cost and profit margin scenarios',
  },
  pricing_smart: {
    id: 'pricing_smart',
    path: '/pricing/assistant',
    hash: '#pricing/assistant',
    titleVi: 'Trợ Lý Tìm Cước Thông Minh',
    titleEn: 'Smart Rate Assistant',
    group: 'pricing',
    descriptionVi: 'Tự động gợi ý cước tối ưu theo tuyến đường và loại hàng',
    descriptionEn: 'Auto-suggest optimal rates by route and commodity',
  },
  pricing_search: {
    id: 'pricing_search',
    path: '/pricing/search',
    hash: '#pricing/search',
    titleVi: 'Tra Cứu Nhanh Bảng Giá',
    titleEn: 'Quick Rate Search',
    group: 'pricing',
    descriptionVi: 'Tìm kiếm nhanh cước theo POL, POD và Carrier',
    descriptionEn: 'Fast search rates by POL, POD and Carrier',
  },
  exchange_rate_hub: {
    id: 'exchange_rate_hub',
    path: '/pricing/exchange-rate',
    hash: '#pricing/exchange-rate',
    titleVi: 'Tỷ Giá USD Realtime (Vietcombank)',
    titleEn: 'Realtime USD Exchange Rate Hub',
    group: 'pricing',
    descriptionVi: 'Hệ thống tự động cập nhật tỷ giá USD/VND thời gian thực chính xác 100% từ Vietcombank & Liên ngân hàng',
    descriptionEn: 'Automated 100% accurate realtime USD/VND banking exchange rate engine with auto-sync',
  },

  // Master Data
  master_customers: {
    id: 'master_customers',
    path: '/customers',
    hash: '#customers',
    titleVi: 'Danh Sách Khách Hàng (CRM)',
    titleEn: 'Customer Management (CRM)',
    group: 'masterData',
    descriptionVi: 'Quản lý thông tin doanh nghiệp, mã số thuế và người liên hệ',
    descriptionEn: 'Manage customer companies, tax IDs and contact persons',
  },
  customer_360_hub: {
    id: 'customer_360_hub',
    path: '/customers/360-hub',
    hash: '#customers/360-hub',
    titleVi: 'Trung Tâm Khách Hàng 360° (Customer 360° Hub)',
    titleEn: 'Customer 360° Intelligence Hub',
    group: 'masterData',
    descriptionVi: 'Kiểm soát khách hàng toàn diện: Hạn mức công nợ & rủi ro tín dụng, tỷ lệ chốt Win-rate, tuyến hàng chủ lực, sức khỏe quan hệ và nhật ký tương tác đa kênh',
    descriptionEn: 'Comprehensive 360-degree customer control center: Credit limits, debt risks, quote win-rates, preferred lanes, health scores, and multi-channel engagement timeline',
  },
  master_suppliers: {
    id: 'master_suppliers',
    path: '/master/suppliers',
    hash: '#master/suppliers',
    titleVi: 'Nhà Cung Cấp & Hãng Tàu',
    titleEn: 'Suppliers & Carriers',
    group: 'masterData',
    descriptionVi: 'Danh bạ hãng tàu, hãng hàng không, nhà xe vận tải',
    descriptionEn: 'Directory of shipping lines, airlines and trucking vendors',
  },
  master_charges: {
    id: 'master_charges',
    path: '/master/charges',
    hash: '#master/charges',
    titleVi: 'Danh Mục Mã Phí Chuẩn',
    titleEn: 'Charge Master Codes',
    group: 'masterData',
    descriptionVi: 'Quản lý mã phí chuẩn hóa cho báo giá Logistics',
    descriptionEn: 'Standard charge code catalog for logistics billing',
  },
  master_surcharges: {
    id: 'master_surcharges',
    path: '/master/surcharges',
    hash: '#master/surcharges',
    titleVi: 'Danh Mục Phụ Phí Local Charge',
    titleEn: 'Local Charges Catalog',
    group: 'masterData',
    descriptionVi: 'Biểu phí Local Charges, THC, D/O, Seal, B/L',
    descriptionEn: 'Local charges catalog, THC, D/O, Seal, B/L fees',
  },
  master_fee_library: {
    id: 'master_fee_library',
    path: '/pricing/fee-library',
    hash: '#fee-library',
    titleVi: 'Thư Viện Phí Logistics Chuẩn (215)',
    titleEn: 'Master Logistics Fee Library (215)',
    group: 'pricing',
    descriptionVi: 'Từ điển 215 phí logistics chuẩn quốc tế cho 10 phương thức vận tải, gói chuẩn 1-chạm, kiểm tra đủ phí & ma trận Incoterms 2020',
    descriptionEn: 'Bilingual 215-fee international logistics library across 10 transport modes with 1-click packs and Incoterms 2020 matrix',
  },
  master_ports: {
    id: 'master_ports',
    path: '/master/ports',
    hash: '#master/ports',
    titleVi: 'Cảng Biển & Sân Bay',
    titleEn: 'Ports & Airports Directory',
    group: 'masterData',
    descriptionVi: 'Hệ thống cảng biển, sân bay và mã UN/LOCODE',
    descriptionEn: 'Sea ports, airports and UN/LOCODE dictionary',
  },
  master_containers: {
    id: 'master_containers',
    path: '/master/containers',
    hash: '#master/containers',
    titleVi: 'Quy Cách & Loại Container',
    titleEn: 'Container & Equipment Types',
    group: 'masterData',
    descriptionVi: 'Danh mục 20GP, 40GP, 40HC, Reefer, Flat Rack...',
    descriptionEn: 'Container types specifications 20GP, 40GP, 40HC, Reefer...',
  },
  master_incoterms: {
    id: 'master_incoterms',
    path: '/master/incoterms',
    hash: '#master/incoterms',
    titleVi: 'Điều Kiện Incoterms 2020',
    titleEn: 'Incoterms 2020 Rules',
    group: 'masterData',
    descriptionVi: 'Quy định trách nhiệm phân bổ chi phí FOB, CIF, EXW, DDP...',
    descriptionEn: 'Cost and risk allocation rules FOB, CIF, EXW, DDP...',
  },
  master_payment_terms: {
    id: 'master_payment_terms',
    path: '/master/payment-terms',
    hash: '#master/payment-terms',
    titleVi: 'Điều Khoản Thanh Toán',
    titleEn: 'Payment Terms Catalog',
    group: 'masterData',
    descriptionVi: 'Các phương thức và kỳ hạn thanh toán chuẩn',
    descriptionEn: 'Standard payment methods and credit periods',
  },

  // Operations
  ops_control_tower: {
    id: 'ops_control_tower',
    path: '/operations/control-tower',
    hash: '#operations/control-tower',
    titleVi: 'Tháp Điều Hành Logistics (Control Tower)',
    titleEn: 'Logistics Control Tower & Exceptions',
    group: 'operations',
    descriptionVi: 'Trung tâm giám sát toàn diện vận hành, cảnh báo tiến độ, hạn chót và xử lý sự cố thời gian thực',
    descriptionEn: 'Centralized operational visibility, deadline surveillance, and incident resolution',
  },
  ops_action_center: {
    id: 'ops_action_center',
    path: '/operations/action-center',
    hash: '#operations/action-center',
    titleVi: 'Trung Tâm Hạn Chót & Hành Động (Action Center)',
    titleEn: 'Smart Deadline & Action Center',
    group: 'operations',
    descriptionVi: 'Theo dõi SI/CY/VGM cut-off, Cargo ready, hiệu lực báo giá và điều phối hành động vận hành khẩn',
    descriptionEn: 'Surveillance of operational cutoffs, cargo readiness, quote validity, and critical actions',
  },
  ops_shipments: {
    id: 'ops_shipments',
    path: '/operations/shipments',
    hash: '#operations/shipments',
    titleVi: 'Quản Lý Lô Hàng (Shipments & Jobs)',
    titleEn: 'Shipment Operations Workspace',
    group: 'operations',
    descriptionVi: 'Không gian điều hành lô hàng, theo dõi tiến độ container, mốc vận hành và chứng từ',
    descriptionEn: 'Operational shipment workspace, container tracking, milestones and document flows',
  },
  expense_funding_hub: {
    id: 'expense_funding_hub',
    path: '/operations/expense-funding',
    hash: '#expense-funding',
    titleVi: 'Quỹ Chi: Tài Khoản Công Ty & Cá Nhân',
    titleEn: 'Company & Personal Account Expense Hub',
    group: 'operations',
    descriptionVi: 'Quản lý tập trung chi phí từ Tài khoản Công ty vs Tài khoản Cá nhân, hóa đơn VAT đầu vào và duyệt hoàn ứng hàng loạt',
    descriptionEn: 'Centralized ledger for Company vs Personal account expenses, VAT receipts, and batch reimbursement',
  },
  payroll_studio: {
    id: 'payroll_studio',
    path: '/operations/payroll',
    hash: '#payroll',
    titleVi: 'Bảng Lương Đa Kỳ & E-Payslip',
    titleEn: 'Multi-Period Payroll & E-Payslip Studio',
    group: 'operations',
    requiredPermission: 'profitability.view',
    descriptionVi: 'Tính lương theo Ngày / Tuần / Tháng / Quý, tự động kéo Hoa hồng Sales, Thưởng lô OPS, Hoàn ứng TK Cá nhân & xuất Phiếu lương VietQR',
    descriptionEn: 'Daily/Weekly/Monthly/Quarterly payroll engine with auto-pulled Sales commissions, OPS shipment bonuses, personal reimbursement settlement & VietQR E-Payslips',
  },
  attendance_overtime: {
    id: 'attendance_overtime',
    path: '/operations/attendance',
    hash: '#attendance',
    titleVi: 'Chấm Công & Tăng Ca (OT)',
    titleEn: 'Attendance & Overtime Timesheet',
    group: 'operations',
    requiredPermission: 'profitability.view',
    descriptionVi: 'Bảng chấm công ngày & tăng ca chuẩn Điều 98 BLLĐ (150% ngày thường, 200% cuối tuần, 300% lễ/Tết, +30% ca đêm) đồng bộ trực tiếp Bảng Lương',
    descriptionEn: 'Daily attendance matrix and tiered OT tracker (150%/200%/300% +30% night shift) synced directly to Payroll',
  },
  carrier_invoice_audit: {
    id: 'carrier_invoice_audit',
    path: '/operations/carrier-invoice-audit',
    hash: '#operations/carrier-invoice-audit',
    titleVi: 'Đối Soát Cước Hãng Tàu & Chặn Rò Rỉ',
    titleEn: 'Carrier Invoice Audit & Leakage Guard',
    group: 'operations',
    descriptionVi: 'Cỗ máy đối soát hóa đơn hãng tàu 3 chiều (Booking - Hóa Đơn - Giá Bán), tự động phát hiện bẫy phụ phí lạ, cước lố và phát hành công văn đòi tiền bảo vệ lợi nhuận (Phase 65)',
    descriptionEn: 'Automated 3-way carrier invoice audit (Agreed vs Invoiced vs Sell), unauthorized surcharge detector, and dispute claim letter generator',
  },
  ops_shipment_detail: {
    id: 'ops_shipment_detail',
    path: '/operations/shipments/:id',
    hash: '#operations/shipments/:id',
    titleVi: 'Chi Tiết Lô Hàng',
    titleEn: 'Shipment Details',
    group: 'operations',
    descriptionVi: 'Hồ sơ chi tiết lô hàng, container, mốc dịch vụ và chứng từ thực thi',
    descriptionEn: 'Detailed shipment record, containers, milestones and execution documents',
  },
  ops_ocean: {
    id: 'ops_ocean',
    path: '/operations/ocean',
    hash: '#operations/ocean',
    titleVi: 'Vận Tải Đường Biển (FCL/LCL)',
    titleEn: 'Ocean Freight (FCL/LCL)',
    group: 'operations',
    descriptionVi: 'Tập trung tính cước và nghiệp vụ hàng nguyên và lẻ đường biển',
    descriptionEn: 'Focus on sea freight full container and consolidation',
  },
  ops_air: {
    id: 'ops_air',
    path: '/operations/air',
    hash: '#operations/air',
    titleVi: 'Vận Tải Hàng Không (Air Freight)',
    titleEn: 'Air Cargo Operations',
    group: 'operations',
    descriptionVi: 'Tập trung cước hàng không theo thể tích và trọng lượng Chargeable Weight',
    descriptionEn: 'Air freight operations with chargeable weight calculation',
  },
  ops_trucking: {
    id: 'ops_trucking',
    path: '/operations/trucking',
    hash: '#operations/trucking',
    titleVi: 'Vận Tải Đường Bộ & Kéo Cont',
    titleEn: 'Inland Trucking & Drayage',
    group: 'operations',
    descriptionVi: 'Vận chuyển nội địa, xe tải, rơ-moóc kéo container cảng - kho',
    descriptionEn: 'Domestic trucking, inland container drayage',
  },
  ops_customs: {
    id: 'ops_customs',
    path: '/operations/customs',
    hash: '#operations/customs',
    titleVi: 'Thủ Tục Hải Quan & Kiểm Tra',
    titleEn: 'Customs Clearance & Inspection',
    group: 'operations',
    descriptionVi: 'Khai báo hải quan điện tử, kiểm hóa, cấp phép chuyên ngành',
    descriptionEn: 'Customs declaration, cargo physical inspection and licensing',
  },

  // Analytics
  executive_cockpit: {
    id: 'executive_cockpit',
    path: '/analytics/cockpit',
    hash: '#analytics/cockpit',
    titleVi: 'Cockpit Ban Lãnh Đạo & Sales (Executive BI)',
    titleEn: 'Executive Cockpit Dashboard',
    group: 'analytics',
    descriptionVi: 'Bảng điều hành cockpit tối cao: Dự báo quota, ma trận BCG tuyến hàng, radar khách hàng VIP và bộ giả lập What-If',
    descriptionEn: 'C-Level & Sales Director cockpit with pipeline forecast, lane matrix, VIP radar and what-if simulator',
  },
  analytics_overview: {
    id: 'analytics_overview',
    path: '/analytics/overview',
    hash: '#analytics/overview',
    titleVi: 'Tổng Quan Hiệu Suất (KPIs)',
    titleEn: 'Executive Performance KPIs',
    group: 'analytics',
    descriptionVi: 'Biểu đồ doanh thu, số lượng báo giá chốt và tỷ lệ thành công',
    descriptionEn: 'Executive dashboard for quotation win-rate and volume',
  },
  analytics_funnel: {
    id: 'analytics_funnel',
    path: '/analytics/funnel',
    hash: '#analytics/funnel',
    titleVi: 'Phễu Chuyển Đổi Báo Giá',
    titleEn: 'Quotation Conversion Funnel',
    group: 'analytics',
    descriptionVi: 'Tỷ lệ rơi rụng qua từng giai đoạn từ Nháp đến Đã Chốt',
    descriptionEn: 'Stage-by-stage dropoff analysis from Draft to Won',
  },
  analytics_sales: {
    id: 'analytics_sales',
    path: '/analytics/sales',
    hash: '#analytics/sales',
    titleVi: 'Hiệu Suất Nhân Viên Sales',
    titleEn: 'Sales Rep Performance Leaderboard',
    group: 'analytics',
    descriptionVi: 'Thống kê doanh số, số lượng báo giá theo từng nhân viên',
    descriptionEn: 'Revenue and win-rate breakdown by sales representative',
  },
  analytics_profit: {
    id: 'analytics_profit',
    path: '/analytics/profit',
    hash: '#analytics/profit',
    titleVi: 'Phân Tích Lợi Nhuận Thực Tế',
    titleEn: 'Profitability Analysis (RBAC)',
    group: 'analytics',
    requiredPermission: 'profitability.view',
    descriptionVi: 'Phân tích chênh lệch cước mua - cước bán và tỷ suất lợi nhuận',
    descriptionEn: 'Analyze buy/sell margin spread and gross profit ratio',
  },
  analytics_lanes: {
    id: 'analytics_lanes',
    path: '/analytics/lanes',
    hash: '#analytics/lanes',
    titleVi: 'Phân Tích Tuyến Đường & Dịch Vụ',
    titleEn: 'Lanes & Services Analytics',
    group: 'analytics',
    descriptionVi: 'Top các tuyến đường biển/hàng không có doanh số cao nhất',
    descriptionEn: 'Top revenue-generating shipping corridors and services',
  },

  // System
  sys_profile: {
    id: 'sys_profile',
    path: '/settings/profile',
    hash: '#settings/profile',
    titleVi: 'Hồ Sơ Doanh Nghiệp & Logo',
    titleEn: 'Company Profile & Branding',
    group: 'system',
    descriptionVi: 'Thông tin công ty, logo, địa chỉ và tài khoản ngân hàng',
    descriptionEn: 'Company credentials, logo, office address and bank accounts',
  },
  sys_financial: {
    id: 'sys_financial',
    path: '/settings/financial',
    hash: '#settings/financial',
    titleVi: 'Cấu Hình Tài Chính & Thuế (P38)',
    titleEn: 'Financial & Tax Engine (P38)',
    group: 'system',
    descriptionVi: 'Thiết lập tiền tệ, quy tắc làm tròn, VAT và điều khoản thanh toán theo pháp nhân',
    descriptionEn: 'Configure multi-company currencies, rounding rules, VAT policies, and bank accounts',
  },
  sys_financial_config: {
    id: 'sys_financial_config',
    path: '/settings/financial-config',
    hash: '#settings/financial-config',
    titleVi: 'Cấu Hình Thương Mại & Ngân Hàng (P38)',
    titleEn: 'Commercial & Banking Configuration (P38)',
    group: 'system',
    descriptionVi: 'Tài khoản ngân hàng thụ hưởng, điều khoản loại trừ và biên lợi nhuận sàn',
    descriptionEn: 'Beneficiary bank accounts, exclusions, and minimum floor margins',
  },
  sys_sales_bank: {
    id: 'sys_sales_bank',
    path: '/settings/sales-bank',
    hash: '#settings/sales-bank',
    titleVi: 'Thông Tin Sales & Chữ Ký',
    titleEn: 'Sales Rep & Signature',
    group: 'system',
    descriptionVi: 'Cấu hình nhân viên phụ trách mặc định và chữ ký báo giá',
    descriptionEn: 'Configure default sales rep and quotation sign-off',
  },
  sys_audit: {
    id: 'sys_audit',
    path: '/settings/audit',
    hash: '#settings/audit',
    titleVi: 'Nhật Ký Hệ Thống & Audit Log',
    titleEn: 'Audit Trails & System Logs',
    group: 'system',
    descriptionVi: 'Theo dõi lịch sử cập nhật giá và thay đổi dữ liệu',
    descriptionEn: 'Track rate modifications and data changes history',
  },
  sys_backup: {
    id: 'sys_backup',
    path: '/settings/backup',
    hash: '#settings/backup',
    titleVi: 'Sao Lưu & Phục Hồi Dữ Liệu',
    titleEn: 'Data Backup & Restore',
    group: 'system',
    descriptionVi: 'Xuất file JSON sao lưu và khôi phục dữ liệu toàn diện',
    descriptionEn: 'Export JSON backup archives and restore system records',
  },
  sys_integrity: {
    id: 'sys_integrity',
    path: '/system/integrity',
    hash: '#system/integrity',
    titleVi: 'Sức Khỏe & Toàn Vẹn Dữ Liệu',
    titleEn: 'Data Health & Integrity Hub',
    group: 'system',
    descriptionVi: 'Kiểm tra tính nhất quán dữ liệu Firebase Cloud và sửa lỗi tự động',
    descriptionEn: 'Verify Firebase Cloud data consistency and run auto-healing',
  },

  // Portal
  secure_quote_portal: {
    id: 'secure_quote_portal',
    path: '/q',
    hash: '#q',
    titleVi: 'Cổng Tra Cứu Báo Giá Bảo Mật',
    titleEn: 'Customer Secure Quote Portal',
    group: 'portal',
    descriptionVi: 'Trang công khai dành riêng cho khách hàng phản hồi báo giá',
    descriptionEn: 'Public portal for customer viewing and approval',
  },
};

/**
 * Parses current browser URL (both path and hash) to determine intended route and parameters.
 */
export function parseRouteFromUrl(pathname: string, hash: string): { 
  routeId: AppRouteId | null; 
  param?: string; 
  isNotFound?: boolean;
  isFullscreen?: boolean;
} {
  const cleanPath = pathname.toLowerCase().replace(/\/$/, '') || '/';
  
  // Extract query string either from hash (#tables/quotations?fullscreen=true) or standard URL search
  const rawHash = hash || '';
  const hashQuestionIndex = rawHash.indexOf('?');
  const cleanHash = (hashQuestionIndex >= 0 ? rawHash.slice(0, hashQuestionIndex) : rawHash)
    .toLowerCase().replace(/\/$/, '');
  
  const queryString = hashQuestionIndex >= 0 
    ? rawHash.slice(hashQuestionIndex + 1) 
    : (typeof window !== 'undefined' ? window.location.search.replace(/^\?/, '') : '');
  const searchParams = new URLSearchParams(queryString);
  // Default to full-screen mode for folder navigation unless explicitly disabled
  const hasExplicitFullscreenParam = searchParams.has('fullscreen') || searchParams.has('view') || searchParams.has('mode');
  const isFullscreen = hasExplicitFullscreenParam 
    ? (searchParams.get('fullscreen') === 'true' || searchParams.get('view') === 'fullscreen' || searchParams.get('mode') === 'fullscreen')
    : true;

  // 1. Check for Customer Secure Quote Link (/q/:token, #/q/:token, /portal/:token, #/portal/:token)
  if (cleanPath.startsWith('/q/')) {
    const token = pathname.replace(/^\/q\//i, '').split(/[?#]/)[0].trim();
    if (token) return { routeId: 'secure_quote_portal', param: token, isFullscreen };
  }
  if (cleanHash.startsWith('#/q/') || cleanHash.startsWith('#q/')) {
    const token = cleanHash.replace(/^#(?:|\/)q\//i, '').split(/[?#]/)[0].trim();
    if (token) return { routeId: 'secure_quote_portal', param: token, isFullscreen };
  }
  if (cleanPath.startsWith('/portal/')) {
    const token = pathname.replace(/^\/portal\//i, '').split(/[?#]/)[0].trim();
    if (token) return { routeId: 'secure_quote_portal', param: token, isFullscreen };
  }
  if (cleanHash.startsWith('#/portal/') || cleanHash.startsWith('#portal/')) {
    const token = cleanHash.replace(/^#(?:|\/)portal\//i, '').split(/[?#]/)[0].trim();
    if (token) return { routeId: 'secure_quote_portal', param: token, isFullscreen };
  }

  // Check for Shipment Detail deep links (/operations/shipments/:id or #operations/shipments/:id)
  if (cleanPath.startsWith('/operations/shipments/')) {
    const shipId = pathname.replace(/^\/operations\/shipments\//i, '').split(/[?#]/)[0].trim();
    if (shipId) return { routeId: 'ops_shipment_detail', param: shipId, isFullscreen };
  }
  if (cleanHash.startsWith('#/operations/shipments/') || cleanHash.startsWith('#operations/shipments/')) {
    const shipId = cleanHash.replace(/^#(?:|\/)operations\/shipments\//i, '').split(/[?#]/)[0].trim();
    if (shipId) return { routeId: 'ops_shipment_detail', param: shipId, isFullscreen };
  }

  // 2. Exact match on path or hash
  const routes = Object.values(APP_ROUTES);
  for (const route of routes) {
    if (cleanPath === route.path.toLowerCase()) {
      return { routeId: route.id, isFullscreen };
    }
    if (cleanHash === route.hash.toLowerCase() || cleanHash === `#/${route.path.replace(/^\//, '').toLowerCase()}`) {
      return { routeId: route.id, isFullscreen };
    }
  }

  // 3. Dedicated Folder Deep Links & Direct Aliases (#quotations, #customers, #rates, etc.)
  if (
    cleanHash === '#tables' || cleanHash === '#/tables' || cleanPath === '/tables' ||
    cleanHash === '#tables/all' || cleanHash === '#tables/directory' ||
    cleanHash === '#folders' || cleanHash === '#folders/all' ||
    cleanHash === '#quotations' || cleanHash === '#quotes' || cleanPath === '/quotations' ||
    cleanHash === '#tables/quotations' || cleanHash === '#tables/quotes' || 
    cleanPath === '/tables/quotations' || cleanPath === '/tables/quotes'
  ) {
    return { routeId: 'quotations_all', isFullscreen };
  }
  if (cleanHash === '#tables/rates' || cleanHash === '#tables/tariffs' || cleanPath === '/tables/rates' || cleanPath === '/tables/tariffs') {
    return { routeId: 'pricing_rates', isFullscreen };
  }
  if (cleanHash === '#tables/customers' || cleanHash === '#tables/crm' || cleanPath === '/tables/customers' || cleanPath === '/tables/crm') {
    return { routeId: 'master_customers', isFullscreen };
  }
  if (cleanHash === '#tables/surcharges' || cleanPath === '/tables/surcharges') {
    return { routeId: 'master_surcharges', isFullscreen };
  }
  if (cleanHash === '#tables/fee-library' || cleanPath === '/tables/fee-library') {
    return { routeId: 'master_fee_library', isFullscreen };
  }
  if (cleanHash === '#tables/contracts' || cleanPath === '/tables/contracts') {
    return { routeId: 'pricing_contracts', isFullscreen };
  }
  if (cleanHash === '#tables/shipments' || cleanPath === '/tables/shipments') {
    return { routeId: 'ops_shipments', isFullscreen };
  }
  if (cleanHash === '#tables/expense-funding' || cleanPath === '/tables/expense-funding') {
    return { routeId: 'expense_funding_hub', isFullscreen };
  }
  if (cleanHash === '#tables/payroll' || cleanPath === '/tables/payroll') {
    return { routeId: 'payroll_studio', isFullscreen };
  }
  if (cleanHash === '#tables/control-tower' || cleanPath === '/tables/control-tower') {
    return { routeId: 'ops_control_tower', isFullscreen };
  }
  if (cleanHash === '#tables/payments' || cleanPath === '/tables/payments') {
    return { routeId: 'quotation_payments', isFullscreen };
  }
  if (cleanHash === '#tables/debit-notes' || cleanPath === '/tables/debit-notes') {
    return { routeId: 'debit_note_management', isFullscreen };
  }
  if (cleanHash === '#tables/carrier-invoices' || cleanPath === '/tables/carrier-invoices') {
    return { routeId: 'carrier_invoice_audit', isFullscreen };
  }
  if (cleanHash === '#tables/tenders' || cleanPath === '/tables/tenders') {
    return { routeId: 'enterprise_tender_engine', isFullscreen };
  }
  if (cleanHash === '#tables/cockpit' || cleanPath === '/tables/cockpit') {
    return { routeId: 'executive_cockpit', isFullscreen };
  }
  if (cleanHash === '#tables/ports' || cleanPath === '/tables/ports') {
    return { routeId: 'master_ports', isFullscreen };
  }
  if (cleanHash === '#tables/audit' || cleanPath === '/tables/audit') {
    return { routeId: 'sys_audit', isFullscreen };
  }

  // 4. Fallback aliases
  if (cleanHash === '#dashboard' || cleanPath === '/dashboard' || cleanHash === '#analytics' || cleanPath === '/analytics') {
    return { routeId: 'main_dashboard', isFullscreen };
  }
  if (cleanHash === '#cockpit' || cleanPath === '/cockpit') {
    return { routeId: 'executive_cockpit', isFullscreen };
  }
  if (cleanHash === '#customers' || cleanPath === '/customers') {
    return { routeId: 'master_customers', isFullscreen };
  }
  if (cleanHash === '#rates' || cleanPath === '/rates') {
    return { routeId: 'pricing_rates', isFullscreen };
  }
  if (cleanHash === '#surcharges' || cleanPath === '/surcharges') {
    return { routeId: 'master_surcharges', isFullscreen };
  }
  if (cleanHash === '#fee-library' || cleanPath === '/fee-library' || cleanPath === '/pricing/fee-library') {
    return { routeId: 'master_fee_library', isFullscreen };
  }
  if (cleanHash === '#contracts' || cleanPath === '/contracts') {
    return { routeId: 'pricing_contracts', isFullscreen };
  }
  if (cleanHash === '#backup' || cleanPath === '/backup') {
    return { routeId: 'sys_backup', isFullscreen };
  }
  if (cleanHash === '#integrity' || cleanPath === '/integrity') {
    return { routeId: 'sys_integrity', isFullscreen };
  }
  if (cleanHash === '#smart-workspace' || cleanPath === '/smart-workspace') {
    return { routeId: 'smart_quotation_workspace', isFullscreen };
  }
  if (cleanHash === '#shipments' || cleanPath === '/shipments' || cleanHash === '#operations/shipments') {
    return { routeId: 'ops_shipments', isFullscreen };
  }
  if (cleanHash === '#expense-funding' || cleanPath === '/expense-funding' || cleanHash === '#operations/expense-funding') {
    return { routeId: 'expense_funding_hub', isFullscreen };
  }
  if (cleanHash === '#payroll' || cleanPath === '/payroll' || cleanHash === '#operations/payroll') {
    return { routeId: 'payroll_studio', isFullscreen };
  }
  if (cleanHash === '#attendance' || cleanPath === '/attendance' || cleanHash === '#operations/attendance') {
    return { routeId: 'attendance_overtime', isFullscreen };
  }
  if (cleanHash === '#payments' || cleanPath === '/payments') {
    return { routeId: 'quotation_payments', isFullscreen };
  }
  if (cleanHash === '#debit-notes' || cleanPath === '/debit-notes') {
    return { routeId: 'debit_note_management', isFullscreen };
  }
  if (cleanHash === '#carrier-invoices' || cleanPath === '/carrier-invoices') {
    return { routeId: 'carrier_invoice_audit', isFullscreen };
  }
  if (cleanHash === '#tenders' || cleanPath === '/tenders') {
    return { routeId: 'enterprise_tender_engine', isFullscreen };
  }
  if (cleanHash === '#ports' || cleanPath === '/ports') {
    return { routeId: 'master_ports', isFullscreen };
  }
  if (cleanHash === '#audit' || cleanPath === '/audit') {
    return { routeId: 'sys_audit', isFullscreen };
  }

  // 5. If root '/' or '/index.html' and empty hash -> Main Quotation Workbench
  if ((cleanPath === '/' || cleanPath === '/index.html' || !cleanPath) && (!cleanHash || cleanHash === '#' || cleanHash === '#/')) {
    return { routeId: null, isFullscreen: false };
  }

  // 6. If no explicit hash is provided, default to main workbench instead of false-positive 404
  if (!cleanHash || cleanHash === '#' || cleanHash === '#/') {
    return { routeId: null, isFullscreen: false };
  }

  // 7. Unknown hash or unknown deep route requested directly
  return { routeId: null, isNotFound: true, isFullscreen: false };
}

/**
 * Checks role permission for a given route.
 */
export function checkRoutePermission(routeId: AppRouteId, role: UserRole): { 
  hasAccess: boolean; 
  requiredDesc: string;
} {
  const route = APP_ROUTES[routeId];
  if (!route) return { hasAccess: true, requiredDesc: '' };

  if (route.requiredPermission === 'admin_manager') {
    const ok = role === 'ADMIN' || role === 'SALES_MANAGER';
    return {
      hasAccess: ok,
      requiredDesc: 'Cần vai trò Quản Trị Viên (Admin) hoặc Trưởng Phòng Kinh Doanh (Sales Manager)',
    };
  }

  if (route.requiredPermission === 'profitability.view') {
    const perms = ROLE_PERMISSIONS[role] || [];
    const ok = perms.includes('profitability.view');
    return {
      hasAccess: ok,
      requiredDesc: 'Cần quyền xem phân tích biên lợi nhuận (Admin, Sales Manager, Pricing Specialist)',
    };
  }

  if (route.allowedRoles && route.allowedRoles.length > 0) {
    const ok = route.allowedRoles.includes(role);
    return {
      hasAccess: ok,
      requiredDesc: `Yêu cầu vai trò: ${route.allowedRoles.join(', ')}`,
    };
  }

  return { hasAccess: true, requiredDesc: '' };
}
