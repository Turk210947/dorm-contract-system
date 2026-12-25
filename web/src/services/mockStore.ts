import type {
  AuditLogRecord,
  BotnoiCreateContractInput,
  BotnoiCreateContractResult,
  ContractRecord,
  DormSettings,
  IdCardImagePayload,
  RoomRecord,
  TestPurgeLogRecord,
} from '../types/contract';
import { ApiError } from './gasApi';
import {
  buildSampleIdCardDataUrl,
  createSeedState,
  type DemoDatabaseState,
} from './seedData';
import {
  computeContractIntegrityHash,
  formatNationalId,
  maskNationalId,
  validateThaiNationalId,
} from '../utils/pdpa';
import { calculateLeaseEndDate } from '../utils/date';

const DB_STORAGE_KEY = 'dorm_contract_demo_db_v1';
const SESSION_STORAGE_KEY = 'dorm_contract_admin_session_v1';

// Salted SHA-256 digest of demo credentials (never stored as plaintext secret).
const ADMIN_AUTH_SALT = 'IS662110063_DEMO_ADMIN';
const ADMIN_EXPECTED_USERNAME = 'admin';
const ADMIN_EXPECTED_HASH = 'edeba78a091ba8dccad6bd025bc3a44637a449a12623388bf727f1cdcaa34f61';
const SESSION_TTL_MS = 8 * 60 * 60 * 1000;

export interface AdminSession {
  sessionToken: string;
  adminName: string;
  expiresAt: string;
}

const memoryFallback = new Map<string, string>();

function readStorage(key: string): string | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage.getItem(key);
    }
  } catch {
    // Fallback below
  }
  return memoryFallback.get(key) ?? null;
}

function writeStorage(key: string, value: string): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(key, value);
      return;
    }
  } catch {
    // Fallback below
  }
  memoryFallback.set(key, value);
}

function removeStorage(key: string): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(key);
      return;
    }
  } catch {
    // Fallback below
  }
  memoryFallback.delete(key);
}

/** Pure JS SHA-256 fallback so hashing works uniformly in jsdom and non-HTTPS contexts. */
function sha256HexFallback(message: string): string {
  const bytes = new TextEncoder().encode(message);
  const K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ];
  const rotr = (n: number, x: number) => (x >>> n) | (x << (32 - n));

  const bitLen = bytes.length * 8;
  const padLen = ((bytes.length + 9 + 63) & ~63);
  const buf = new Uint8Array(padLen);
  buf.set(bytes);
  buf[bytes.length] = 0x80;
  const view = new DataView(buf.buffer);
  view.setUint32(padLen - 4, bitLen >>> 0, false);
  view.setUint32(padLen - 8, Math.floor(bitLen / 0x100000000), false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);
  for (let i = 0; i < padLen; i += 64) {
    for (let j = 0; j < 16; j++) w[j] = view.getUint32(i + j * 4, false);
    for (let j = 16; j < 64; j++) {
      const s0 = rotr(7, w[j - 15]) ^ rotr(18, w[j - 15]) ^ (w[j - 15] >>> 3);
      const s1 = rotr(17, w[j - 2]) ^ rotr(19, w[j - 2]) ^ (w[j - 2] >>> 10);
      w[j] = (w[j - 16] + s0 + w[j - 7] + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let j = 0; j < 64; j++) {
      const S1 = rotr(6, e) ^ rotr(11, e) ^ rotr(25, e);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K[j] + w[j]) >>> 0;
      const S0 = rotr(2, a) ^ rotr(13, a) ^ rotr(22, a);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((v) => v.toString(16).padStart(8, '0'))
    .join('');
}

async function sha256Hex(message: string): Promise<string> {
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const data = new TextEncoder().encode(message);
      const digest = await crypto.subtle.digest('SHA-256', data);
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    }
  } catch {
    // Fallback below
  }
  return sha256HexFallback(message);
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

const validateNationalIdInternal = validateThaiNationalId;
const maskNationalIdInternal = maskNationalId;
const formatNationalIdInternal = formatNationalId;

function calculateEndDateInternal(startDateIso: string, leaseMonths: number): string {
  try {
    return calculateLeaseEndDate(startDateIso, leaseMonths);
  } catch {
    throw new ApiError('รูปแบบวันเริ่มสัญญาไม่ถูกต้อง (ต้องเป็น YYYY-MM-DD)', 400);
  }
}

function randomToken(len = 24): string {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let out = '';
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    const arr = new Uint8Array(len);
    crypto.getRandomValues(arr);
    for (let i = 0; i < len; i++) {
      out += chars[arr[i] % chars.length];
    }
    return out;
  }
  for (let i = 0; i < len; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

function stripNationalId(contract: ContractRecord): ContractRecord {
  const sanitized: ContractRecord = {
    ...contract,
    national_id_masked:
      contract.national_id_masked ||
      (contract.national_id ? maskNationalIdInternal(contract.national_id) : 'X-XXXX-XXXXX-XX-X'),
  };
  delete sanitized.national_id;
  return sanitized;
}

function loadDb(): DemoDatabaseState {
  const raw = readStorage(DB_STORAGE_KEY);
  if (raw) {
    try {
      return JSON.parse(raw) as DemoDatabaseState;
    } catch {
      // Seed fresh if corrupted
    }
  }
  const seeded = createSeedState();
  writeStorage(DB_STORAGE_KEY, JSON.stringify(seeded));
  return seeded;
}

function saveDb(db: DemoDatabaseState): void {
  writeStorage(DB_STORAGE_KEY, JSON.stringify(db));
}

function appendLog(
  db: DemoDatabaseState,
  entry: Omit<AuditLogRecord, 'log_id' | 'timestamp'>,
): void {
  const seq = String(db.auditLogs.length + 1).padStart(4, '0');
  db.auditLogs.unshift({
    log_id: `LOG-${seq}`,
    timestamp: new Date().toISOString(),
    ...entry,
  });
}

function getStoredSession(): AdminSession | null {
  const raw = readStorage(SESSION_STORAGE_KEY);
  if (!raw) return null;
  try {
    const session = JSON.parse(raw) as AdminSession;
    if (!session.sessionToken || !session.expiresAt) return null;
    if (new Date(session.expiresAt).getTime() <= Date.now()) {
      removeStorage(SESSION_STORAGE_KEY);
      return null;
    }
    return session;
  } catch {
    removeStorage(SESSION_STORAGE_KEY);
    return null;
  }
}

export function saveAdminSession(session: AdminSession): void {
  writeStorage(SESSION_STORAGE_KEY, JSON.stringify(session));
}

export function clearAdminSession(): void {
  removeStorage(SESSION_STORAGE_KEY);
}

export function getAdminSessionSync(): AdminSession | null {
  return getStoredSession();
}

function requireDemoAdmin(): AdminSession {
  const session = getStoredSession();
  if (!session) {
    throw new ApiError('Unauthorized: กรุณาเข้าสู่ระบบผู้ดูแลหอพัก', 401);
  }
  return session;
}

async function computeIntegrityHashInternal(contract: ContractRecord): Promise<string> {
  return computeContractIntegrityHash({
    contract_id: contract.contract_id,
    room_number: contract.room_number,
    monthly_rent: contract.monthly_rent,
    start_date: contract.start_date,
    end_date: contract.end_date,
    tenant_signed_at: contract.tenant_signed_at,
    landlord_signed_at: contract.landlord_signed_at,
    tenant_sig_prefix: (contract.tenant_signature_base64 || '').slice(0, 64),
    landlord_sig_prefix: (contract.landlord_signature_base64 || '').slice(0, 64),
  });
}

export const mockStore = {
  async listAvailableRooms(): Promise<RoomRecord[]> {
    const db = loadDb();
    return db.rooms
      .filter((r) => r.status === 'available')
      .map((r) => ({ ...r }));
  },

  async getDormSettingsPublic(): Promise<DormSettings> {
    const db = loadDb();
    return { ...db.dorm };
  },

  async createContractFromChatbot(
    input: BotnoiCreateContractInput,
  ): Promise<BotnoiCreateContractResult> {
    if (!input.pdpa_consent) {
      throw new ApiError('ผู้เช่าต้องให้ความยินยอมตามนโยบาย PDPA ก่อนส่งข้อมูล', 400);
    }

    const cleanId = (input.national_id || '').replace(/\D/g, '');
    if (!validateNationalIdInternal(cleanId)) {
      throw new ApiError('เลขบัตรประจำตัวประชาชนไม่ถูกต้องตามหลักตรวจสอบ Mod-11', 400);
    }

    const db = loadDb();
    const room = db.rooms.find((r) => r.room_number === input.room_number);
    if (!room) {
      throw new ApiError(`ไม่พบข้อมูลห้องพัก ${input.room_number}`, 404);
    }

    const leaseMonths = Number(input.lease_months) || 12;
    const endDate = calculateEndDateInternal(input.start_date, leaseMonths);
    const seqStr = String(db.nextContractSeq++).padStart(3, '0');
    const contractId = `CNT-2569-${seqStr}`;
    const token = `tok-${randomToken(20)}`;
    const nowIso = new Date().toISOString();
    const idFileId = `PRIV-ID-2569-${seqStr}`;

    let idCardDataUrl = input.id_card_base64 || input.id_card_image_url || '';
    let idCardMime = 'image/png';
    if (idCardDataUrl.startsWith('data:')) {
      const m = idCardDataUrl.match(/^data:([^;,]+)/);
      if (m) idCardMime = m[1];
    } else {
      idCardMime = 'image/svg+xml';
      idCardDataUrl = buildSampleIdCardDataUrl(
        `${input.prefix}${input.full_name}`,
        formatNationalIdInternal(cleanId),
        room.room_number,
      );
    }

    db.idCards[idFileId] = {
      mime_type: idCardMime,
      data_url: idCardDataUrl,
    };

    const record: ContractRecord = {
      contract_id: contractId,
      contract_token: token,
      status: 'pending_tenant_sign',
      is_test_data: input.is_test_data ?? true,
      pdpa_consent: true,
      pdpa_consent_at: nowIso,
      line_user_id: input.line_user_id || 'U_SIMULATOR_USER',
      prefix: input.prefix || '',
      full_name: input.full_name.trim(),
      national_id: cleanId,
      national_id_masked: maskNationalIdInternal(cleanId),
      phone: input.phone.trim(),
      email: (input.email || '-').trim(),
      registered_address: input.registered_address.trim(),
      emergency_name: input.emergency_name.trim(),
      emergency_phone: input.emergency_phone.trim(),
      room_number: room.room_number,
      room_type: room.room_type,
      floor: room.floor,
      monthly_rent: room.monthly_rent,
      security_deposit: room.security_deposit,
      advance_rent: room.advance_rent,
      water_rate: room.water_rate,
      electric_rate: room.electric_rate,
      lease_months: leaseMonths,
      start_date: input.start_date,
      end_date: endDate,
      id_card_drive_file_id: idFileId,
      has_id_card_image: true,
      tenant_signature_base64: '',
      tenant_signed_at: '',
      landlord_name: db.dorm.landlord_name,
      landlord_signature_base64: '',
      landlord_signed_at: '',
      pdf_drive_file_id: '',
      integrity_hash: '',
      created_at: nowIso,
      updated_at: nowIso,
    };

    db.contracts.unshift(record);
    appendLog(db, {
      actor_role: 'botnoi',
      actor_id: record.line_user_id,
      action: 'CREATE_CONTRACT_CHATBOT',
      contract_id: contractId,
      details: `สร้างร่างสัญญาเช่าห้อง ${room.room_number} จากแชทบอท (ยินยอม PDPA และเก็บบัตร ปชช. ใน Private Vault)`,
    });
    saveDb(db);

    const baseUrl =
      typeof window !== 'undefined' && window.location
        ? `${window.location.origin}${window.location.pathname}`
        : '';
    const contractUrl = `${baseUrl}#/contract/${token}`;

    return {
      Result: 'Added',
      ok: true,
      contract_id: contractId,
      contract_token: token,
      contract_url: contractUrl,
      room_number: room.room_number,
      monthly_rent: room.monthly_rent,
      security_deposit: room.security_deposit,
      start_date: input.start_date,
      end_date: endDate,
      reply_text: `ระบบสร้างร่างสัญญาเช่าเลขที่ ${contractId} ห้อง ${room.room_number} เรียบร้อยแล้ว กรุณาตรวจสอบและลงนามผ่านลิงก์นี้`,
    };
  },

  async getContractByToken(
    token: string,
  ): Promise<{ contract: ContractRecord; dorm: DormSettings }> {
    const db = loadDb();
    const contract = db.contracts.find((c) => c.contract_token === token);
    if (!contract) {
      throw new ApiError('ไม่พบสัญญาเช่าจากลิงก์ที่ระบุ หรือลิงก์หมดอายุแล้ว', 404);
    }
    if (contract.status === 'purged') {
      throw new ApiError('สัญญาเช่าฉบับนี้ถูกลบข้อมูลตามนโยบาย PDPA แล้ว', 410);
    }
    return { contract: { ...contract }, dorm: { ...db.dorm } };
  },

  async submitTenantSignature(params: {
    token: string;
    signatureBase64: string;
    acceptedTerms: boolean;
  }): Promise<ContractRecord> {
    if (!params.acceptedTerms) {
      throw new ApiError('กรุณาติ๊กยืนยันการตรวจสอบข้อความในสัญญาก่อนลงนาม', 400);
    }
    if (!params.signatureBase64 || !params.signatureBase64.startsWith('data:image/')) {
      throw new ApiError('กรุณาลงลายมือชื่อให้ชัดเจนก่อนกดยืนยัน', 400);
    }

    const db = loadDb();
    const contract = db.contracts.find((c) => c.contract_token === params.token);
    if (!contract) {
      throw new ApiError('ไม่พบสัญญาเช่าที่ต้องการลงนาม', 404);
    }
    if (contract.status !== 'pending_tenant_sign') {
      throw new ApiError('สัญญาฉบับนี้ไม่อยู่ในสถานะรอผู้เช่าลงนาม', 409);
    }

    const nowIso = new Date().toISOString();
    contract.tenant_signature_base64 = params.signatureBase64;
    contract.tenant_signed_at = nowIso;
    contract.status = 'pending_admin_sign';
    contract.revision_note = undefined;
    contract.updated_at = nowIso;

    appendLog(db, {
      actor_role: 'tenant',
      actor_id: contract.line_user_id || contract.contract_id,
      action: 'TENANT_SIGNED',
      contract_id: contract.contract_id,
      details: `ผู้เช่าลงนามสัญญาเช่าห้อง ${contract.room_number} และยินยอมผูกพันตามข้อตกลง`,
    });
    saveDb(db);
    return { ...contract };
  },

  async adminLogin(username: string, password: string): Promise<AdminSession> {
    const cleanUser = username.trim();
    const candidateHash = await sha256Hex(`${ADMIN_AUTH_SALT}:${cleanUser}:${password}`);
    if (
      !constantTimeEqual(cleanUser, ADMIN_EXPECTED_USERNAME) ||
      !constantTimeEqual(candidateHash, ADMIN_EXPECTED_HASH)
    ) {
      throw new ApiError('ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง', 401);
    }

    const session: AdminSession = {
      sessionToken: `demo-sess-${randomToken(28)}`,
      adminName: 'ผู้ดูแลหอพักบ้านพุทธรักษา',
      expiresAt: new Date(Date.now() + SESSION_TTL_MS).toISOString(),
    };
    saveAdminSession(session);

    const db = loadDb();
    appendLog(db, {
      actor_role: 'admin',
      actor_id: cleanUser,
      action: 'ADMIN_LOGIN',
      contract_id: '-',
      details: 'ผู้ดูแลหอพักเข้าสู่ระบบสำเร็จ',
    });
    saveDb(db);

    return session;
  },

  async adminLogout(): Promise<void> {
    clearAdminSession();
  },

  getAdminSession(): AdminSession | null {
    return getStoredSession();
  },

  async listContractsAdmin(): Promise<ContractRecord[]> {
    requireDemoAdmin();
    const db = loadDb();
    // Strictly omit raw national_id from admin contract listings (PDPA).
    return db.contracts.map(stripNationalId);
  },

  async getContractDetailAdmin(
    contractId: string,
  ): Promise<{ contract: ContractRecord; dorm: DormSettings }> {
    requireDemoAdmin();
    const db = loadDb();
    const contract = db.contracts.find((c) => c.contract_id === contractId);
    if (!contract) {
      throw new ApiError(`ไม่พบสัญญาเลขที่ ${contractId}`, 404);
    }
    return { contract: stripNationalId(contract), dorm: { ...db.dorm } };
  },

  async getIdCardImageAdmin(contractId: string): Promise<IdCardImagePayload> {
    const session = requireDemoAdmin();
    const db = loadDb();
    const contract = db.contracts.find((c) => c.contract_id === contractId);
    if (!contract) {
      throw new ApiError(`ไม่พบสัญญาเลขที่ ${contractId}`, 404);
    }
    const file = db.idCards[contract.id_card_drive_file_id];
    if (!file) {
      throw new ApiError('ไม่พบไฟล์รูปถ่ายบัตรประชาชนในพื้นที่จัดเก็บส่วนตัว', 404);
    }
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const recentView = db.auditLogs.find(
      (log) =>
        log.action === 'VIEW_ID_CARD' &&
        log.contract_id === contract.contract_id &&
        log.actor_id === session.adminName,
    );
    const isDuplicateRapidView =
      recentView && nowMs - new Date(recentView.timestamp).getTime() < 1500;
    if (!isDuplicateRapidView) {
      appendLog(db, {
        actor_role: 'admin',
        actor_id: session.adminName,
        action: 'VIEW_ID_CARD',
        contract_id: contract.contract_id,
        details: `ผู้ดูแลเปิดดูสำเนาบัตรประชาชนของห้อง ${contract.room_number} (File ID: ${contract.id_card_drive_file_id})`,
      });
      saveDb(db);
    }

    return {
      contract_id: contract.contract_id,
      mime_type: file.mime_type,
      data_url: file.data_url,
      retrieved_at: nowIso,
      retrieved_by: session.adminName,
    };
  },

  async submitLandlordSignatureAdmin(params: {
    contractId: string;
    landlordName: string;
    signatureBase64: string;
  }): Promise<ContractRecord> {
    const session = requireDemoAdmin();
    if (!params.signatureBase64 || !params.signatureBase64.startsWith('data:image/')) {
      throw new ApiError('กรุณาลงลายมือชื่อผู้ให้เช่าก่อนกดยืนยัน', 400);
    }

    const db = loadDb();
    const contract = db.contracts.find((c) => c.contract_id === params.contractId);
    if (!contract) {
      throw new ApiError(`ไม่พบสัญญาเลขที่ ${params.contractId}`, 404);
    }
    if (contract.status !== 'pending_admin_sign') {
      throw new ApiError(
        'ไม่สามารถลงนามได้ เนื่องจากผู้เช่ายังไม่ได้ลงนามหรือสัญญานี้เสร็จสมบูรณ์แล้ว',
        409,
      );
    }

    const nowIso = new Date().toISOString();
    contract.landlord_name = params.landlordName.trim() || db.dorm.landlord_name;
    contract.landlord_signature_base64 = params.signatureBase64;
    contract.landlord_signed_at = nowIso;
    contract.integrity_hash = await computeIntegrityHashInternal(contract);
    contract.pdf_drive_file_id = `PRIV-PDF-${contract.contract_id.replace('CNT-', '')}`;
    contract.status = 'completed';
    contract.updated_at = nowIso;

    const room = db.rooms.find((r) => r.room_number === contract.room_number);
    if (room) {
      room.status = 'occupied';
    }

    appendLog(db, {
      actor_role: 'admin',
      actor_id: session.adminName,
      action: 'LANDLORD_COUNTER_SIGNED',
      contract_id: contract.contract_id,
      details: `ผู้ให้เช่า (${contract.landlord_name}) ลงนามเสร็จสมบูรณ์ ห้อง ${contract.room_number} Hash: ${contract.integrity_hash.slice(0, 12)}…`,
    });
    saveDb(db);
    return stripNationalId(contract);
  },

  async returnContractForRevisionAdmin(params: {
    contractId: string;
    reason: string;
  }): Promise<ContractRecord> {
    const session = requireDemoAdmin();
    const reason = params.reason.trim();
    if (!reason) {
      throw new ApiError('กรุณาระบุเหตุผลในการส่งกลับแก้ไขข้อมูล', 400);
    }

    const db = loadDb();
    const contract = db.contracts.find((c) => c.contract_id === params.contractId);
    if (!contract) {
      throw new ApiError(`ไม่พบสัญญาเลขที่ ${params.contractId}`, 404);
    }
    if (contract.status === 'completed' || contract.status === 'purged') {
      throw new ApiError('ไม่สามารถส่งกลับแก้ไขสัญญาที่เสร็จสมบูรณ์หรือถูกลบแล้ว', 409);
    }

    const nowIso = new Date().toISOString();
    contract.status = 'pending_tenant_sign';
    contract.revision_note = reason;
    contract.tenant_signature_base64 = '';
    contract.tenant_signed_at = '';
    contract.integrity_hash = '';
    contract.updated_at = nowIso;

    appendLog(db, {
      actor_role: 'admin',
      actor_id: session.adminName,
      action: 'RETURN_FOR_REVISION',
      contract_id: contract.contract_id,
      details: `ส่งกลับผู้เช่าตรวจสอบแก้ไข: ${reason}`,
    });
    saveDb(db);
    return stripNationalId(contract);
  },

  async listRoomsAdmin(): Promise<RoomRecord[]> {
    requireDemoAdmin();
    const db = loadDb();
    return db.rooms.map((r) => ({ ...r }));
  },

  async upsertRoomAdmin(room: RoomRecord): Promise<RoomRecord> {
    const session = requireDemoAdmin();
    const db = loadDb();
    const cleanNum = room.room_number.trim();
    if (!cleanNum) {
      throw new ApiError('กรุณาระบุเลขห้องพัก', 400);
    }
    const idx = db.rooms.findIndex((r) => r.room_number === cleanNum);
    const saved: RoomRecord = {
      ...room,
      room_number: cleanNum,
      floor: Number(room.floor) || 1,
      monthly_rent: Number(room.monthly_rent) || 0,
      security_deposit: Number(room.security_deposit) || 0,
      advance_rent: Number(room.advance_rent) || 0,
      water_rate: Number(room.water_rate) || 0,
      electric_rate: Number(room.electric_rate) || 0,
    };
    if (idx >= 0) {
      db.rooms[idx] = saved;
    } else {
      db.rooms.push(saved);
      db.rooms.sort((a, b) => a.room_number.localeCompare(b.room_number, 'th'));
    }

    appendLog(db, {
      actor_role: 'admin',
      actor_id: session.adminName,
      action: 'UPSERT_ROOM',
      contract_id: '-',
      details: `บันทึกข้อมูลห้องพัก ${saved.room_number} (${saved.monthly_rent.toLocaleString('th-TH')} บาท/เดือน, สถานะ: ${saved.status})`,
    });
    saveDb(db);
    return { ...saved };
  },

  async updateDormSettingsAdmin(settings: Partial<DormSettings>): Promise<DormSettings> {
    const session = requireDemoAdmin();
    const db = loadDb();
    db.dorm = {
      ...db.dorm,
      ...settings,
      updated_at: new Date().toISOString(),
    };
    appendLog(db, {
      actor_role: 'admin',
      actor_id: session.adminName,
      action: 'UPDATE_DORM_SETTINGS',
      contract_id: '-',
      details: `อัปเดตข้อมูลหอพัก "${db.dorm.dorm_name}"`,
    });
    saveDb(db);
    return { ...db.dorm };
  },

  async listAuditLogsAdmin(): Promise<AuditLogRecord[]> {
    requireDemoAdmin();
    const db = loadDb();
    return db.auditLogs.map((l) => ({ ...l }));
  },

  async listPurgeLogsAdmin(): Promise<TestPurgeLogRecord[]> {
    requireDemoAdmin();
    const db = loadDb();
    return db.purgeLogs.map((p) => ({ ...p }));
  },

  async purgeTestDataAdmin(params: {
    forceAllTestData: boolean;
    retentionDays?: number;
    reason: string;
  }): Promise<TestPurgeLogRecord> {
    const session = requireDemoAdmin();
    const db = loadDb();
    const retentionDays = params.retentionDays ?? 30;
    const cutoffMs = Date.now() - retentionDays * 24 * 60 * 60 * 1000;

    const remaining: ContractRecord[] = [];
    let contractsDeleted = 0;
    let driveFilesDeleted = 0;

    for (const c of db.contracts) {
      const createdMs = new Date(c.created_at).getTime();
      const shouldPurge =
        c.is_test_data && (params.forceAllTestData || (!Number.isNaN(createdMs) && createdMs <= cutoffMs));
      if (shouldPurge) {
        contractsDeleted++;
        if (c.id_card_drive_file_id && db.idCards[c.id_card_drive_file_id]) {
          delete db.idCards[c.id_card_drive_file_id];
          driveFilesDeleted++;
        }
        if (c.pdf_drive_file_id) {
          driveFilesDeleted++;
        }
      } else {
        remaining.push(c);
      }
    }

    db.contracts = remaining;
    const nowIso = new Date().toISOString();
    const purgeRecord: TestPurgeLogRecord = {
      purge_id: `PRG-2569-${String(db.purgeLogs.length + 1).padStart(3, '0')}`,
      purged_at: nowIso,
      actor_id: session.adminName,
      contracts_deleted: contractsDeleted,
      drive_files_deleted: driveFilesDeleted,
      reason: params.reason.trim() || 'ลบข้อมูลทดสอบตามนโยบาย PDPA',
    };
    db.purgeLogs.unshift(purgeRecord);
    appendLog(db, {
      actor_role: 'admin',
      actor_id: session.adminName,
      action: 'PDPA_PURGE_TEST_DATA',
      contract_id: '-',
      details: `ลบข้อมูลทดสอบ ${contractsDeleted} สัญญา และไฟล์แนบ ${driveFilesDeleted} ไฟล์ (${purgeRecord.reason})`,
    });
    saveDb(db);
    return purgeRecord;
  },

  async resetDemoData(): Promise<void> {
    const fresh = createSeedState();
    saveDb(fresh);
  },
};
