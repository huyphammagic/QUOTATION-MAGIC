import { ModeIncotermFeePack } from '../types/masterFeeLibrary';

/**
 * Alias/Equivalent groups to prevent double-charging semantically identical fees
 * from different carriers/agents (e.g. THC vs O-THC/D-THC, FSC vs MYC, ENS vs ICS2).
 */
export const FEE_EQUIVALENT_GROUPS: { codes: string[]; noteVi: string }[] = [
  { codes: ['THC', 'O-THC', 'D-THC'], noteVi: 'Cùng nhóm phí xếp dỡ cảng biển (THC).' },
  { codes: ['B/L', 'BL', 'DOC', 'HBL', 'MBL'], noteVi: 'Cùng nhóm phí phát hành vận đơn đường biển (Bill/Doc Fee).' },
  { codes: ['D/O', 'DO', 'EDO'], noteVi: 'Cùng nhóm phí lệnh giao hàng cảng đến (Delivery Order).' },
  { codes: ['CLEAN', 'CLEANING'], noteVi: 'Cùng nhóm phí vệ sinh container.' },
  { codes: ['MYC', 'FSC', 'EXP_FSC', 'FSC_AIR'], noteVi: 'Cùng nhóm phụ phí nhiên liệu (Fuel Surcharge).' },
  { codes: ['SSC', 'SCC'], noteVi: 'Cùng nhóm phụ phí an ninh hàng không.' },
  { codes: ['ENS', 'ICS2'], noteVi: 'Cùng nhóm khai báo an ninh Châu Âu (EU).' },
  { codes: ['BAF', 'EBS'], noteVi: 'Cùng nhóm phụ phí nhiên liệu tàu biển.' },
  { codes: ['CSHT', 'CSHT_HP', 'CSHT_HCM'], noteVi: 'Cùng nhóm phí cơ sở hạ tầng cảng biển.' },
  { codes: ['LIFT_ON', 'LOLO'], noteVi: 'Cùng nhóm phí nâng hạ container (LOLO).' },
  { codes: ['RAIL', 'RAIL_40HC', 'RAIL_20GP'], noteVi: 'Cùng nhóm cước chính đường sắt liên vận.' },
  { codes: ['COURIER_DOC', 'EXP_DOC'], noteVi: 'Cùng nhóm cước chuyển phát nhanh chứng từ.' },
  { codes: ['PSS', 'EXP_DEMAND'], noteVi: 'Cùng nhóm phụ phí mùa cao điểm.' },
];

/**
 * Ready-to-use 1-click Mode × Incoterms 2020 standard fee packs.
 * Separates required vs recommended charges for fast, mistake-free quoting.
 */
export const MODE_INCOTERM_FEE_PACKS: ModeIncotermFeePack[] = [
  // SEA FCL
  {
    id: 'pack-fcl-fob',
    mode: 'SEA_FCL',
    incoterm: 'FOB',
    labelVi: 'Sea FCL · FOB (Xuất khẩu)',
    labelEn: 'Sea FCL · FOB (Export)',
    descriptionVi: 'Trọn bộ phí đầu xuất Việt Nam đến khi hàng qua lan can tàu tại POL.',
    requiredCodes: ['O-THC', 'B/L', 'SEAL', 'VGM', 'CUSTOMS', 'TRUCK_40'],
    recommendedCodes: ['CSHT_HCM', 'LIFT_ON', 'LIFT_OFF', 'TELEX', 'CO_E', 'FUMIGATION'],
  },
  {
    id: 'pack-fcl-cif',
    mode: 'SEA_FCL',
    incoterm: 'CIF',
    labelVi: 'Sea FCL · CIF (Xuất bao cước + BH)',
    labelEn: 'Sea FCL · CIF (Freight + Insurance)',
    descriptionVi: 'Phí đầu xuất POL + Cước biển quốc tế + Phụ phí nhiên liệu + Bảo hiểm hàng hóa.',
    requiredCodes: ['OF_40HC', 'O-THC', 'B/L', 'SEAL', 'VGM', 'INSURANCE', 'CUSTOMS'],
    recommendedCodes: ['LSS', 'BAF', 'TRUCK_40', 'CSHT_HCM', 'AMS', 'EU_ETS'],
  },
  {
    id: 'pack-fcl-exw',
    mode: 'SEA_FCL',
    incoterm: 'EXW',
    labelVi: 'Sea FCL · EXW (Nhập tận xưởng)',
    labelEn: 'Sea FCL · EXW (Import Door)',
    descriptionVi: 'Khung đầy đủ từ nhận hàng tại xưởng nước ngoài, cước biển tới giao tại kho VN.',
    requiredCodes: ['OF_40HC', 'D-THC', 'D/O', 'CIC', 'CUSTOMS', 'TRUCK_40'],
    recommendedCodes: ['CLEANING', 'LIFT_OFF', 'CSHT_HCM', 'EMANIFEST', 'INSURANCE'],
  },
  {
    id: 'pack-fcl-ddp',
    mode: 'SEA_FCL',
    incoterm: 'DDP',
    labelVi: 'Sea FCL · DDP (Giao tận kho + Thuế)',
    labelEn: 'Sea FCL · DDP (Delivered Duty Paid)',
    descriptionVi: 'Bao trọn cả hai đầu POL + cước biển + POD + hải quan nhập và thuế nhập khẩu.',
    requiredCodes: ['OF_40HC', 'O-THC', 'B/L', 'SEAL', 'VGM', 'D-THC', 'D/O', 'CUSTOMS', 'CUSTOMS_DUTY', 'TRUCK_40'],
    recommendedCodes: ['LSS', 'DISBURSEMENT_FEE', 'INSURANCE', 'CLEANING'],
  },

  // SEA LCL
  {
    id: 'pack-lcl-fob',
    mode: 'SEA_LCL',
    incoterm: 'FOB',
    labelVi: 'Sea LCL · FOB (Hàng lẻ xuất)',
    labelEn: 'Sea LCL · FOB (Export LCL)',
    descriptionVi: 'Phí kho lẻ CFS, vận đơn, hải quan và xe tải nhỏ giao hàng ra cảng xuất.',
    requiredCodes: ['CFS', 'B/L', 'HANDLING', 'CUSTOMS', 'TRUCK_1T25'],
    recommendedCodes: ['CSHT_HCM', 'FORKLIFT', 'PALLETIZING', 'FUMIGATION'],
  },
  {
    id: 'pack-lcl-cif',
    mode: 'SEA_LCL',
    incoterm: 'CIF',
    labelVi: 'Sea LCL · CIF (Hàng lẻ bao cước)',
    labelEn: 'Sea LCL · CIF (LCL + Insurance)',
    descriptionVi: 'Cước biển W/M + local POL + bảo hiểm hàng lẻ.',
    requiredCodes: ['OF_LCL', 'CFS', 'B/L', 'INSURANCE', 'CUSTOMS'],
    recommendedCodes: ['EBS', 'LSS', 'TRUCK_1T25', 'HANDLING'],
  },
  {
    id: 'pack-lcl-ddp',
    mode: 'SEA_LCL',
    incoterm: 'DDP',
    labelVi: 'Sea LCL · DDP (Door-to-Door hàng lẻ)',
    labelEn: 'Sea LCL · DDP (All-in LCL)',
    descriptionVi: 'Gom hàng lẻ trọn gói tận kho người nhận bao gồm thông quan & thuế.',
    requiredCodes: ['OF_LCL', 'CFS', 'B/L', 'D/O', 'CUSTOMS', 'CUSTOMS_DUTY', 'TRUCK_1T25'],
    recommendedCodes: ['INSURANCE', 'DISBURSEMENT_FEE', 'FORKLIFT', 'PALLETIZING'],
  },

  // AIR FREIGHT
  {
    id: 'pack-air-fca',
    mode: 'AIR',
    incoterm: 'FCA',
    labelVi: 'Air Freight · FCA (Giao sân bay)',
    labelEn: 'Air Freight · FCA (Airport Export)',
    descriptionVi: 'Đầy đủ local sân bay VN: AWB, A-THC, soi chiếu X-Ray, hải quan & xe trung chuyển.',
    requiredCodes: ['AWB', 'A_THC', 'XRAY', 'CUSTOMS', 'AIR_SHUTTLE'],
    recommendedCodes: ['AIR_LABEL', 'COL', 'DGC', 'CO_B'],
  },
  {
    id: 'pack-air-cif',
    mode: 'AIR',
    incoterm: 'CIF',
    labelVi: 'Air Freight · CIF (Bao cước bay + BH)',
    labelEn: 'Air Freight · CIF (Air + Fuel + Ins)',
    descriptionVi: 'Cước bay CW/6000 kèm phụ phí nhiên liệu MYC, an ninh SSC, X-Ray và bảo hiểm.',
    requiredCodes: ['AF', 'MYC', 'SSC', 'AWB', 'A_THC', 'XRAY', 'INSURANCE'],
    recommendedCodes: ['CUSTOMS', 'AIR_SHUTTLE', 'AMS_AIR'],
  },
  {
    id: 'pack-air-ddp',
    mode: 'AIR',
    incoterm: 'DDP',
    labelVi: 'Air Freight · DDP (Giao tận kho + Thuế)',
    labelEn: 'Air Freight · DDP (Door-to-Door Air)',
    descriptionVi: 'Cước bay + toàn bộ phí sân bay 2 đầu + thông quan nhập và thuế.',
    requiredCodes: ['AF', 'MYC', 'SSC', 'AWB', 'A_THC', 'XRAY', 'AIR_DO', 'CUSTOMS', 'CUSTOMS_DUTY'],
    recommendedCodes: ['AIR_SHUTTLE', 'INSURANCE', 'DISBURSEMENT_FEE'],
  },

  // RAIL INTERMODAL
  {
    id: 'pack-rail-dap',
    mode: 'RAIL',
    incoterm: 'DAP',
    labelVi: 'Rail Intermodal · DAP (Tàu hỏa VN–TQ–EU)',
    labelEn: 'Rail Intermodal · DAP',
    descriptionVi: 'Cước tàu hỏa SMGS, đổi khổ ray biên giới, bốc xếp ga đi và thông quan quá cảnh.',
    requiredCodes: ['RAIL_40HC', 'SMGS_FEE', 'RAIL_THC_O', 'GAUGE_CHANGE', 'RAIL_BORDER_CUS', 'CUSTOMS'],
    recommendedCodes: ['RAIL_LASHING', 'RAIL_GPS_LOCK', 'RAIL_SOC_RENT', 'TRUCK_40'],
  },
  {
    id: 'pack-rail-ddp',
    mode: 'RAIL',
    incoterm: 'DDP',
    labelVi: 'Rail Intermodal · DDP (Trọn gói ga đến kho)',
    labelEn: 'Rail Intermodal · DDP',
    descriptionVi: 'Bao trọn cả hai đầu ga, đổi khổ ray, dỡ ga đích, thuế nhập và kéo về kho.',
    requiredCodes: ['RAIL_40HC', 'SMGS_FEE', 'RAIL_THC_O', 'GAUGE_CHANGE', 'RAIL_THC_D', 'CUSTOMS', 'CUSTOMS_DUTY', 'TRUCK_40'],
    recommendedCodes: ['RAIL_EMPTY_RET', 'RAIL_GPS_LOCK', 'INSURANCE'],
  },

  // EXPRESS COURIER
  {
    id: 'pack-exp-dap',
    mode: 'EXPRESS',
    incoterm: 'DAP',
    labelVi: 'Express · DAP (DHL/FedEx/UPS)',
    labelEn: 'Express · DAP (Courier)',
    descriptionVi: 'Cước CPN theo CW/5000 kèm phụ phí nhiên liệu FSC% và kiểm tra vùng xa.',
    requiredCodes: ['EXP_PARCEL', 'EXP_FSC'],
    recommendedCodes: ['EXP_REMOTE', 'EXP_DEMAND', 'EXP_RESIDENTIAL', 'EXP_LI_BATT', 'INSURANCE'],
  },
  {
    id: 'pack-exp-ddp',
    mode: 'EXPRESS',
    incoterm: 'DDP',
    labelVi: 'Express · DDP (Bao thuế DTP)',
    labelEn: 'Express · DDP (Duties & Taxes Paid)',
    descriptionVi: 'Cước CPN trọn gói cộng phí dịch vụ trả thuế thay người nhận (DTP).',
    requiredCodes: ['EXP_PARCEL', 'EXP_FSC', 'EXP_DDP_ADV', 'CUSTOMS_DUTY'],
    recommendedCodes: ['EXP_REMOTE', 'EXP_DEMAND', 'EXP_SIGN', 'INSURANCE'],
  },

  // ROAD CROSS-BORDER
  {
    id: 'pack-road-dap',
    mode: 'ROAD',
    incoterm: 'DAP',
    labelVi: 'Road Cross-Border · DAP (Xe cửa khẩu)',
    labelEn: 'Road Cross-Border · DAP',
    descriptionVi: 'Cước xe xuyên biên giới, sang tải bãi cửa khẩu, phí bến bãi và thông quan.',
    requiredCodes: ['CBT', 'BORDER_RELOAD', 'BORDER_YARD', 'CUSTOMS'],
    recommendedCodes: ['BORDER_SHUTTLE', 'BORDER_AGENT', 'BORDER_QUARANTINE', 'BOT_TOLL'],
  },

  // BREAKBULK / PROJECT
  {
    id: 'pack-bb-fob',
    mode: 'BREAKBULK',
    incoterm: 'FOB',
    labelVi: 'Breakbulk · FOB (Hàng rời xuất)',
    labelEn: 'Breakbulk · FOB (Export)',
    descriptionVi: 'Đầy đủ stevedoring, lashing hầm tàu, tally, wharfage và thủ tục hải quan.',
    requiredCodes: ['STEVEDORING', 'BB_LASHING', 'TALLY_FEE', 'WHARFAGE', 'CUSTOMS'],
    recommendedCodes: ['MOBILE_CRANE', 'ROUTE_SURVEY', 'OOG_PERMIT', 'DRAFT_SURVEY'],
  },
  {
    id: 'pack-bb-cif',
    mode: 'BREAKBULK',
    incoterm: 'CIF',
    labelVi: 'Breakbulk · CIF (Tàu chuyến + BH)',
    labelEn: 'Breakbulk · CIF (Charter + Ins)',
    descriptionVi: 'Cước FRT + bốc xếp + chằng buộc tàu + kiểm đếm + bảo hiểm hàng dự án.',
    requiredCodes: ['BB_FREIGHT', 'STEVEDORING', 'BB_LASHING', 'WHARFAGE', 'INSURANCE', 'CUSTOMS'],
    recommendedCodes: ['HEAVY_LIFT', 'LONG_LENGTH', 'TALLY_FEE', 'HEAT_SHRINK'],
  },

  // MULTIMODAL / SEA-AIR
  {
    id: 'pack-mm-cif',
    mode: 'MULTIMODAL',
    incoterm: 'CIF',
    labelVi: 'Multimodal · Sea–Air (Biển kết hợp Bay)',
    labelEn: 'Multimodal · Sea–Air Combined',
    descriptionVi: 'Cước kết hợp Sea–Air + chuyển tải Hub + vận đơn FIATA + bảo hiểm.',
    requiredCodes: ['SEA_AIR_FRT', 'HUB_TRANSFER', 'THROUGH_BL', 'SEA_AIR_DOC', 'INSURANCE'],
    recommendedCodes: ['CUSTOMS', 'CFS', 'TRUCK_1T25'],
  },

  // WAREHOUSING & 3PL
  {
    id: 'pack-3pl-all',
    mode: 'WAREHOUSING',
    incoterm: 'ALL',
    labelVi: 'Kho bãi & Fulfillment 3PL (Trọn gói)',
    labelEn: 'Warehousing & 3PL Fulfillment Suite',
    descriptionVi: 'Bộ khung phí chuẩn cho dịch vụ lưu kho, xuất nhập, Pick & Pack và giá trị gia tăng.',
    requiredCodes: ['WH_INBOUND', 'WH_OUTBOUND', 'WH_PALLET_DAY', 'PICK_PACK'],
    recommendedCodes: ['SUB_LABEL_VN', 'BARCODE_SCAN', 'STOCK_COUNT', 'PACK_MATERIAL', 'REVERSE_LOG'],
  },

  // CUSTOMS
  {
    id: 'pack-cus-all',
    mode: 'CUSTOMS',
    incoterm: 'ALL',
    labelVi: 'Hải quan & Kiểm tra chuyên ngành',
    labelEn: 'Customs & Inspection Checklist',
    descriptionVi: 'Tờ khai VNACCS, lệ phí Nhà nước và các chứng từ kiểm dịch/hun trùng thường gặp.',
    requiredCodes: ['CUSTOMS', 'STATE_FEE'],
    recommendedCodes: ['EDI_FEE', 'INSPECTION_RED', 'PHYTOSANITARY', 'FUMIGATION', 'QUALITY_CHECK', 'CO_E'],
  },
];
