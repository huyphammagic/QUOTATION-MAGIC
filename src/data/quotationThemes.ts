import { QuoteCurrency, QuoteData } from '../types/logistics';
import {
  QuotationHeaderStyle,
  QuotationQrMode,
  QuotationTemplate,
  QuotationThemePresetId,
  QuotationWatermarkMode,
  TemplateStyleConfig,
} from '../types/quotationDocument';
import { DEFAULT_QUOTATION_TEMPLATES } from './defaultTemplates';

export interface QuotationThemePreset {
  id: QuotationThemePresetId;
  name: string;
  shortName: string;
  badge: string;
  description: string;
  styles: {
    primaryColor: string;
    secondaryColor: string;
    accentColor: string;
    lightBgColor: string;
    fontFamily: 'Roboto' | 'helvetica' | 'times' | 'courier';
    fontSizeScale: 'compact' | 'standard' | 'spacious';
    tableTheme: 'grid' | 'striped' | 'plain';
    showBorders: boolean;
    headerStyle: QuotationHeaderStyle;
    borderRadiusStyle: 'sharp' | 'rounded' | 'soft';
    showRouteStrip: boolean;
    showQrCode: boolean;
    showAmountInWords: boolean;
    showLegAccentBars: boolean;
  };
  titles: {
    titleVi: string;
    titleEn: string;
  };
  groupBy: 'LOCATION' | 'CATEGORY' | 'NONE';
}

export const QUOTATION_THEME_PRESETS: QuotationThemePreset[] = [
  {
    id: 'EXECUTIVE_NAVY',
    name: 'Executive Navy',
    shortName: 'Executive Navy',
    badge: 'Đẳng cấp',
    description: 'Xanh Navy lãnh đạo, header 3 phần sắc nét, chuẩn đấu thầu doanh nghiệp & B2B quốc tế.',
    styles: {
      primaryColor: '#0f172a',
      secondaryColor: '#334155',
      accentColor: '#1d4ed8',
      lightBgColor: '#f8fafc',
      fontFamily: 'Roboto',
      fontSizeScale: 'standard',
      tableTheme: 'striped',
      showBorders: true,
      headerStyle: 'corporate',
      borderRadiusStyle: 'rounded',
      showRouteStrip: true,
      showQrCode: true,
      showAmountInWords: true,
      showLegAccentBars: true,
    },
    titles: {
      titleVi: 'BẢNG BÁO GIÁ DỊCH VỤ LOGISTICS',
      titleEn: 'EXECUTIVE FREIGHT & LOGISTICS QUOTATION',
    },
    groupBy: 'LOCATION',
  },
  {
    id: 'MODERN_MARITIME',
    name: 'Modern Maritime',
    shortName: 'Maritime',
    badge: 'Đường biển',
    description: 'Tông xanh đại dương hiện đại, thanh Route Strip nổi bật cho tuyến biển FCL/LCL & Air.',
    styles: {
      primaryColor: '#0f4c5c',
      secondaryColor: '#334155',
      accentColor: '#0284c7',
      lightBgColor: '#f0f9ff',
      fontFamily: 'Roboto',
      fontSizeScale: 'standard',
      tableTheme: 'grid',
      showBorders: true,
      headerStyle: 'gradient',
      borderRadiusStyle: 'soft',
      showRouteStrip: true,
      showQrCode: true,
      showAmountInWords: true,
      showLegAccentBars: true,
    },
    titles: {
      titleVi: 'BÁO GIÁ CƯỚC VẬN TẢI ĐƯỜNG BIỂN & QUỐC TẾ',
      titleEn: 'OCEAN & INTERNATIONAL FREIGHT QUOTATION',
    },
    groupBy: 'LOCATION',
  },
  {
    id: 'MINIMALIST_CLEAN',
    name: 'Minimalist Clean',
    shortName: 'Minimalist',
    badge: 'Tối giản',
    description: 'Đen xám tinh gọn kiểu Thụy Sĩ, khoảng trắng thoáng, viền mảnh sang trọng dễ đọc.',
    styles: {
      primaryColor: '#18181b',
      secondaryColor: '#52525b',
      accentColor: '#3f3f46',
      lightBgColor: '#fafafa',
      fontFamily: 'Roboto',
      fontSizeScale: 'spacious',
      tableTheme: 'plain',
      showBorders: false,
      headerStyle: 'minimal',
      borderRadiusStyle: 'sharp',
      showRouteStrip: true,
      showQrCode: true,
      showAmountInWords: true,
      showLegAccentBars: true,
    },
    titles: {
      titleVi: 'BÁO GIÁ DỊCH VỤ VẬN CHUYỂN',
      titleEn: 'FREIGHT SERVICE QUOTATION',
    },
    groupBy: 'LOCATION',
  },
  {
    id: 'BILINGUAL_EXPORT',
    name: 'Bilingual Export',
    shortName: 'Song ngữ XK',
    badge: 'Quốc tế',
    description: 'Xanh ngọc lục bảo phối hổ phách ấm, tối ưu song ngữ Anh–Việt gửi Agent & Buyer nước ngoài.',
    styles: {
      primaryColor: '#064e3b',
      secondaryColor: '#334155',
      accentColor: '#d97706',
      lightBgColor: '#f0fdf4',
      fontFamily: 'Roboto',
      fontSizeScale: 'standard',
      tableTheme: 'grid',
      showBorders: true,
      headerStyle: 'split',
      borderRadiusStyle: 'rounded',
      showRouteStrip: true,
      showQrCode: true,
      showAmountInWords: true,
      showLegAccentBars: true,
    },
    titles: {
      titleVi: 'BẢNG BÁO GIÁ XUẤT KHẨU / SONG NGỮ',
      titleEn: 'INTERNATIONAL EXPORT QUOTATION (VI / EN)',
    },
    groupBy: 'LOCATION',
  },
  {
    id: 'COMPACT_ONE_PAGE',
    name: 'Compact 1-Page A4',
    shortName: 'Gọn 1 Trang',
    badge: 'Tối ưu A4',
    description: 'Cỡ chữ và đệm dòng nén gọn tinh tế, giúp gói trọn đến 16–18 hạng mục phí trên đúng 1 trang A4.',
    styles: {
      primaryColor: '#1e3a8a',
      secondaryColor: '#475569',
      accentColor: '#2563eb',
      lightBgColor: '#f8fafc',
      fontFamily: 'Roboto',
      fontSizeScale: 'compact',
      tableTheme: 'striped',
      showBorders: true,
      headerStyle: 'split',
      borderRadiusStyle: 'rounded',
      showRouteStrip: true,
      showQrCode: true,
      showAmountInWords: false,
      showLegAccentBars: true,
    },
    titles: {
      titleVi: 'BẢNG BÁO GIÁ TRỌN GÓI',
      titleEn: 'ALL-IN FREIGHT QUOTATION',
    },
    groupBy: 'LOCATION',
  },
];

export const WATERMARK_OPTIONS: Array<{
  value: QuotationWatermarkMode;
  label: string;
  text: string;
  colorHex: string;
}> = [
  { value: 'NONE', label: 'Không đóng dấu mờ', text: '', colorHex: '#64748b' },
  { value: 'DRAFT', label: 'DRAFT (Bản nháp)', text: 'DRAFT', colorHex: '#64748b' },
  { value: 'APPROVED', label: 'APPROVED (Đã duyệt)', text: 'APPROVED', colorHex: '#059669' },
  { value: 'CONFIDENTIAL', label: 'CONFIDENTIAL (Nội bộ)', text: 'CONFIDENTIAL', colorHex: '#dc2626' },
];

export const QR_MODE_OPTIONS: Array<{
  value: QuotationQrMode;
  label: string;
  caption: string;
}> = [
  { value: 'QUOTE_REF', label: 'Mã báo giá & Tóm tắt', caption: 'Quét để xem mã BG' },
  { value: 'BANK_PAYMENT', label: 'Thông tin chuyển khoản', caption: 'Quét thông tin TK' },
  { value: 'CONTACT_CARD', label: 'Liên hệ Sales (vCard)', caption: 'Quét lưu liên hệ' },
];

export function getThemePreset(id?: QuotationThemePresetId): QuotationThemePreset {
  if (!id) return QUOTATION_THEME_PRESETS[0];
  return QUOTATION_THEME_PRESETS.find((p) => p.id === id) || QUOTATION_THEME_PRESETS[0];
}

export interface ResolvedTemplateStyles extends Required<Omit<TemplateStyleConfig, 'logoDataUrl' | 'signatureDataUrl' | 'stampDataUrl' | 'customWatermarkText' | 'headerHeightMm'>> {
  logoDataUrl?: string;
  signatureDataUrl?: string;
  stampDataUrl?: string;
  customWatermarkText?: string;
  headerHeightMm: number;
}

export function resolveTemplateStyles(template?: QuotationTemplate | null): ResolvedTemplateStyles {
  const s: Partial<TemplateStyleConfig> = template?.styles || {};
  const preset = getThemePreset(s.themePreset);
  return {
    primaryColor: s.primaryColor || preset.styles.primaryColor,
    secondaryColor: s.secondaryColor || preset.styles.secondaryColor,
    accentColor: s.accentColor || preset.styles.accentColor,
    lightBgColor: s.lightBgColor || preset.styles.lightBgColor,
    fontFamily: s.fontFamily || preset.styles.fontFamily,
    fontSizeScale: s.fontSizeScale || preset.styles.fontSizeScale,
    tableTheme: s.tableTheme || preset.styles.tableTheme,
    showBorders: s.showBorders !== undefined ? s.showBorders : preset.styles.showBorders,
    headerHeightMm: s.headerHeightMm || 32,
    themePreset: s.themePreset || preset.id,
    headerStyle: s.headerStyle || preset.styles.headerStyle,
    showRouteStrip: s.showRouteStrip !== undefined ? s.showRouteStrip : true,
    showQrCode: s.showQrCode !== undefined ? s.showQrCode : true,
    qrMode: s.qrMode || 'QUOTE_REF',
    showAmountInWords: s.showAmountInWords !== undefined ? s.showAmountInWords : true,
    showLegAccentBars: s.showLegAccentBars !== undefined ? s.showLegAccentBars : true,
    watermark: s.watermark || 'NONE',
    borderRadiusStyle: s.borderRadiusStyle || preset.styles.borderRadiusStyle,
    logoDataUrl: s.logoDataUrl,
    signatureDataUrl: s.signatureDataUrl,
    stampDataUrl: s.stampDataUrl,
    customWatermarkText: s.customWatermarkText,
  };
}

export function applyThemePresetToTemplate(
  template: QuotationTemplate,
  presetId: QuotationThemePresetId
): QuotationTemplate {
  const preset = getThemePreset(presetId);
  return {
    ...template,
    sections: {
      ...template.sections,
      header: {
        ...template.sections.header,
        titleVi: preset.titles.titleVi,
        titleEn: preset.titles.titleEn,
      },
      charges: {
        ...template.sections.charges,
        groupBy: preset.groupBy,
      },
    },
    styles: {
      ...template.styles,
      ...preset.styles,
      themePreset: preset.id,
      // Preserve existing Brand Kit images & watermark
      logoDataUrl: template.styles.logoDataUrl,
      signatureDataUrl: template.styles.signatureDataUrl,
      stampDataUrl: template.styles.stampDataUrl,
      watermark: template.styles.watermark || 'NONE',
      customWatermarkText: template.styles.customWatermarkText,
      qrMode: template.styles.qrMode || 'QUOTE_REF',
    },
    updatedAt: new Date().toISOString(),
  };
}

export function createTemplateFromPreset(
  presetId: QuotationThemePresetId = 'EXECUTIVE_NAVY'
): QuotationTemplate {
  const base = JSON.parse(JSON.stringify(DEFAULT_QUOTATION_TEMPLATES[0])) as QuotationTemplate;
  const preset = getThemePreset(presetId);
  return applyThemePresetToTemplate(
    {
      ...base,
      id: `tmpl-${Date.now()}`,
      name: `${preset.name} (Bản tùy chỉnh)`,
      code: `${preset.id.slice(0, 8)}_${Date.now().toString().slice(-3)}`,
      description: preset.description,
      version: 1,
      isDefault: false,
      isActive: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
    presetId
  );
}

export function hexToRgb(hex: string, fallback: [number, number, number] = [15, 23, 42]): [number, number, number] {
  if (!hex || typeof hex !== 'string') return fallback;
  const cleaned = hex.trim().replace('#', '');
  if (cleaned.length === 3) {
    const r = parseInt(cleaned[0] + cleaned[0], 16);
    const g = parseInt(cleaned[1] + cleaned[1], 16);
    const b = parseInt(cleaned[2] + cleaned[2], 16);
    if ([r, g, b].some(Number.isNaN)) return fallback;
    return [r, g, b];
  }
  if (cleaned.length === 6) {
    const r = parseInt(cleaned.slice(0, 2), 16);
    const g = parseInt(cleaned.slice(2, 4), 16);
    const b = parseInt(cleaned.slice(4, 6), 16);
    if ([r, g, b].some(Number.isNaN)) return fallback;
    return [r, g, b];
  }
  return fallback;
}

export function estimateQuotationPageCount(
  itemCount: number,
  fontSizeScale: 'compact' | 'standard' | 'spacious' = 'standard',
  hasRouteStrip = true
): { pages: number; label: string; canCompressToOnePage: boolean } {
  const safeCount = Math.max(0, itemCount);
  const routeCost = hasRouteStrip ? 1 : 0;
  const onePageCapacity = fontSizeScale === 'compact' ? 17 : fontSizeScale === 'spacious' ? 9 : 13;
  const perExtraPageCapacity = fontSizeScale === 'compact' ? 30 : fontSizeScale === 'spacious' ? 18 : 24;

  const effectiveUnits = safeCount + routeCost;
  if (effectiveUnits <= onePageCapacity) {
    return { pages: 1, label: '1 trang A4', canCompressToOnePage: false };
  }
  const extra = Math.ceil((effectiveUnits - onePageCapacity) / perExtraPageCapacity);
  const pages = 1 + extra;
  const canCompressToOnePage = fontSizeScale !== 'compact' && safeCount + 1 <= 17;
  return {
    pages,
    label: `~${pages} trang A4`,
    canCompressToOnePage,
  };
}

export function buildQuotationQrPayload(
  quote: QuoteData,
  currency: QuoteCurrency,
  mode: QuotationQrMode = 'QUOTE_REF'
): string {
  if (mode === 'BANK_PAYMENT') {
    const bankName = quote.company.bankName || '';
    const accNo = quote.company.bankAccountNo || '';
    const holder = quote.company.bankAccountHolder || quote.company.name || '';
    const info = quote.terms.bankAccountInfo || '';
    if (accNo) {
      return `BANK: ${bankName}\nSTK: ${accNo}\nCTK: ${holder}\nREF: ${quote.quoteNumber}\nAMOUNT: ${
        currency === 'VND'
          ? `${Math.round(Number(quote.grandTotalVnd) || 0)} VND`
          : `${(Number(quote.grandTotalUsd) || 0).toFixed(2)} USD`
      }`;
    }
    return `BANK INFO\n${info}\nREF: ${quote.quoteNumber}`;
  }
  if (mode === 'CONTACT_CARD') {
    const name = quote.company.salesRepName || quote.company.name || 'Sales Representative';
    const org = quote.company.name || '';
    const tel = quote.company.salesRepPhone || quote.company.phone || '';
    const email = quote.company.salesRepEmail || quote.company.email || '';
    return `BEGIN:VCARD\nVERSION:3.0\nFN:${name}\nORG:${org}\nTEL:${tel}\nEMAIL:${email}\nNOTE:Quote ${quote.quoteNumber}\nEND:VCARD`;
  }
  const totalLabel =
    currency === 'VND'
      ? `${Math.round(Number(quote.grandTotalVnd) || 0).toLocaleString('vi-VN')} VND`
      : `$${(Number(quote.grandTotalUsd) || 0).toFixed(2)} USD`;
  return [
    `QUOTE: ${quote.quoteNumber}`,
    `ROUTE: ${quote.shipment?.pol || 'POL'} -> ${quote.shipment?.pod || 'POD'} (${quote.shipment?.mode || 'SEA_FCL'})`,
    `TOTAL: ${totalLabel}`,
    `VALID: ${quote.terms?.validityDate || '15 days'}`,
    quote.company?.phone ? `HOTLINE: ${quote.company.phone}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

export async function compressImageFileToDataUrl(
  file: File,
  maxDim = 360,
  targetQuality = 0.82
): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Vui lòng chọn đúng tệp hình ảnh (PNG, JPG, WebP, SVG).');
  }
  if (file.size > 5 * 1024 * 1024) {
    throw new Error('Dung lượng ảnh tối đa 5MB.');
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Không thể đọc tệp hình ảnh.'));
    reader.onload = () => {
      const src = typeof reader.result === 'string' ? reader.result : '';
      if (!src) {
        reject(new Error('Dữ liệu hình ảnh không hợp lệ.'));
        return;
      }
      // Keep small PNG/WebP transparency by preserving PNG format if alpha likely (logo/stamp/signature)
      const img = new Image();
      img.onerror = () => reject(new Error('Không thể giải mã hình ảnh.'));
      img.onload = () => {
        try {
          let { width, height } = img;
          if (width > maxDim || height > maxDim) {
            if (width >= height) {
              height = Math.round((height * maxDim) / width);
              width = maxDim;
            } else {
              width = Math.round((width * maxDim) / height);
              height = maxDim;
            }
          }
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, width);
          canvas.height = Math.max(1, height);
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(src);
            return;
          }
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          // Export PNG to preserve transparent background on stamps & signatures; fallback to JPEG if oversized
          let out = canvas.toDataURL('image/png');
          if (out.length > 180_000) {
            out = canvas.toDataURL('image/webp', targetQuality);
          }
          if (out.length > 220_000) {
            // Paint white background for clean JPEG compression
            const bgCanvas = document.createElement('canvas');
            bgCanvas.width = canvas.width;
            bgCanvas.height = canvas.height;
            const bgCtx = bgCanvas.getContext('2d');
            if (bgCtx) {
              bgCtx.fillStyle = '#ffffff';
              bgCtx.fillRect(0, 0, bgCanvas.width, bgCanvas.height);
              bgCtx.drawImage(canvas, 0, 0);
              out = bgCanvas.toDataURL('image/jpeg', 0.78);
            }
          }
          resolve(out);
        } catch (err) {
          reject(err);
        }
      };
      img.src = src;
    };
    reader.readAsDataURL(file);
  });
}
