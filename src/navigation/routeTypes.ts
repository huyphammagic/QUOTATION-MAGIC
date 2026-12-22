import { UserRole } from '../types/analytics';

export type AppRouteId =
  // Main
  | 'main_dashboard'
  | 'quotation_workbench'
  // Quotation
  | 'smart_quotation_workspace'
  | 'quotation_new'
  | 'quotations_all'
  | 'quotations_draft'
  | 'quotations_pending'
  | 'quotations_sent'
  | 'quotation_preview'
  | 'quotation_snapshots'
  | 'quotation_templates'
  | 'quotation_send'
  | 'quotation_communication'
  | 'quotation_document_center'
  | 'quotation_email_templates'
  | 'quotation_followup'
  | 'ai_document_parser'
  | 'customs_tariff_ai'
  | 'freight_rate_benchmarking'
  | 'rfq_inbox'
  | 'engagement_radar'
  | 'deal_closing_accelerator'
  | 'competitor_radar'
  | 'customer_reengagement'
  | 'validity_surcharge_radar'
  | 'dem_det_port_radar'
  | 'golden_hour_radar'
  | 'concession_guard'
  | 'enterprise_tender_engine'
  | 'customer_dna_power_map'
  | 'quotation_payments'
  | 'debit_note_management'
  | 'multi_option_quotation'
  | 'route_presets_hub'
  | 'historical_rate_advisor'
  | 'opportunity_radar'
  | 'decision_workspace'
  // Pricing
  | 'pricing_rates'
  | 'pricing_contracts'
  | 'pricing_policies'
  | 'pricing_profit'
  | 'pricing_smart'
  | 'pricing_search'
  | 'exchange_rate_hub'
  // Master Data & CRM
  | 'master_customers'
  | 'customer_360_hub'
  | 'master_suppliers'
  | 'master_charges'
  | 'master_surcharges'
  | 'master_fee_library'
  | 'master_ports'
  | 'master_containers'
  | 'master_incoterms'
  | 'master_payment_terms'
  // Operations
  | 'ops_control_tower'
  | 'ops_action_center'
  | 'ops_shipments'
  | 'ops_shipment_detail'
  | 'expense_funding_hub'
  | 'payroll_studio'
  | 'attendance_overtime'
  | 'carrier_invoice_audit'
  | 'ops_ocean'
  | 'ops_air'
  | 'ops_trucking'
  | 'ops_customs'
  // Analytics
  | 'executive_cockpit'
  | 'analytics_overview'
  | 'analytics_funnel'
  | 'analytics_sales'
  | 'analytics_profit'
  | 'analytics_lanes'
  // System
  | 'sys_profile'
  | 'sys_sales_bank'
  | 'sys_financial'
  | 'sys_financial_config'
  | 'sys_audit'
  | 'sys_backup'
  | 'sys_integrity'
  // Portal / External
  | 'secure_quote_portal';

export interface RouteDefinition {
  id: AppRouteId;
  path: string; // e.g., '/dashboard', '/rates', '/customers'
  hash: string; // e.g., '#dashboard', '#rates'
  titleVi: string;
  titleEn: string;
  group: 'main' | 'quotation' | 'pricing' | 'masterData' | 'operations' | 'analytics' | 'system' | 'portal';
  requiredPermission?: 'profitability.view' | 'admin_manager';
  allowedRoles?: UserRole[];
  descriptionVi?: string;
  descriptionEn?: string;
}
