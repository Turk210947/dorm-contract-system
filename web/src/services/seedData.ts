import type {
  AuditLogRecord,
  ContractRecord,
  DormSettings,
  RoomRecord,
  TestPurgeLogRecord,
} from '../types/contract';

export function getIsoDateOffset(daysFromToday: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + daysFromToday);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getIsoTimestampOffset(daysFromToday: number, hourUtc = 6, minUtc = 30): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + daysFromToday);
  d.setUTCHours(hourUtc, minUtc, 0, 0);
  return d.toISOString();
}

export function buildSampleIdCardDataUrl(
  fullName: string,
  nationalIdFormatted: string,
  roomNumber: string,
): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="400" viewBox="0 0 640 400">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#e8f3ee"/>
      <stop offset="100%" stop-color="#f7f4ec"/>
    </linearGradient>
  </defs>
  <rect width="640" height="400" rx="18" fill="url(#bg)" stroke="#1b5e4a" stroke-width="4"/>
  <rect x="0" y="0" width="640" height="68" rx="16" fill="#154d3d"/>
  <rect x="0" y="48" width="640" height="20" fill="#154d3d"/>
  <text x="32" y="34" font-family="Noto Sans Thai, Sarabun, sans-serif" font-size="22" font-weight="700" fill="#ffffff">บัตรประจำตัวประชาชนจำลอง (SAMPLE ID CARD)</text>
  <text x="32" y="56" font-family="Noto Sans Thai, Sarabun, sans-serif" font-size="13" fill="#cfe9de">สำหรับทดสอบระบบ IS 662110063 เท่านั้น — ห้ามใช้เป็นเอกสารทางราชการ</text>
  <rect x="34" y="102" width="142" height="176" rx="8" fill="#dce6e2" stroke="#8fa69d" stroke-width="2"/>
  <circle cx="105" cy="166" r="34" fill="#90a59d"/>
  <path d="M54 260 C54 218, 156 218, 156 260 Z" fill="#90a59d"/>
  <text x="105" y="299" text-anchor="middle" font-family="sans-serif" font-size="12" fill="#475569">รูปถ่ายจำลอง</text>
  <text x="206" y="122" font-family="Noto Sans Thai, Sarabun, sans-serif" font-size="14" fill="#4a5568">เลขประจำตัวประชาชน (ทดสอบ Mod-11)</text>
  <text x="206" y="156" font-family="monospace" font-size="28" font-weight="700" fill="#132230">${nationalIdFormatted}</text>
  <text x="206" y="198" font-family="Noto Sans Thai, Sarabun, sans-serif" font-size="14" fill="#4a5568">ชื่อ-นามสกุลผู้เช่า</text>
  <text x="206" y="230" font-family="Noto Sans Thai, Sarabun, sans-serif" font-size="24" font-weight="700" fill="#132230">${fullName}</text>
  <text x="206" y="268" font-family="Noto Sans Thai, Sarabun, sans-serif" font-size="14" fill="#4a5568">ห้องพักที่ยื่นคำขอ: ห้อง ${roomNumber} • หอพักบ้านพุทธรักษา เชียงใหม่</text>
  <rect x="32" y="324" width="576" height="46" rx="8" fill="#fff3cd" stroke="#d9a441" stroke-width="1.5"/>
  <text x="320" y="352" text-anchor="middle" font-family="Noto Sans Thai, Sarabun, sans-serif" font-size="16" font-weight="700" fill="#7a4f08">SAMPLE / สำหรับทดสอบระบบ IS 662110063 เท่านั้น</text>
  <g transform="translate(320 200) rotate(-18)">
    <text x="0" y="0" text-anchor="middle" font-family="sans-serif" font-size="40" font-weight="700" fill="rgba(180,35,60,0.16)">SAMPLE TEST ONLY</text>
  </g>
</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export function buildSampleSignatureDataUrl(label: string, color = '#132a42'): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="360" height="120" viewBox="0 0 360 120">
  <rect width="360" height="120" fill="#ffffff"/>
  <path d="M28 82 C44 26, 68 24, 62 78 C58 96, 86 42, 102 68 C110 80, 126 52, 146 66 C166 78, 178 48, 206 60 C230 70, 268 48, 326 62" fill="none" stroke="${color}" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M46 92 C122 86, 212 82, 314 84" fill="none" stroke="${color}" stroke-width="1.6" stroke-linecap="round" opacity="0.65"/>
  <text x="340" y="109" text-anchor="end" font-family="Sarabun, sans-serif" font-size="11" fill="#64748b">${label}</text>
</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export interface DemoDatabaseState {
  dorm: DormSettings;
  rooms: RoomRecord[];
  contracts: ContractRecord[];
  idCards: Record<string, { mime_type: string; data_url: string }>;
  auditLogs: AuditLogRecord[];
  purgeLogs: TestPurgeLogRecord[];
  nextContractSeq: number;
}

export function createSeedState(): DemoDatabaseState {
  const nowIso = new Date().toISOString();

  const dorm: DormSettings = {
    dorm_name: 'หอพักบ้านพุทธรักษา เชียงใหม่',
    dorm_address: '168/9 หมู่ 2 ถ.สุเทพ ต.สุเทพ อ.เมืองเชียงใหม่ จ.เชียงใหม่ 50200',
    landlord_name: 'นางสาวพุทธรักษา ศิริวัฒน์',
    landlord_title: 'เจ้าของหอพัก / ผู้มีอำนาจลงนาม',
    landlord_phone: '081-234-5678',
    payment_due_day: 5,
    default_water_rate: 18,
    default_electric_rate: 7,
    dorm_rules: [
      '1. ห้ามส่งเสียงดังรบกวนผู้เช่าห้องอื่นหลังเวลา 22.00 น.',
      '2. ห้ามเลี้ยงสัตว์ทุกชนิดภายในห้องพักและบริเวณอาคาร',
      '3. ห้ามสูบบุหรี่หรือใช้สารเสพติดภายในห้องพักและพื้นที่ส่วนกลาง',
      '4. ผู้เช่าต้องดูแลรักษาทรัพย์สินและเครื่องใช้ไฟฟ้าภายในห้องพักให้อยู่ในสภาพเรียบร้อย',
      '5. กรณีชำระค่าเช่าเกินกำหนดวันที่ 5 ของเดือน คิดค่าปรับวันละ 100 บาท',
      '6. การแจ้งย้ายออกต้องแจ้งล่วงหน้าอย่างน้อย 30 วันก่อนครบกำหนดสัญญา',
    ].join('\n'),
    updated_at: nowIso,
  };

  // Exact room definitions mirrored from gas/Setup.gs (single source of truth).
  const rooms: RoomRecord[] = [
    {
      room_number: '101',
      floor: 1,
      room_type: 'Standard พัดลม',
      monthly_rent: 3200,
      security_deposit: 3200,
      advance_rent: 3200,
      water_rate: 18,
      electric_rate: 7,
      status: 'available',
    },
    {
      room_number: '102',
      floor: 1,
      room_type: 'Standard แอร์',
      monthly_rent: 3900,
      security_deposit: 3900,
      advance_rent: 3900,
      water_rate: 18,
      electric_rate: 7,
      status: 'available',
    },
    {
      room_number: '201',
      floor: 2,
      room_type: 'Standard แอร์',
      monthly_rent: 4200,
      security_deposit: 4200,
      advance_rent: 4200,
      water_rate: 18,
      electric_rate: 7,
      status: 'available',
    },
    {
      room_number: '202',
      floor: 2,
      room_type: 'Deluxe แอร์',
      monthly_rent: 4800,
      security_deposit: 4800,
      advance_rent: 4800,
      water_rate: 18,
      electric_rate: 7,
      status: 'available',
    },
    {
      room_number: '203',
      floor: 2,
      room_type: 'Standard แอร์',
      monthly_rent: 4200,
      security_deposit: 4200,
      advance_rent: 4200,
      water_rate: 18,
      electric_rate: 7,
      status: 'occupied',
    },
    {
      room_number: '301',
      floor: 3,
      room_type: 'Deluxe แอร์',
      monthly_rent: 5000,
      security_deposit: 5000,
      advance_rent: 5000,
      water_rate: 18,
      electric_rate: 7,
      status: 'available',
    },
    {
      room_number: '302',
      floor: 3,
      room_type: 'Suite แอร์ + เฟอร์ฯ',
      monthly_rent: 5800,
      security_deposit: 5800,
      advance_rent: 5800,
      water_rate: 18,
      electric_rate: 7,
      status: 'available',
    },
    {
      room_number: '303',
      floor: 3,
      room_type: 'Deluxe แอร์',
      monthly_rent: 5000,
      security_deposit: 5000,
      advance_rent: 5000,
      water_rate: 18,
      electric_rate: 7,
      status: 'maintenance',
    },
  ];

  const c1Created = getIsoTimestampOffset(-2, 4, 15);
  const c2Created = getIsoTimestampOffset(-5, 7, 20);
  const c2TenantSigned = getIsoTimestampOffset(-4, 9, 45);
  const c3Created = getIsoTimestampOffset(-342, 3, 10);
  const c3TenantSigned = getIsoTimestampOffset(-341, 6, 5);
  const c3LandlordSigned = getIsoTimestampOffset(-341, 8, 30);
  const c4Created = getIsoTimestampOffset(-185, 5, 0);
  const c4TenantSigned = getIsoTimestampOffset(-184, 7, 15);
  const c4LandlordSigned = getIsoTimestampOffset(-184, 10, 0);

  const sigTenant203 = buildSampleSignatureDataUrl('ลายมือชื่อจำลอง: ธนพล สุขเจริญ', '#183652');
  const sigTenant301 = buildSampleSignatureDataUrl('ลายมือชื่อจำลอง: ชนิดาภา รัตนากร', '#1f3a52');
  const sigTenant303 = buildSampleSignatureDataUrl('ลายมือชื่อจำลอง: กิตติศักดิ์ พงษ์ไพศาล', '#132a42');
  const sigLandlord = buildSampleSignatureDataUrl('ลายมือชื่อจำลอง: พุทธรักษา ศิริวัฒน์', '#154d3d');

  // All four national IDs pass the genuine Thai MOI mod-11 checksum.
  const contracts: ContractRecord[] = [
    {
      contract_id: 'CNT-2569-001',
      contract_token: 'demo-token-201',
      status: 'pending_tenant_sign',
      is_test_data: true,
      pdpa_consent: true,
      pdpa_consent_at: c1Created,
      line_user_id: 'U_DEMO_TENANT_201',
      prefix: 'นางสาว',
      full_name: 'สุภาพร ศรีวัฒนา',
      national_id: '1509901234569',
      national_id_masked: '1-XXXX-XXXXX-56-9',
      phone: '089-456-7890',
      email: 'supaporn.demo@example.com',
      registered_address: '88/12 หมู่ 4 ตำบลช้างเผือก อำเภอเมืองเชียงใหม่ จังหวัดเชียงใหม่ 50300',
      emergency_name: 'นายสมชาย ศรีวัฒนา (บิดา)',
      emergency_phone: '081-987-6543',
      room_number: '201',
      room_type: 'Standard แอร์',
      floor: 2,
      monthly_rent: 4200,
      security_deposit: 4200,
      advance_rent: 4200,
      water_rate: 18,
      electric_rate: 7,
      lease_months: 12,
      start_date: getIsoDateOffset(5),
      end_date: getIsoDateOffset(369),
      id_card_drive_file_id: 'PRIV-ID-2569-001',
      has_id_card_image: true,
      tenant_signature_base64: '',
      tenant_signed_at: '',
      landlord_name: dorm.landlord_name,
      landlord_signature_base64: '',
      landlord_signed_at: '',
      pdf_drive_file_id: '',
      integrity_hash: '',
      created_at: c1Created,
      updated_at: c1Created,
    },
    {
      contract_id: 'CNT-2569-002',
      contract_token: 'demo-token-203',
      status: 'pending_admin_sign',
      is_test_data: true,
      pdpa_consent: true,
      pdpa_consent_at: c2Created,
      line_user_id: 'U_DEMO_TENANT_203',
      prefix: 'นาย',
      full_name: 'ธนพล สุขเจริญ',
      national_id: '1509900246814',
      national_id_masked: '1-XXXX-XXXXX-81-4',
      phone: '086-321-4455',
      email: 'thanapol.demo@example.com',
      registered_address: '45 ถนนนิมมานเหมินท์ ตำบลสุเทพ อำเภอเมืองเชียงใหม่ จังหวัดเชียงใหม่ 50200',
      emergency_name: 'นางมาลี สุขเจริญ (มารดา)',
      emergency_phone: '085-112-3344',
      room_number: '203',
      room_type: 'Standard แอร์',
      floor: 2,
      monthly_rent: 4200,
      security_deposit: 4200,
      advance_rent: 4200,
      water_rate: 18,
      electric_rate: 7,
      lease_months: 6,
      start_date: getIsoDateOffset(2),
      end_date: getIsoDateOffset(183),
      id_card_drive_file_id: 'PRIV-ID-2569-002',
      has_id_card_image: true,
      tenant_signature_base64: sigTenant203,
      tenant_signed_at: c2TenantSigned,
      landlord_name: dorm.landlord_name,
      landlord_signature_base64: '',
      landlord_signed_at: '',
      pdf_drive_file_id: '',
      integrity_hash: '',
      created_at: c2Created,
      updated_at: c2TenantSigned,
    },
    {
      contract_id: 'CNT-2569-003',
      contract_token: 'demo-token-301',
      status: 'completed',
      is_test_data: false,
      pdpa_consent: true,
      pdpa_consent_at: c3Created,
      line_user_id: 'U_DEMO_TENANT_301',
      prefix: 'นางสาว',
      full_name: 'ชนิดาภา รัตนากร',
      national_id: '1100700357910',
      national_id_masked: '1-XXXX-XXXXX-91-0',
      phone: '092-555-0192',
      email: 'chanidapa.demo@example.com',
      registered_address: '19/3 ซอยอารีย์ 2 แขวงพญาไท เขตพญาไท กรุงเทพมหานคร 10400',
      emergency_name: 'นายวีระ รัตนากร (พี่ชาย)',
      emergency_phone: '089-100-2233',
      room_number: '301',
      room_type: 'Deluxe แอร์',
      floor: 3,
      monthly_rent: 5000,
      security_deposit: 5000,
      advance_rent: 5000,
      water_rate: 18,
      electric_rate: 7,
      lease_months: 12,
      start_date: getIsoDateOffset(-341),
      end_date: getIsoDateOffset(24),
      id_card_drive_file_id: 'PRIV-ID-2569-003',
      has_id_card_image: true,
      tenant_signature_base64: sigTenant301,
      tenant_signed_at: c3TenantSigned,
      landlord_name: dorm.landlord_name,
      landlord_signature_base64: sigLandlord,
      landlord_signed_at: c3LandlordSigned,
      pdf_drive_file_id: 'PRIV-PDF-2569-003',
      integrity_hash: 'A8F3D9E24C7B1056E92A44D81B6F0C3E7A91D5B2F804C6E19D3A7B5C2F08E41A',
      created_at: c3Created,
      updated_at: c3LandlordSigned,
    },
    {
      contract_id: 'CNT-2569-004',
      contract_token: 'demo-token-303',
      status: 'completed',
      is_test_data: true,
      pdpa_consent: true,
      pdpa_consent_at: c4Created,
      line_user_id: 'U_DEMO_TENANT_303',
      prefix: 'นาย',
      full_name: 'กิตติศักดิ์ พงษ์ไพศาล',
      national_id: '1500100192835',
      national_id_masked: '1-XXXX-XXXXX-83-5',
      phone: '095-678-1122',
      email: 'kittisak.demo@example.com',
      registered_address: '210 หมู่ 2 ตำบลแม่เหียะ อำเภอเมืองเชียงใหม่ จังหวัดเชียงใหม่ 50100',
      emergency_name: 'นางสาวพิมพ์ชนก พงษ์ไพศาล (น้องสาว)',
      emergency_phone: '091-234-9988',
      room_number: '303',
      room_type: 'Deluxe แอร์',
      floor: 3,
      monthly_rent: 5000,
      security_deposit: 5000,
      advance_rent: 5000,
      water_rate: 18,
      electric_rate: 7,
      lease_months: 12,
      start_date: getIsoDateOffset(-184),
      end_date: getIsoDateOffset(180),
      id_card_drive_file_id: 'PRIV-ID-2569-004',
      has_id_card_image: true,
      tenant_signature_base64: sigTenant303,
      tenant_signed_at: c4TenantSigned,
      landlord_name: dorm.landlord_name,
      landlord_signature_base64: sigLandlord,
      landlord_signed_at: c4LandlordSigned,
      pdf_drive_file_id: 'PRIV-PDF-2569-004',
      integrity_hash: '5C9E1B7A2D4F8063C1A95E2B7D40F8E6A3C51B9D2E7F4A6C8B0D3E5F7A9C1B2D',
      created_at: c4Created,
      updated_at: c4LandlordSigned,
    },
  ];

  const idCards: Record<string, { mime_type: string; data_url: string }> = {
    'PRIV-ID-2569-001': {
      mime_type: 'image/svg+xml',
      data_url: buildSampleIdCardDataUrl('นางสาวสุภาพร ศรีวัฒนา', '1-5099-01234-56-9', '201'),
    },
    'PRIV-ID-2569-002': {
      mime_type: 'image/svg+xml',
      data_url: buildSampleIdCardDataUrl('นายธนพล สุขเจริญ', '1-5099-00246-81-4', '203'),
    },
    'PRIV-ID-2569-003': {
      mime_type: 'image/svg+xml',
      data_url: buildSampleIdCardDataUrl('นางสาวชนิดาภา รัตนากร', '1-1007-00357-91-0', '301'),
    },
    'PRIV-ID-2569-004': {
      mime_type: 'image/svg+xml',
      data_url: buildSampleIdCardDataUrl('นายกิตติศักดิ์ พงษ์ไพศาล', '1-5001-00192-83-5', '303'),
    },
  };

  const auditLogs: AuditLogRecord[] = [
    {
      log_id: 'LOG-0001',
      timestamp: c1Created,
      actor_role: 'botnoi',
      actor_id: 'U_DEMO_TENANT_201',
      action: 'CREATE_CONTRACT_CHATBOT',
      contract_id: 'CNT-2569-001',
      details: 'สร้างสัญญาเช่าห้อง 201 จากแชทบอท (ยินยอม PDPA แล้ว)',
    },
    {
      log_id: 'LOG-0002',
      timestamp: c2Created,
      actor_role: 'botnoi',
      actor_id: 'U_DEMO_TENANT_203',
      action: 'CREATE_CONTRACT_CHATBOT',
      contract_id: 'CNT-2569-002',
      details: 'สร้างสัญญาเช่าห้อง 203 จากแชทบอท (ยินยอม PDPA แล้ว)',
    },
    {
      log_id: 'LOG-0003',
      timestamp: c2TenantSigned,
      actor_role: 'tenant',
      actor_id: 'U_DEMO_TENANT_203',
      action: 'TENANT_SIGNED',
      contract_id: 'CNT-2569-002',
      details: 'ผู้เช่าตรวจสอบและลงลายมือชื่ออิเล็กทรอนิกส์แล้ว รอผู้ให้เช่าลงนาม',
    },
    {
      log_id: 'LOG-0004',
      timestamp: c3LandlordSigned,
      actor_role: 'admin',
      actor_id: 'admin',
      action: 'LANDLORD_COUNTER_SIGNED',
      contract_id: 'CNT-2569-003',
      details: 'ผู้ให้เช่าลงนามเสร็จสมบูรณ์ ห้อง 301 พร้อมสร้าง SHA-256 Integrity Hash',
    },
    {
      log_id: 'LOG-0005',
      timestamp: c4LandlordSigned,
      actor_role: 'admin',
      actor_id: 'admin',
      action: 'LANDLORD_COUNTER_SIGNED',
      contract_id: 'CNT-2569-004',
      details: 'ผู้ให้เช่าลงนามเสร็จสมบูรณ์ ห้อง 303 พร้อมสร้าง SHA-256 Integrity Hash',
    },
  ];

  const purgeLogs: TestPurgeLogRecord[] = [
    {
      purge_id: 'PRG-2569-001',
      purged_at: getIsoTimestampOffset(-30, 10, 0),
      actor_id: 'system',
      contracts_deleted: 2,
      drive_files_deleted: 2,
      reason: 'รอบล้างข้อมูลทดสอบเบื้องต้นครบกำหนด 30 วันตามนโยบาย PDPA (ตัวอย่าง)',
    },
  ];

  return {
    dorm,
    rooms,
    contracts,
    idCards,
    auditLogs,
    purgeLogs,
    nextContractSeq: 5,
  };
}
