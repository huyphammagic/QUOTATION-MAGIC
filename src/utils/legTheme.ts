import { ChargeLocation, LineItem } from '../types/logistics';

export const LEG_ORDERED_LIST: readonly ChargeLocation[] = ['POL', 'FREIGHT', 'POD', 'OTHER'] as const;

export const LEG_ORDER: Record<ChargeLocation, number> = {
  POL: 0,
  FREIGHT: 1,
  POD: 2,
  OTHER: 3,
};

export function getItemLocation(item: Pick<LineItem, 'location' | 'category'>): ChargeLocation {
  if (item.location && item.location in LEG_ORDER) {
    return item.location;
  }
  return item.category === 'FREIGHT' ? 'FREIGHT' : 'POL';
}

export interface LegThemeConfig {
  id: ChargeLocation;
  shortCode: 'POL' | 'FRT' | 'POD' | 'OTH';
  stepNumber: string;
  cardLabel: string;
  groupTitle: string;
  legendLabel: string;
  /** Thin 3px vertical semantic indicator inside Col 1 */
  barBg: string;
  /** Crisp text color for the compact leg code label in Col 1 */
  codeText: string;
  /** Solid dot color for legend */
  dotBg: string;
  /** Subtle 3–4% cell tint for flat view leading cells (inputs stay crisp white) */
  cellTint: string;
  /** Row hover highlight */
  rowHover: string;
  /** Col 3 location <select> styling */
  selectClass: string;
  /** Compact tag styling for Quick Copy dropdown */
  tagClass: string;
  /** Top 4-leg interactive filter card styling */
  cardActive: string;
  cardInactive: string;
  cardCountActive: string;
  cardCountInactive: string;
  cardIconActive: string;
  cardIconInactive: string;
  /** Grouped section header row styling */
  groupHeaderClass: string;
  groupMetaClass: string;
  /** Print preview modal header styling */
  previewHeaderClass: string;
  /** jsPDF RGB tuples for PDF export */
  pdfBg: [number, number, number];
  pdfText: [number, number, number];
}

export const LEG_THEME: Record<ChargeLocation, LegThemeConfig> = {
  POL: {
    id: 'POL',
    shortCode: 'POL',
    stepNumber: '1',
    cardLabel: '1. Đầu Xuất (POL)',
    groupTitle: '1. ĐẦU XUẤT · POL (Port of Loading)',
    legendLabel: 'Đầu xuất (POL)',
    barBg: 'bg-emerald-600',
    codeText: 'text-emerald-700',
    dotBg: 'bg-emerald-600',
    cellTint: 'bg-emerald-50/40',
    rowHover: 'hover:bg-emerald-50/35',
    selectClass: 'bg-emerald-50 text-emerald-900 border-emerald-200 focus:border-emerald-500',
    tagClass: 'bg-emerald-50 text-emerald-800 border border-emerald-200/80',
    cardActive: 'bg-emerald-700 text-white border-emerald-700 shadow-sm',
    cardInactive: 'bg-emerald-50/45 hover:bg-emerald-50/85 border-emerald-200/90 text-emerald-950',
    cardCountActive: 'bg-emerald-800 text-emerald-100',
    cardCountInactive: 'bg-emerald-100/90 text-emerald-800 font-semibold',
    cardIconActive: 'text-emerald-200',
    cardIconInactive: 'text-emerald-600',
    groupHeaderClass: 'bg-emerald-50/85 text-emerald-950 border-emerald-200/90 hover:bg-emerald-50',
    groupMetaClass: 'text-emerald-700',
    previewHeaderClass: 'bg-emerald-50/80 text-emerald-950 border-emerald-200',
    pdfBg: [236, 253, 245],
    pdfText: [4, 120, 87],
  },
  FREIGHT: {
    id: 'FREIGHT',
    shortCode: 'FRT',
    stepNumber: '2',
    cardLabel: '2. Cước Chính (FREIGHT)',
    groupTitle: '2. CƯỚC CHẶNG CHÍNH · FREIGHT (Ocean / Air / Trucking)',
    legendLabel: 'Cước chính (FREIGHT)',
    barBg: 'bg-blue-700',
    codeText: 'text-blue-700',
    dotBg: 'bg-blue-700',
    cellTint: 'bg-blue-50/40',
    rowHover: 'hover:bg-blue-50/35',
    selectClass: 'bg-blue-50 text-blue-900 border-blue-200 focus:border-blue-500',
    tagClass: 'bg-blue-50 text-blue-800 border border-blue-200/80',
    cardActive: 'bg-blue-800 text-white border-blue-800 shadow-sm',
    cardInactive: 'bg-blue-50/45 hover:bg-blue-50/85 border-blue-200/90 text-blue-950',
    cardCountActive: 'bg-blue-900 text-blue-100',
    cardCountInactive: 'bg-blue-100/90 text-blue-800 font-semibold',
    cardIconActive: 'text-blue-200',
    cardIconInactive: 'text-blue-700',
    groupHeaderClass: 'bg-blue-50/85 text-blue-950 border-blue-200/90 hover:bg-blue-50',
    groupMetaClass: 'text-blue-700',
    previewHeaderClass: 'bg-blue-50/80 text-blue-950 border-blue-200',
    pdfBg: [239, 246, 255],
    pdfText: [29, 78, 216],
  },
  POD: {
    id: 'POD',
    shortCode: 'POD',
    stepNumber: '3',
    cardLabel: '3. Đầu Nhập (POD)',
    groupTitle: '3. ĐẦU NHẬP · POD (Port of Discharge)',
    legendLabel: 'Đầu nhập (POD)',
    barBg: 'bg-violet-600',
    codeText: 'text-violet-700',
    dotBg: 'bg-violet-600',
    cellTint: 'bg-violet-50/40',
    rowHover: 'hover:bg-violet-50/35',
    selectClass: 'bg-violet-50 text-violet-900 border-violet-200 focus:border-violet-500',
    tagClass: 'bg-violet-50 text-violet-800 border border-violet-200/80',
    cardActive: 'bg-violet-700 text-white border-violet-700 shadow-sm',
    cardInactive: 'bg-violet-50/45 hover:bg-violet-50/85 border-violet-200/90 text-violet-950',
    cardCountActive: 'bg-violet-800 text-violet-100',
    cardCountInactive: 'bg-violet-100/90 text-violet-800 font-semibold',
    cardIconActive: 'text-violet-200',
    cardIconInactive: 'text-violet-600',
    groupHeaderClass: 'bg-violet-50/85 text-violet-950 border-violet-200/90 hover:bg-violet-50',
    groupMetaClass: 'text-violet-700',
    previewHeaderClass: 'bg-violet-50/80 text-violet-950 border-violet-200',
    pdfBg: [245, 243, 255],
    pdfText: [109, 40, 217],
  },
  OTHER: {
    id: 'OTHER',
    shortCode: 'OTH',
    stepNumber: '4',
    cardLabel: '4. Phí Khác (OTHER)',
    groupTitle: '4. PHÍ KHÁC / CHI HỘ · OTHER (Thủ tục, Giám định, Kho)',
    legendLabel: 'Phí khác (OTHER)',
    barBg: 'bg-amber-500',
    codeText: 'text-amber-700',
    dotBg: 'bg-amber-500',
    cellTint: 'bg-amber-50/40',
    rowHover: 'hover:bg-amber-50/35',
    selectClass: 'bg-amber-50 text-amber-900 border-amber-200 focus:border-amber-500',
    tagClass: 'bg-amber-50 text-amber-800 border border-amber-200/80',
    cardActive: 'bg-amber-700 text-white border-amber-700 shadow-sm',
    cardInactive: 'bg-amber-50/45 hover:bg-amber-50/85 border-amber-200/90 text-amber-950',
    cardCountActive: 'bg-amber-800 text-amber-100',
    cardCountInactive: 'bg-amber-100/90 text-amber-800 font-semibold',
    cardIconActive: 'text-amber-200',
    cardIconInactive: 'text-amber-600',
    groupHeaderClass: 'bg-amber-50/85 text-amber-950 border-amber-200/90 hover:bg-amber-50',
    groupMetaClass: 'text-amber-700',
    previewHeaderClass: 'bg-amber-50/80 text-amber-950 border-amber-200',
    pdfBg: [255, 251, 235],
    pdfText: [180, 83, 9],
  },
};
