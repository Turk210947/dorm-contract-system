import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const GAS_DIR = path.resolve(__dirname, '..');

const GS_FILES = [
  'SheetsRepo.gs',
  'PdpaService.gs',
  'Auth.gs',
  'DriveService.gs',
  'Setup.gs',
  'BotnoiWebhook.gs',
  'Code.gs',
];

const SAMPLE_PNG_DATA_URL =
  'data:image/png;base64,' +
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==' +
  'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';

function makeValidThaiId(first12Digits) {
  assert.equal(first12Digits.length, 12);
  let sum = 0;
  for (let i = 0; i < 12; i += 1) {
    sum += Number(first12Digits[i]) * (13 - i);
  }
  const check = (11 - (sum % 11)) % 10;
  return first12Digits + String(check);
}

function bufferToSignedBytes(buf) {
  const out = [];
  for (let i = 0; i < buf.length; i += 1) {
    const v = buf[i];
    out.push(v > 127 ? v - 256 : v);
  }
  return out;
}

function signedBytesToBuffer(bytes) {
  return Buffer.from(bytes.map((b) => (b < 0 ? b + 256 : b)));
}

function createGasMockEnv() {
  const scriptProps = new Map();
  const sheetsMap = new Map();
  const foldersMap = new Map();
  const filesMap = new Map();
  const fetchCalls = [];
  const logs = [];
  let lockCount = 0;
  let maxLockDepth = 0;
  let lockAcquires = 0;
  let lockReleases = 0;
  let idSeq = 1;

  const nextMockId = (prefix) => `${prefix}_${idSeq++}`;

  class MockBlob {
    constructor(buffer, contentType = 'application/octet-stream', name = 'file') {
      this._buffer = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
      this._contentType = contentType;
      this._name = name;
    }
    getBytes() {
      return bufferToSignedBytes(this._buffer);
    }
    getContentType() {
      return this._contentType;
    }
    getName() {
      return this._name;
    }
    setName(name) {
      this._name = name;
      return this;
    }
    getDataAsString() {
      return this._buffer.toString('utf8');
    }
  }

  class MockFile {
    constructor(id, blob, parentId) {
      this.id = id;
      this.blob = blob;
      this.parentId = parentId;
      this.access = 'PRIVATE';
      this.permission = 'NONE';
      this.trashed = false;
      this.sharingHistory = [];
    }
    getId() {
      return this.id;
    }
    getBlob() {
      return this.blob;
    }
    setSharing(access, permission) {
      this.access = access;
      this.permission = permission;
      this.sharingHistory.push({ access, permission });
      return this;
    }
    setTrashed(flag) {
      this.trashed = Boolean(flag);
      return this;
    }
    isTrashed() {
      return this.trashed;
    }
  }

  function makeIterator(arr) {
    let idx = 0;
    return {
      hasNext: () => idx < arr.length,
      next: () => arr[idx++],
    };
  }

  class MockFolder {
    constructor(id, name, parentId = null) {
      this.id = id;
      this.name = name;
      this.parentId = parentId;
      this.access = 'PRIVATE';
      this.permission = 'NONE';
    }
    getId() {
      return this.id;
    }
    getName() {
      return this.name;
    }
    setSharing(access, permission) {
      this.access = access;
      this.permission = permission;
      return this;
    }
    getFoldersByName(name) {
      const matches = [];
      for (const f of foldersMap.values()) {
        if (f.parentId === this.id && f.name === name) matches.push(f);
      }
      return makeIterator(matches);
    }
    createFolder(name) {
      const f = new MockFolder(nextMockId('folder'), name, this.id);
      foldersMap.set(f.id, f);
      return f;
    }
    createFile(blob) {
      const file = new MockFile(nextMockId('file'), blob, this.id);
      filesMap.set(file.id, file);
      return file;
    }
  }

  class MockRange {
    constructor(sheet, row, col, numRows, numCols) {
      this.sheet = sheet;
      this.row = row;
      this.col = col;
      this.numRows = numRows;
      this.numCols = numCols;
    }
    getValues() {
      const out = [];
      for (let r = 0; r < this.numRows; r += 1) {
        const srcRow = this.sheet._rows[this.row - 1 + r] || [];
        const rowArr = [];
        for (let c = 0; c < this.numCols; c += 1) {
          const val = srcRow[this.col - 1 + c];
          rowArr.push(val === undefined ? '' : val);
        }
        out.push(rowArr);
      }
      return out;
    }
    setValues(values) {
      for (let r = 0; r < values.length; r += 1) {
        const targetR = this.row - 1 + r;
        if (!this.sheet._rows[targetR]) this.sheet._rows[targetR] = [];
        for (let c = 0; c < values[r].length; c += 1) {
          this.sheet._rows[targetR][this.col - 1 + c] = values[r][c];
        }
      }
      return this;
    }
    setNumberFormat(fmt) {
      for (let r = 0; r < this.numRows; r += 1) {
        for (let c = 0; c < this.numCols; c += 1) {
          this.sheet._formats.set(`${this.row + r}:${this.col + c}`, fmt);
        }
      }
      return this;
    }
  }

  class MockSheet {
    constructor(name) {
      this.name = name;
      this._rows = [];
      this._formats = new Map();
      this.frozenRows = 0;
    }
    getLastRow() {
      return this._rows.length;
    }
    setFrozenRows(n) {
      this.frozenRows = n;
    }
    getRange(row, col, numRows = 1, numCols = 1) {
      return new MockRange(this, row, col, numRows, numCols);
    }
    getDataRange() {
      const numRows = Math.max(this._rows.length, 1);
      const numCols = Math.max(
        ...this._rows.map((r) => (r ? r.length : 0)),
        1,
      );
      return new MockRange(this, 1, 1, this._rows.length === 0 ? 1 : numRows, numCols);
    }
    deleteRow(rowNumber) {
      this._rows.splice(rowNumber - 1, 1);
    }
  }

  const spreadsheet = {
    getId: () => 'mock-ss-001',
    getSheetByName: (name) => sheetsMap.get(name) || null,
    insertSheet: (name) => {
      const s = new MockSheet(name);
      sheetsMap.set(name, s);
      return s;
    },
  };

  const mockFetchHandler = {
    fn: (url, params) => {
      fetchCalls.push({ url, params });
      const jpegBytes = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);
      return {
        getResponseCode: () => 200,
        getBlob: () => new MockBlob(jpegBytes, 'image/jpeg', 'downloaded.jpg'),
      };
    },
  };

  const context = {
    console,
    Date,
    Math,
    JSON,
    Object,
    Array,
    String,
    Number,
    Boolean,
    RegExp,
    Error,
    parseInt,
    parseFloat,
    isNaN,
    encodeURIComponent,
    decodeURIComponent,

    Utilities: {
      DigestAlgorithm: { SHA_256: 'SHA_256' },
      Charset: { UTF_8: 'UTF_8' },
      computeDigest: (_alg, value) => {
        const hash = crypto.createHash('sha256').update(String(value), 'utf8').digest();
        return bufferToSignedBytes(hash);
      },
      computeHmacSha256Signature: (value, key) => {
        const sig = crypto.createHmac('sha256', String(key)).update(String(value), 'utf8').digest();
        return bufferToSignedBytes(sig);
      },
      base64Encode: (input) => {
        const buf = Array.isArray(input) ? signedBytesToBuffer(input) : Buffer.from(String(input), 'utf8');
        return buf.toString('base64');
      },
      base64Decode: (b64) => bufferToSignedBytes(Buffer.from(String(b64), 'base64')),
      base64EncodeWebSafe: (input) => {
        const buf = Array.isArray(input) ? signedBytesToBuffer(input) : Buffer.from(String(input), 'utf8');
        return buf.toString('base64url');
      },
      base64DecodeWebSafe: (b64url) => {
        return bufferToSignedBytes(Buffer.from(String(b64url), 'base64url'));
      },
      newBlob: (bytes, contentType, name) => {
        const buf = Array.isArray(bytes) ? signedBytesToBuffer(bytes) : Buffer.from(String(bytes), 'utf8');
        return new MockBlob(buf, contentType, name);
      },
      getUuid: () => crypto.randomUUID(),
      formatDate: (date, tz, pattern) => {
        const d = new Date(date);
        const offsetMs = tz === 'Asia/Bangkok' ? 7 * 60 * 60 * 1000 : 0;
        const shifted = new Date(d.getTime() + offsetMs);
        const yyyy = String(shifted.getUTCFullYear());
        const mm = String(shifted.getUTCMonth() + 1).padStart(2, '0');
        const dd = String(shifted.getUTCDate()).padStart(2, '0');
        if (pattern === 'yyyy') return yyyy;
        if (pattern === 'yyyy-MM-dd') return `${yyyy}-${mm}-${dd}`;
        return shifted.toISOString();
      },
    },

    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k) => (scriptProps.has(k) ? scriptProps.get(k) : null),
        setProperty: (k, v) => scriptProps.set(k, String(v)),
        getProperties: () => Object.fromEntries(scriptProps.entries()),
        deleteProperty: (k) => scriptProps.delete(k),
      }),
    },

    DriveApp: {
      Access: { PRIVATE: 'PRIVATE', ANYONE_WITH_LINK: 'ANYONE_WITH_LINK', ANYONE: 'ANYONE' },
      Permission: { NONE: 'NONE', VIEW: 'VIEW', EDIT: 'EDIT' },
      getFoldersByName: (name) => {
        const matches = [];
        for (const f of foldersMap.values()) {
          if (f.parentId === null && f.name === name) matches.push(f);
        }
        return makeIterator(matches);
      },
      createFolder: (name) => {
        const f = new MockFolder(nextMockId('folder'), name, null);
        foldersMap.set(f.id, f);
        return f;
      },
      getFolderById: (id) => {
        const f = foldersMap.get(id);
        if (!f) throw new Error(`Folder not found: ${id}`);
        return f;
      },
      getFileById: (id) => {
        const file = filesMap.get(id);
        if (!file) throw new Error(`File not found: ${id}`);
        return file;
      },
    },

    SpreadsheetApp: {
      getActiveSpreadsheet: () => spreadsheet,
      openById: () => spreadsheet,
    },

    LockService: {
      getScriptLock: () => ({
        waitLock: () => {
          lockAcquires += 1;
          lockCount += 1;
          if (lockCount > maxLockDepth) maxLockDepth = lockCount;
        },
        releaseLock: () => {
          lockReleases += 1;
          lockCount = Math.max(0, lockCount - 1);
        },
      }),
    },

    ContentService: {
      MimeType: { JSON: 'application/json' },
      createTextOutput: (text) => {
        let mime = 'text/plain';
        return {
          setMimeType(m) {
            mime = m;
            return this;
          },
          getMimeType: () => mime,
          getContent: () => String(text),
        };
      },
    },

    UrlFetchApp: {
      fetch: (url, params) => mockFetchHandler.fn(url, params),
    },

    Logger: {
      log: (msg) => logs.push(String(msg)),
    },
  };

  vm.createContext(context);
  for (const filename of GS_FILES) {
    const code = fs.readFileSync(path.join(GAS_DIR, filename), 'utf8');
    vm.runInContext(code, context, { filename });
  }

  function invokeGet(parameter = {}) {
    const out = context.doGet({ parameter });
    assert.equal(out.getMimeType(), 'application/json');
    return JSON.parse(out.getContent());
  }

  function invokePost(body, parameter = {}) {
    const out = context.doPost({
      parameter,
      postData: { contents: typeof body === 'string' ? body : JSON.stringify(body) },
    });
    assert.equal(out.getMimeType(), 'application/json');
    return JSON.parse(out.getContent());
  }

  return {
    context,
    scriptProps,
    sheetsMap,
    foldersMap,
    filesMap,
    fetchCalls,
    logs,
    mockFetchHandler,
    invokeGet,
    invokePost,
    getLockStats: () => ({ lockAcquires, lockReleases, active: lockCount, maxLockDepth }),
  };
}

test('appsscript.json manifest defines V8, Asia/Bangkok, anonymous webapp, and required scopes', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(GAS_DIR, 'appsscript.json'), 'utf8'));
  assert.equal(manifest.timeZone, 'Asia/Bangkok');
  assert.equal(manifest.runtimeVersion, 'V8');
  assert.equal(manifest.exceptionLogging, 'STACKDRIVER');
  assert.equal(manifest.webapp.executeAs, 'USER_DEPLOYING');
  assert.equal(manifest.webapp.access, 'ANYONE_ANONYMOUS');
  for (const scope of [
    'https://www.googleapis.com/auth/spreadsheets',
    'https://www.googleapis.com/auth/drive',
    'https://www.googleapis.com/auth/script.external_request',
    'https://www.googleapis.com/auth/script.scriptapp',
  ]) {
    assert.ok(manifest.oauthScopes.includes(scope), `Missing scope: ${scope}`);
  }
});

test('1. setupSystem() creates exact 5 tabs, seeds 8 rooms & DormSettings, and secures private Drive vault', () => {
  const env = createGasMockEnv();
  const summary = env.context.setupSystem();
  assert.equal(summary.ok, true);
  assert.deepEqual(Array.from(env.sheetsMap.keys()), [
    'DormSettings',
    'Rooms',
    'Contracts',
    'AuditLogs',
    'TestPurgeLog',
  ]);

  assert.deepEqual(env.sheetsMap.get('DormSettings')._rows[0], ['key', 'value', 'updated_at']);
  assert.equal(env.sheetsMap.get('Rooms')._rows.length, 9); // header + 8 rooms
  assert.equal(env.sheetsMap.get('Contracts')._rows[0].length, 35);
  assert.deepEqual(env.sheetsMap.get('AuditLogs')._rows[0], [
    'log_id', 'timestamp', 'actor_role', 'actor_id', 'action', 'contract_id', 'details',
  ]);
  assert.deepEqual(env.sheetsMap.get('TestPurgeLog')._rows[0], [
    'purge_id', 'purged_at', 'actor_id', 'contracts_deleted', 'drive_files_deleted', 'reason',
  ]);

  // Verify room numbers 101, 102, 201, 202, 203, 301, 302, 303
  const roomNumbers = env.sheetsMap.get('Rooms')._rows.slice(1).map((r) => r[0]);
  assert.deepEqual(roomNumbers, ['101', '102', '201', '202', '203', '301', '302', '303']);

  // Verify private Drive folders
  for (const folder of env.foldersMap.values()) {
    assert.equal(folder.access, 'PRIVATE');
    assert.equal(folder.permission, 'NONE');
  }

  // Verify Script Properties
  assert.equal(env.scriptProps.get('ADMIN_USERNAME'), 'admin');
  assert.ok(env.scriptProps.get('ADMIN_PASSWORD_SALT'));
  assert.ok(env.scriptProps.get('ADMIN_PASSWORD_HASH'));
  assert.ok(env.scriptProps.get('SESSION_HMAC_SECRET'));
  assert.ok(env.scriptProps.get('BOTNOI_WEBHOOK_SECRET'));
  assert.ok(env.scriptProps.get('WEB_APP_BASE_URL'));
  assert.ok(env.scriptProps.get('PRIVATE_ID_FOLDER_ID'));
  assert.ok(env.scriptProps.get('PRIVATE_PDF_FOLDER_ID'));
  assert.equal(env.scriptProps.get('LINE_CHANNEL_ACCESS_TOKEN'), '');

  // Verify idempotent second run does not duplicate rooms or rotate password hash
  const firstHash = env.scriptProps.get('ADMIN_PASSWORD_HASH');
  env.context.setupSystem();
  assert.equal(env.sheetsMap.get('Rooms')._rows.length, 9);
  assert.equal(env.scriptProps.get('ADMIN_PASSWORD_HASH'), firstHash);

  // Verify doGet health & available rooms
  const health = env.invokeGet({ action: 'health' });
  assert.equal(health.ok, true);
  assert.equal(health.service, 'DormContractGAS');
  const roomsRes = env.invokeGet({ action: 'listAvailableRooms' });
  assert.equal(roomsRes.ok, true);
  assert.equal(roomsRes.count, 6);
  assert.equal(roomsRes.data.length, 6); // 203 occupied, 303 maintenance
  assert.equal(roomsRes.rooms.length, 6);
  assert.ok(roomsRes.reply_text.includes('ห้อง 101'));
});

test('2. Botnoi webhook enforces PDPA & mod-11, uses Rooms tab pricing, saves private Drive file, returns flat JSON', () => {
  const env = createGasMockEnv();
  env.context.setupSystem();
  env.context.setWebAppBaseUrl('https://dorm.example.com/app/');
  env.context.setLineChannelAccessToken('line-token-test');

  const validId = makeValidThaiId('150990123456');

  // Missing PDPA consent -> 400
  const noConsent = env.invokePost({
    action: 'botnoiCreateContract',
    pdpa_consent: false,
    national_id: validId,
    full_name: 'สมชาย ใจดี',
    phone: '0812345678',
    registered_address: '123 เชียงใหม่',
    room_number: '201',
    lease_months: 12,
    start_date: '2027-01-01',
  });
  assert.equal(noConsent.ok, false);
  assert.equal(noConsent.Result, 'Error');
  assert.equal(noConsent.status, 400);

  // Invalid mod-11 checksum -> 400
  const badChecksum = env.invokePost({
    action: 'botnoiCreateContract',
    pdpa_consent: 'ยินยอม',
    national_id: validId.slice(0, 12) + String((Number(validId[12]) + 1) % 10),
    full_name: 'สมชาย ใจดี',
    phone: '0812345678',
    registered_address: '123 เชียงใหม่',
    room_number: '201',
    lease_months: 12,
    start_date: '2027-01-01',
  });
  assert.equal(badChecksum.ok, false);
  assert.equal(badChecksum.status, 400);

  // Repeated digits -> 400
  const repeatedId = env.invokePost({
    action: 'botnoiCreateContract',
    pdpa_consent: true,
    national_id: '1111111111111',
    full_name: 'สมชาย ใจดี',
    phone: '0812345678',
    registered_address: '123 เชียงใหม่',
    room_number: '201',
    lease_months: 12,
    start_date: '2027-01-01',
  });
  assert.equal(repeatedId.ok, false);
  assert.equal(repeatedId.status, 400);

  // Mismatched top-level webhook_secret on wrapped payload -> 401
  const badSecret = env.invokePost({
    action: 'botnoiCreateContract',
    webhook_secret: 'wrong-secret',
    payload: {
      pdpa_consent: true,
      national_id: validId,
      full_name: 'สมชาย ใจดี',
      phone: '0812345678',
      registered_address: '123 เชียงใหม่',
      room_number: '201',
      lease_months: 12,
      start_date: '2027-01-01',
    },
  });
  assert.equal(badSecret.ok, false);
  assert.equal(badSecret.status, 401);
  assert.equal(badSecret.Result, 'Error');
  assert.ok(badSecret.reply_text);

  // Occupied room 203 -> 400
  const occupied = env.invokePost({
    action: 'botnoiCreateContract',
    pdpa_consent: true,
    national_id: validId,
    full_name: 'สมชาย ใจดี',
    phone: '0812345678',
    registered_address: '123 เชียงใหม่',
    room_number: '203',
    lease_months: 12,
    start_date: '2027-01-01',
  });
  assert.equal(occupied.ok, false);
  assert.equal(occupied.status, 400);

  // Valid flat Botnoi POST payload (no action wrapper) with tampered client rent (1 THB)
  const created = env.invokePost({
    webhook_secret: env.scriptProps.get('BOTNOI_WEBHOOK_SECRET'),
    pdpa_consent: 'ยินยอม',
    line_user_id: 'U1234567890abcdef',
    prefix: 'นาย',
    full_name: 'สมชาย ใจดี',
    national_id: validId,
    phone: '0812345678',
    email: 'somchai@example.com',
    registered_address: '99 ถ.นิมมานเหมินท์ เชียงใหม่',
    emergency_name: 'สมหญิง ใจดี',
    emergency_phone: '0898765432',
    room_number: '201',
    monthly_rent: 1, // MUST be ignored — server reads Rooms tab (4200)!
    security_deposit: 1, // MUST be ignored — server reads Rooms tab (4200)!
    lease_months: 12,
    start_date: '2027-01-01',
    id_card_image_url: 'https://cdn.example.com/mock-id.jpg',
    is_test_data: true,
  });

  assert.equal(created.Result, 'Added');
  assert.equal(created.ok, true);
  assert.match(created.contract_id, /^DC-\d{4}-0001$/);
  assert.equal(created.contract_token.length, 32);
  assert.equal(created.contract_url, `https://dorm.example.com/app/#/contract/${created.contract_token}`);
  assert.equal(created.room_number, '201');
  assert.equal(created.monthly_rent, 4200);
  assert.equal(created.security_deposit, 4200);
  assert.equal(created.start_date, '2027-01-01');
  assert.equal(created.end_date, '2027-12-31');
  assert.ok(created.reply_text.includes(created.contract_url));

  // Verify Drive file was created with strictly PRIVATE sharing (never ANYONE_WITH_LINK)
  assert.equal(env.filesMap.size, 1);
  const storedFile = [...env.filesMap.values()][0];
  assert.equal(storedFile.access, 'PRIVATE');
  assert.equal(storedFile.permission, 'NONE');
  assert.equal(storedFile.parentId, env.scriptProps.get('PRIVATE_ID_FOLDER_ID'));

  // Verify LINE Content API download path sets Bearer header & stores privately
  const createdLine = env.invokePost({
    action: 'createContractFromChatbot',
    payload: {
      pdpa_consent: true,
      line_user_id: 'U_LINE_CONTENT',
      prefix: 'นางสาว',
      full_name: 'มณีรัตน์ สุขใจ',
      national_id: makeValidThaiId('110170020345'),
      phone: '0823456789',
      email: '-',
      registered_address: '10 เชียงใหม่',
      emergency_name: 'มานะ สุขใจ',
      emergency_phone: '0834567890',
      room_number: '102',
      lease_months: 6,
      start_date: '2026-08-31',
      id_card_message_id: 'MSG_98765',
      is_test_data: true,
    },
  });
  assert.equal(createdLine.Result, 'Added');
  assert.equal(createdLine.end_date, '2027-02-27');
  assert.equal(env.fetchCalls[1].url, 'https://api-data.line.me/v2/bot/message/MSG_98765/content');
  assert.equal(env.fetchCalls[1].params.headers.Authorization, 'Bearer line-token-test');

  // Verify checkContractStatus via GET (Botnoi GET API Object)
  const statusRes = env.invokeGet({
    action: 'checkContractStatus',
    line_user_id: 'U1234567890abcdef',
  });
  assert.equal(statusRes.ok, true);
  assert.equal(statusRes.found, true);
  assert.equal(statusRes.contract_id, created.contract_id);
  assert.equal(statusRes.status, 'pending_tenant_sign');
  assert.equal('national_id' in statusRes, false);

  // Verify balanced ScriptLock acquires/releases
  const lockStats = env.getLockStats();
  assert.equal(lockStats.active, 0);
  assert.ok(lockStats.lockAcquires >= 2);
  assert.equal(lockStats.lockAcquires, lockStats.lockReleases);
});

test('3 & 4. Admin endpoints reject unauthorized calls (401) and listContractsAdmin strips raw national_id', () => {
  const env = createGasMockEnv();
  env.context.setupSystem();
  const validId = makeValidThaiId('150990123456');

  env.invokePost({
    action: 'createContractFromChatbot',
    payload: {
      pdpa_consent: true,
      line_user_id: 'U_MASK_TEST',
      prefix: 'นาย',
      full_name: 'ธนากร ทดสอบ',
      national_id: validId,
      phone: '0811112222',
      email: 't@example.com',
      registered_address: '55 เชียงใหม่',
      emergency_name: 'ญาติ',
      emergency_phone: '0899998888',
      room_number: '101',
      lease_months: 6,
      start_date: '2027-01-01',
      id_card_base64: SAMPLE_PNG_DATA_URL,
      is_test_data: true,
    },
  });

  // Wrong password login -> 401
  const badLogin = env.invokePost({
    action: 'adminLogin',
    payload: { username: 'admin', password: 'WrongPassword!' },
  });
  assert.equal(badLogin.ok, false);
  assert.equal(badLogin.status, 401);

  // Every protected admin action MUST return 401 without valid sessionToken
  const adminActions = [
    'listContractsAdmin',
    'getContractDetailAdmin',
    'getIdCardImageAdmin',
    'submitLandlordSignatureAdmin',
    'returnContractForRevisionAdmin',
    'listRoomsAdmin',
    'upsertRoomAdmin',
    'updateDormSettingsAdmin',
    'listAuditLogsAdmin',
    'listPurgeLogsAdmin',
    'purgeTestDataAdmin',
  ];
  for (const act of adminActions) {
    const unauth = env.invokePost({ action: act, payload: { contractId: 'DC-2026-0001' } });
    assert.equal(unauth.ok, false, `${act} should reject missing token`);
    assert.equal(unauth.status, 401, `${act} should return 401`);

    const tampered = env.invokePost({
      action: act,
      sessionToken: 'eyJhbGciOiJub25lIn0.invalid_signature',
      payload: { contractId: 'DC-2026-0001' },
    });
    assert.equal(tampered.status, 401, `${act} should reject tampered token`);
  }

  // Valid login
  const login = env.invokePost({
    action: 'adminLogin',
    payload: { username: 'admin', password: 'Admin@662110063' },
  });
  assert.equal(login.ok, true);
  const { sessionToken } = login.data;
  assert.ok(sessionToken.includes('.'));

  // listContractsAdmin MUST omit raw national_id and mask to X-XXXX-XXXXX-XX-X
  const listRes = env.invokePost({ action: 'listContractsAdmin', sessionToken });
  assert.equal(listRes.ok, true);
  assert.equal(listRes.data.length, 1);
  const row = listRes.data[0];
  assert.equal('national_id' in row, false, 'Raw national_id must NOT be exposed in listContractsAdmin');
  assert.equal(
    row.national_id_masked,
    `${validId[0]}-XXXX-XXXXX-${validId.slice(10, 12)}-${validId[12]}`,
  );
  assert.equal(row.has_id_card_image, true);

  // Verify gasApi.ts wrapped payloads ({ room } and { settings }) work seamlessly
  const roomUpsert = env.invokePost({
    action: 'upsertRoomAdmin',
    sessionToken,
    payload: {
      room: {
        room_number: '401',
        floor: 4,
        room_type: 'Penthouse',
        monthly_rent: 8500,
        security_deposit: 8500,
        advance_rent: 8500,
        water_rate: 18,
        electric_rate: 7,
        status: 'available',
      },
    },
  });
  assert.equal(roomUpsert.ok, true);
  assert.equal(roomUpsert.data.room_number, '401');

  const settingsUpdate = env.invokePost({
    action: 'updateDormSettingsAdmin',
    sessionToken,
    payload: { settings: { payment_due_day: 7 } },
  });
  assert.equal(settingsUpdate.ok, true);
  assert.equal(settingsUpdate.data.payment_due_day, 7);

  // Rotate admin password -> old fails, new succeeds
  env.context.setAdminPassword('NewStrong@2027');
  assert.equal(
    env.invokePost({ action: 'adminLogin', payload: { username: 'admin', password: 'Admin@662110063' } }).status,
    401,
  );
  assert.equal(
    env.invokePost({ action: 'adminLogin', payload: { username: 'admin', password: 'NewStrong@2027' } }).ok,
    true,
  );
});

test('5 & 6. VIEW_ID_CARD audit logging, strict tenant-first signing, return for revision, and SHA-256 integrity hash', () => {
  const env = createGasMockEnv();
  env.context.setupSystem();
  const validId = makeValidThaiId('110070020345');

  const created = env.invokePost({
    action: 'createContractFromChatbot',
    payload: {
      pdpa_consent: true,
      line_user_id: 'U_SIGN_FLOW',
      prefix: 'นางสาว',
      full_name: 'ศิริพร ลงนาม',
      national_id: validId,
      phone: '0855556666',
      email: 'siri@example.com',
      registered_address: '88 เชียงใหม่',
      emergency_name: 'มารดา',
      emergency_phone: '0866667777',
      room_number: '301',
      lease_months: 12,
      start_date: '2027-02-01',
      id_card_base64: SAMPLE_PNG_DATA_URL,
      is_test_data: false,
    },
  });
  assert.equal(created.ok, true);

  // Public getContractByToken must hide internal id_card_drive_file_id
  const tokenRes = env.invokePost({
    action: 'getContractByToken',
    payload: { token: created.contract_token },
  });
  assert.equal(tokenRes.ok, true);
  assert.equal(tokenRes.data.contract.id_card_drive_file_id, '');
  assert.equal(tokenRes.data.contract.has_id_card_image, true);

  const { sessionToken } = env.invokePost({
    action: 'adminLogin',
    payload: { username: 'admin', password: 'Admin@662110063' },
  }).data;

  // getIdCardImageAdmin logs VIEW_ID_CARD
  const imgRes = env.invokePost({
    action: 'getIdCardImageAdmin',
    sessionToken,
    payload: { contractId: created.contract_id },
  });
  assert.equal(imgRes.ok, true);
  assert.equal(imgRes.data.mime_type, 'image/png');
  assert.ok(imgRes.data.data_url.startsWith('data:image/png;base64,'));
  assert.equal(imgRes.data.retrieved_by, 'admin');

  const logsAfterView = env.invokePost({ action: 'listAuditLogsAdmin', sessionToken }).data;
  assert.ok(logsAfterView.some((l) => l.action === 'VIEW_ID_CARD' && l.contract_id === created.contract_id));

  // Landlord MUST NOT be able to sign before tenant!
  const earlyLandlordSign = env.invokePost({
    action: 'submitLandlordSignatureAdmin',
    sessionToken,
    payload: {
      contractId: created.contract_id,
      landlordName: 'นางสาวพุทธรักษา ศิริวัฒน์',
      signatureBase64: SAMPLE_PNG_DATA_URL,
    },
  });
  assert.equal(earlyLandlordSign.ok, false);
  assert.equal(earlyLandlordSign.status, 400);

  // Tenant must accept terms
  const noTerms = env.invokePost({
    action: 'submitTenantSignature',
    payload: {
      token: created.contract_token,
      signatureBase64: SAMPLE_PNG_DATA_URL,
      acceptedTerms: false,
    },
  });
  assert.equal(noTerms.ok, false);
  assert.equal(noTerms.status, 400);

  // Tenant signs validly -> pending_admin_sign
  const tenantSigned = env.invokePost({
    action: 'submitTenantSignature',
    payload: {
      token: created.contract_token,
      signatureBase64: SAMPLE_PNG_DATA_URL,
      acceptedTerms: true,
    },
  });
  assert.equal(tenantSigned.ok, true);
  assert.equal(tenantSigned.data.status, 'pending_admin_sign');
  assert.ok(tenantSigned.data.tenant_signed_at);

  // Tenant cannot sign twice
  const doubleTenantSign = env.invokePost({
    action: 'submitTenantSignature',
    payload: {
      token: created.contract_token,
      signatureBase64: SAMPLE_PNG_DATA_URL,
      acceptedTerms: true,
    },
  });
  assert.equal(doubleTenantSign.ok, false);
  assert.equal(doubleTenantSign.status, 400);

  // Admin returns for revision -> back to pending_tenant_sign with revision_note
  const returned = env.invokePost({
    action: 'returnContractForRevisionAdmin',
    sessionToken,
    payload: { contractId: created.contract_id, reason: 'กรุณาเซ็นชื่อให้เต็มกรอบ' },
  });
  assert.equal(returned.ok, true);
  assert.equal(returned.data.status, 'pending_tenant_sign');
  assert.equal(returned.data.revision_note, 'กรุณาเซ็นชื่อให้เต็มกรอบ');
  assert.equal(returned.data.tenant_signed_at, '');

  // Tenant re-signs -> pending_admin_sign
  const tenantReSigned = env.invokePost({
    action: 'submitTenantSignature',
    payload: {
      token: created.contract_token,
      signatureBase64: SAMPLE_PNG_DATA_URL,
      acceptedTerms: true,
    },
  });
  assert.equal(tenantReSigned.data.status, 'pending_admin_sign');
  assert.equal(tenantReSigned.data.revision_note, '');

  // Landlord counter-signs -> completed + SHA-256 integrity_hash matching web/src/utils/pdpa.ts
  const completed = env.invokePost({
    action: 'submitLandlordSignatureAdmin',
    sessionToken,
    payload: {
      contractId: created.contract_id,
      landlordName: 'นางสาวพุทธรักษา ศิริวัฒน์',
      signatureBase64: SAMPLE_PNG_DATA_URL,
    },
  });
  assert.equal(completed.ok, true);
  assert.equal(completed.data.status, 'completed');
  assert.ok(completed.data.landlord_signed_at);
  assert.match(completed.data.integrity_hash, /^[A-F0-9]{64}$/);

  const expectedCanonical = [
    completed.data.contract_id,
    completed.data.room_number,
    String(completed.data.monthly_rent),
    completed.data.start_date,
    completed.data.end_date,
    completed.data.tenant_signed_at,
    completed.data.landlord_signed_at,
    SAMPLE_PNG_DATA_URL.slice(0, 64),
    SAMPLE_PNG_DATA_URL.slice(0, 64),
  ].join('|');
  const expectedHash = crypto.createHash('sha256').update(expectedCanonical).digest('hex').toUpperCase();
  assert.equal(completed.data.integrity_hash, expectedHash);
});

test('7. purgeTestDataAdmin trashes private Drive files, deletes only matching test rows, preserves real rows, and logs proof', () => {
  const env = createGasMockEnv();
  env.context.setupSystem();
  const validId = makeValidThaiId('150990123456');

  const createOne = (lineUserId, room, isTest) =>
    env.invokePost({
      action: 'createContractFromChatbot',
      payload: {
        pdpa_consent: true,
        line_user_id: lineUserId,
        prefix: 'นาย',
        full_name: `ผู้เช่า ${lineUserId}`,
        national_id: validId,
        phone: '0812345678',
        email: '-',
        registered_address: '10 เชียงใหม่',
        emergency_name: 'ผู้ติดต่อ',
        emergency_phone: '0898765432',
        room_number: room,
        lease_months: 6,
        start_date: '2027-01-01',
        id_card_base64: SAMPLE_PNG_DATA_URL,
        is_test_data: isTest,
      },
    });

  const oldTest = createOne('TEST_OLD', '101', true);
  const recentTest = createOne('TEST_RECENT', '102', true);
  const realContract = createOne('REAL_TENANT', '201', false);

  // Backdate TEST_OLD and REAL_TENANT by 40 days directly in the Contracts sheet
  const contractsSheet = env.sheetsMap.get('Contracts');
  const headers = contractsSheet._rows[0];
  const idCol = headers.indexOf('contract_id');
  const createdCol = headers.indexOf('created_at');
  const fileCol = headers.indexOf('id_card_drive_file_id');
  const fortyDaysAgoIso = new Date(Date.now() - 40 * 24 * 60 * 60 * 1000).toISOString();

  let oldTestFileId = '';
  let recentTestFileId = '';
  let realFileId = '';
  for (let r = 1; r < contractsSheet._rows.length; r += 1) {
    const cid = contractsSheet._rows[r][idCol];
    if (cid === oldTest.contract_id) {
      contractsSheet._rows[r][createdCol] = fortyDaysAgoIso;
      oldTestFileId = contractsSheet._rows[r][fileCol];
    } else if (cid === recentTest.contract_id) {
      recentTestFileId = contractsSheet._rows[r][fileCol];
    } else if (cid === realContract.contract_id) {
      contractsSheet._rows[r][createdCol] = fortyDaysAgoIso;
      realFileId = contractsSheet._rows[r][fileCol];
    }
  }

  const { sessionToken } = env.invokePost({
    action: 'adminLogin',
    payload: { username: 'admin', password: 'Admin@662110063' },
  }).data;

  // Step 1: 30-day retention purge (must delete ONLY TEST_OLD)
  const purge30 = env.invokePost({
    action: 'purgeTestDataAdmin',
    sessionToken,
    payload: { forceAllTestData: false, retentionDays: 30, reason: 'Retention check 30d' },
  });
  assert.equal(purge30.ok, true);
  assert.equal(purge30.data.contracts_deleted, 1);
  assert.equal(purge30.data.drive_files_deleted, 1);
  assert.equal(env.filesMap.get(oldTestFileId).isTrashed(), true);
  assert.equal(env.filesMap.get(recentTestFileId).isTrashed(), false);
  assert.equal(env.filesMap.get(realFileId).isTrashed(), false);

  // Attempting to read trashed private ID file yields 410
  assert.throws(() => env.context.getPrivateIdCardBase64(oldTestFileId), (err) => err.status === 410);

  // Step 2: forceAllTestData (must delete TEST_RECENT, STILL preserve REAL_TENANT)
  const purgeAll = env.invokePost({
    action: 'purgeTestDataAdmin',
    sessionToken,
    payload: { forceAllTestData: true, reason: 'End of IS evaluation' },
  });
  assert.equal(purgeAll.ok, true);
  assert.equal(purgeAll.data.contracts_deleted, 1);
  assert.equal(purgeAll.data.drive_files_deleted, 1);
  assert.equal(env.filesMap.get(recentTestFileId).isTrashed(), true);
  assert.equal(env.filesMap.get(realFileId).isTrashed(), false);

  const remaining = env.invokePost({ action: 'listContractsAdmin', sessionToken }).data;
  assert.equal(remaining.length, 1);
  assert.equal(remaining[0].contract_id, realContract.contract_id);

  // Verify TestPurgeLog has 2 records
  const purgeLogs = env.invokePost({ action: 'listPurgeLogsAdmin', sessionToken }).data;
  assert.equal(purgeLogs.length, 2);
});

test('8. Botnoi v6.46.0: loose-JSON parsing, null/placeholder cleanup, turn-boundary slicing, customer_id + p_image_url, ?gas= URL, PDPA decline reject, and fmt=json', () => {
  const env = createGasMockEnv();
  env.context.setupSystem();
  env.context.setLineChannelAccessToken('line-token-v646');

  const id1 = makeValidThaiId('150990123456');
  const id2 = makeValidThaiId('110070012345');

  // (a) Default WEB_APP_BASE_URL is now GitHub Pages URL; ?gas= omitted when GAS_WEB_APP_URL unset
  const resNoGasUrl = env.invokePost({
    action: 'botnoiCreateContract',
    pdpa_consent: 'ยินยอม',
    customer_id: 'CUST_V646_01',
    prefix: 'นาย',
    full_name: 'เอกชัย ทดสอบ',
    national_id: id1,
    phone: '0811111111',
    email: 'null',
    registered_address: '12 ต.สุเทพ อ.เมืองเชียงใหม่',
    emergency_name: 'มารดา',
    emergency_phone: '0822222222',
    room_number: '101',
    lease_months: 6,
    start_date: '2570-01-01', // Buddhist Era 2570 -> 2027-01-01
    p_image_url: '<<last_image_url>>', // unreplaced placeholder must clean to ''
    last_image_url: 'undefined', // literal undefined must clean to ''
    is_test_data: true,
  }, { fmt: 'json' });
  assert.equal(resNoGasUrl.ok, true);
  assert.equal(resNoGasUrl.Result, 'Added');
  assert.equal(resNoGasUrl.start_date, '2027-01-01');
  assert.equal(resNoGasUrl.end_date, '2027-06-30');
  assert.equal('line_payload' in resNoGasUrl, false);
  assert.equal('response_type' in resNoGasUrl, false);
  assert.equal(
    resNoGasUrl.contract_url,
    `https://turk210947.github.io/dorm-contract-system/#/contract/${resNoGasUrl.contract_token}`,
  );

  // (e) Set GAS_WEB_APP_URL -> signing URL includes ?gas=<encoded> before #/contract/
  const gasExecUrl = 'https://script.google.com/macros/s/AKfycbTestDeploy/exec';
  env.context.setGasWebAppUrl(gasExecUrl);

  // (a) + (b) + (c) + (d): Raw multiline/quoted contract_history as LAST key (broken strict JSON)
  // Contains an earlier completed contract DC-2026-0001 for room 101, followed by a second
  // contract for room 202 with different name/ID/phone/date/image URL.
  const rawLooseBody =
    '{' +
    '"action":"botnoiCreateContract",' +
    '"customer_id":"CUST_BOTNOI_99",' +
    '"p_image_url":"<<p_image_url>>",' +
    '"last_image_url":"null",' +
    '"pdpa_consent":"NULL",' +
    '"national_id":"none",' +
    '"room_number":"<<room>>",' +
    '"is_test_data":true,' +
    '"contract_history":"User: ยินยอม\n' +
    'สร้างร่างสัญญาเช่าเรียบร้อยแล้ว\n' +
    'เลขที่สัญญา: DC-2026-0001\n' +
    'ห้องพัก: 101\n' +
    'ค่าเช่า: 3200 บาท/เดือน\n' +
    'ชื่อ-นามสกุล: ผู้เช่าคนเก่า\n' +
    `เลขบัตรประชาชน: ${id1}\n` +
    'เบอร์โทร: 0811111111\n' +
    'รูปบัตร: https://cdn.example.com/old-card.png\n' +
    'User: ต้องการทำสัญญาห้อง "202" ครับ\n' +
    'ความยินยอม PDPA: ยินยอม\n' +
    'คำนำหน้า: นางสาว\n' +
    'ชื่อ-นามสกุล: กานดา ใหม่เอี่ยม\n' +
    `เลขบัตรประชาชน: ${id2}\n` +
    'เบอร์โทร: 0894445555\n' +
    'อีเมล: kanda@example.com\n' +
    'ที่อยู่ตามทะเบียนบ้าน: 88/8 ถ.นิมมานเหมินท์ "ซอย 9" เชียงใหม่\n' +
    'ผู้ติดต่อฉุกเฉิน: สมพร ใหม่เอี่ยม\n' +
    'เบอร์ฉุกเฉิน: 0867778888\n' +
    'ห้องพัก: 202\n' +
    'ระยะเวลาเช่า: 12 เดือน\n' +
    'วันเริ่มสัญญา: 2570-02-01\n' +
    'รูปบัตร: https://cdn.example.com/new-card-202.png"' +
    '}';

  // Confirm strict JSON.parse indeed rejects this raw multiline/quoted payload
  assert.throws(() => JSON.parse(rawLooseBody));

  const looseRes = env.invokePost(rawLooseBody, { fmt: 'json' });
  assert.equal(looseRes.ok, true);
  assert.equal(looseRes.Result, 'Added');
  assert.equal(looseRes.contract_id, 'DC-2026-0002');
  assert.equal(looseRes.room_number, '202');
  assert.equal(looseRes.monthly_rent, 4800);
  assert.equal(looseRes.start_date, '2027-02-01');
  assert.equal(looseRes.end_date, '2028-01-31');
  assert.equal(
    looseRes.contract_url,
    `https://turk210947.github.io/dorm-contract-system/?gas=${encodeURIComponent(gasExecUrl)}#/contract/${looseRes.contract_token}`,
  );
  assert.equal('line_payload' in looseRes, false);

  // Verify customer_id & extracted fields saved accurately (never leaked old DC-2026-0001 fields)
  const storedContracts = env.context.listContractsRaw_();
  const c2 = storedContracts.find((c) => c.contract_id === 'DC-2026-0002');
  assert.equal(c2.line_user_id, 'CUST_BOTNOI_99');
  assert.equal(c2.full_name, 'กานดา ใหม่เอี่ยม');
  assert.equal(c2.national_id, id2);
  assert.equal(c2.phone, '0894445555');
  assert.equal(c2.room_number, '202');
  assert.equal(c2.email, 'kanda@example.com');
  assert.ok(env.fetchCalls.some((call) => call.url === 'https://cdn.example.com/new-card-202.png'));

  // (f) Direct p_image_url & customer_id + natural user turns extraction
  const beforeDeclineCount = storedContracts.length;
  const declineHistory = [
    'User: ยินยอม',
    'สร้างร่างสัญญาเช่าเรียบร้อยแล้ว',
    'เลขที่สัญญา: DC-2026-0002',
    'User: ขอเริ่มทำสัญญาใหม่',
    'User: ยินยอม',
    'User: เปลี่ยนใจแล้ว ไม่ยินยอมครับ',
    `User: ${id2}`,
    'User: 0894445555',
    'User: ห้อง 301',
  ].join('\n');
  const declinedRes = env.invokePost({
    action: 'botnoiCreateContract',
    customer_id: 'CUST_DECLINE',
    p_image_url: 'https://cdn.example.com/should-not-upload.png',
    contract_history: declineHistory,
  }, { fmt: 'json' });
  assert.equal(declinedRes.ok, false);
  assert.equal(declinedRes.Result, 'Error');
  assert.equal(declinedRes.status, 400);
  // Zero write guarantee
  assert.equal(env.context.listContractsRaw_().length, beforeDeclineCount);

  // Verify checkContractStatus accepts customer_id + &fmt=json
  const statusByCust = env.invokeGet({
    action: 'checkContractStatus',
    customer_id: 'CUST_BOTNOI_99',
    fmt: 'json',
  });
  assert.equal(statusByCust.ok, true);
  assert.equal(statusByCust.found, true);
  assert.equal(statusByCust.contract_id, 'DC-2026-0002');
  assert.equal('line_payload' in statusByCust, false);

  // Verify cleanBotnoiParam_ handles edge values directly
  assert.equal(env.context.cleanBotnoiParam_('null'), '');
  assert.equal(env.context.cleanBotnoiParam_('NULL'), '');
  assert.equal(env.context.cleanBotnoiParam_('undefined'), '');
  assert.equal(env.context.cleanBotnoiParam_('None'), '');
  assert.equal(env.context.cleanBotnoiParam_('<<last_image_url>>'), '');
  assert.equal(env.context.cleanBotnoiParam_('  ห้อง 201  '), 'ห้อง 201');
});

test('9. Botnoi v6.46.0 Type:JSON contract_history: parses JSON message arrays and loose-JSON quoted arrays without false-positive bot PDPA prompt decline', () => {
  const env = createGasMockEnv();
  env.context.setupSystem();
  env.context.setLineChannelAccessToken('line-token-v646-json');

  const idA = makeValidThaiId('110070012345');
  const idB = makeValidThaiId('150990123456');

  // Sub-case A: contract_history arrives as a parsed JSON array of message objects
  const historyArrayA = [
    { role: 'assistant', content: 'ขอความยินยอม PDPA: ท่านยินยอมหรือไม่ยินยอมครับ?' },
    { role: 'user', content: 'ยินยอม' },
    {
      role: 'assistant',
      content: [
        'สรุปข้อมูลทั้งหมด:',
        'ความยินยอม PDPA: ยินยอม',
        'คำนำหน้า: นาย',
        'ชื่อ-นามสกุล: ทดสอบ ระบบบอท',
        `เลขบัตรประชาชน: ${idA}`,
        'เบอร์โทร: 0812345678',
        'อีเมล: test-is662110063@example.com',
        'ที่อยู่ตามทะเบียนบ้าน: 168/9 หมู่ 2 ต.สุเทพ อ.เมืองเชียงใหม่ 50200',
        'ผู้ติดต่อฉุกเฉิน: สมชาย ทดสอบ',
        'เบอร์ฉุกเฉิน: 0898765432',
        'ห้องพัก: 201',
        'ระยะเวลาเช่า: 12',
        'วันเริ่มสัญญา: 2027-01-01',
        'รูปบัตร: https://bn-sme-production-ap-southeast-1.s3.amazonaws.com/test/id.png',
      ].join('\n'),
    },
    { role: 'user', content: 'ยืนยันข้อมูล' },
  ];

  const resA = env.invokePost({
    action: 'botnoiCreateContract',
    customer_id: 'CUST_JSON_A',
    p_image_url: '<<p_image_url>>',
    last_image_url: '',
    is_test_data: true,
    contract_history: historyArrayA,
  }, { fmt: 'json' });
  assert.equal(resA.ok, true);
  assert.equal(resA.Result, 'Added');
  assert.equal(resA.room_number, '201');
  assert.equal(resA.monthly_rent, 4200);
  assert.equal(resA.start_date, '2027-01-01');
  assert.equal(resA.end_date, '2027-12-31');

  // Sub-case B: Raw loose-JSON body where Botnoi substitutes unescaped JSON array inside quotes
  const historyArrayB = [
    { role: 'assistant', content: 'ท่านยินยอมหรือไม่ยินยอมครับ?' },
    { role: 'user', content: 'ยินยอม' },
    {
      role: 'assistant',
      content:
        'ความยินยอม PDPA: ยินยอม\n' +
        'คำนำหน้า: นางสาว\n' +
        'ชื่อ-นามสกุล: มาลี เจสัน\n' +
        `เลขบัตรประชาชน: ${idB}\n` +
        'เบอร์โทร: 0823456789\n' +
        'อีเมล: malee@example.com\n' +
        'ที่อยู่ตามทะเบียนบ้าน: 99 ถ.ห้วยแก้ว เชียงใหม่ 50200\n' +
        'ผู้ติดต่อฉุกเฉิน: สมหญิง เจสัน\n' +
        'เบอร์ฉุกเฉิน: 0834567890\n' +
        'ห้องพัก: 202\n' +
        'ระยะเวลาเช่า: 6\n' +
        'วันเริ่มสัญญา: 2027-03-01\n' +
        'รูปบัตร: https://bn-sme-production-ap-southeast-1.s3.amazonaws.com/test/id2.png',
    },
    { role: 'user', content: 'ยืนยันข้อมูล' },
  ];

  // Unescaped quotes & JSON array inside quoted value (fails strict JSON.parse!)
  const rawQuotedArrayBody =
    '{"action":"botnoiCreateContract","customer_id":"CUST_JSON_B","is_test_data":true,"contract_history":"' +
    JSON.stringify(historyArrayB) +
    '"}';
  assert.throws(() => JSON.parse(rawQuotedArrayBody));

  const resB = env.invokePost(rawQuotedArrayBody, { fmt: 'json' });
  assert.equal(resB.ok, true);
  assert.equal(resB.Result, 'Added');
  assert.equal(resB.room_number, '202');
  assert.equal(resB.monthly_rent, 4800);
  assert.equal(resB.start_date, '2027-03-01');
  assert.equal(resB.end_date, '2027-08-31');

  // Sub-case C: Coerced "[object Object],[object Object]" string must reject cleanly with 400 PDPA error
  const coercedRes = env.invokePost({
    action: 'botnoiCreateContract',
    customer_id: 'CUST_COERCED',
    is_test_data: true,
    contract_history: '[object Object],[object Object],[object Object]',
  }, { fmt: 'json' });
  assert.equal(coercedRes.ok, false);
  assert.equal(coercedRes.status, 400);
  assert.match(coercedRes.message, /pdpa_consent/i);
});

test('10. extractSlotsFromContractHistory_ strips Markdown bold (**) and backticks from labeled summary lines', () => {
  const env = createGasMockEnv();
  const id = makeValidThaiId('110070012345');
  const history = [
    { role: 'user', content: 'ยินยอม' },
    {
      role: 'assistant',
      content: [
        '- **ความยินยอม PDPA:** ยินยอม',
        '- **คำนำหน้า**: `นาย`',
        '- **ชื่อ-นามสกุล:** ทดสอบ ระบบบอท',
        `- **เลขบัตรประชาชน:** \`${id}\``,
        '- **เบอร์โทร:** 0812345678',
        '- **อีเมล:** test-md@example.com',
        '- **ที่อยู่ตามทะเบียนบ้าน**: 168/9 หมู่ 2 ต.สุเทพ อ.เมืองเชียงใหม่ 50200',
        '- **ผู้ติดต่อฉุกเฉิน:** สมชาย ทดสอบ',
        '- **เบอร์ฉุกเฉิน:** 0898765432',
        '- **ห้องพัก:** 201',
        '- **ระยะเวลาเช่า:** 12 เดือน',
        '- **วันเริ่มสัญญา:** `2027-01-01`',
      ].join('\n'),
    },
    { role: 'user', content: 'ยืนยันข้อมูล' },
  ];

  const extracted = env.context.extractSlotsFromContractHistory_(history);
  assert.equal(extracted.pdpa_consent, 'ยินยอม');
  assert.equal(extracted.prefix, 'นาย');
  assert.equal(extracted.full_name, 'ทดสอบ ระบบบอท');
  assert.equal(extracted.national_id, id);
  assert.equal(extracted.phone, '0812345678');
  assert.equal(extracted.email, 'test-md@example.com');
  assert.equal(extracted.registered_address, '168/9 หมู่ 2 ต.สุเทพ อ.เมืองเชียงใหม่ 50200');
  assert.equal(extracted.emergency_name, 'สมชาย ทดสอบ');
  assert.equal(extracted.emergency_phone, '0898765432');
  assert.equal(extracted.room_number, '201');
  assert.equal(extracted.lease_months, '12');
  assert.equal(extracted.start_date, '2027-01-01');
});

test('11. extractSlotsFromContractHistory_ extracts comma-separated Thai prose without colons and standalone prefix/emergency turns', () => {
  const env = createGasMockEnv();
  const id = makeValidThaiId('110070012345');

  // (a) Comma-separated Thai prose without colons (live Botnoi Test mode after image upload)
  const proseHistory = [
    { role: 'assistant', content: 'กรุณาแจ้งข้อมูลผู้เช่าและรูปบัตรประชาชน' },
    {
      role: 'user',
      content:
        'ยินยอมครับ ข้อมูลผู้เช่าทั้งหมด: คำนำหน้า นาย, ชื่อ-นามสกุล ทดสอบ ระบบบอท, ' +
        `เลขบัตรประชาชน ${id}, เบอร์โทร 0812345678, อีเมล test-is662110063@example.com, ` +
        'ที่อยู่ตามทะเบียนบ้าน 168/9 หมู่ 2 ต.สุเทพ อ.เมืองเชียงใหม่ 50200, ' +
        'ผู้ติดต่อฉุกเฉิน สมชาย ทดสอบ เบอร์ 0898765432, เลือกห้อง 201, ' +
        'ระยะเวลาเช่า 12 เดือน, วันเริ่มสัญญา 2027-01-01',
    },
  ];
  const fromProse = env.context.extractSlotsFromContractHistory_(proseHistory);
  assert.equal(fromProse.pdpa_consent, 'ยินยอม');
  assert.equal(fromProse.prefix, 'นาย');
  assert.equal(fromProse.full_name, 'ทดสอบ ระบบบอท');
  assert.equal(fromProse.national_id, id);
  assert.equal(fromProse.phone, '0812345678');
  assert.equal(fromProse.email, 'test-is662110063@example.com');
  assert.equal(fromProse.registered_address, '168/9 หมู่ 2 ต.สุเทพ อ.เมืองเชียงใหม่ 50200');
  assert.equal(fromProse.emergency_name, 'สมชาย ทดสอบ');
  assert.equal(fromProse.emergency_phone, '0898765432');
  assert.equal(fromProse.room_number, '201');
  assert.equal(fromProse.lease_months, '12');
  assert.equal(fromProse.start_date, '2027-01-01');

  // (b) Standalone prefix turns (นาย / นาง / นางสาว) and "Name / 0xxxxxxxxx" emergency contact turn
  const standaloneHistory = [
    { role: 'user', content: 'ยินยอม' },
    { role: 'assistant', content: 'เลือกคำนำหน้าชื่อ' },
    { role: 'user', content: 'นาย' },
    { role: 'assistant', content: 'กรุณาระบุชื่อผู้ติดต่อฉุกเฉินและเบอร์โทร' },
    { role: 'user', content: 'สมชาย ทดสอบ / 0898765432' },
  ];
  const fromStandalone = env.context.extractSlotsFromContractHistory_(standaloneHistory);
  assert.equal(fromStandalone.prefix, 'นาย');
  assert.equal(fromStandalone.emergency_name, 'สมชาย ทดสอบ');
  assert.equal(fromStandalone.emergency_phone, '0898765432');

  const standaloneMrs = env.context.extractSlotsFromContractHistory_([
    { role: 'user', content: 'นาง' },
  ]);
  assert.equal(standaloneMrs.prefix, 'นาง');

  const standaloneMs = env.context.extractSlotsFromContractHistory_([
    { role: 'user', content: 'นางสาว' },
  ]);
  assert.equal(standaloneMs.prefix, 'นางสาว');
});

test('12. botnoiCreateContract persists prefix, full_name, address, and emergency contact from Type:JSON comma-separated prose after image upload', () => {
  const env = createGasMockEnv();
  env.context.setupSystem();
  const id = makeValidThaiId('110070012345');

  const history = [
    { role: 'assistant', content: 'ขอความยินยอม PDPA: ท่านยินยอมหรือไม่ยินยอมครับ?' },
    { role: 'user', content: 'ยินยอม' },
    { role: 'assistant', content: 'กรุณาอัปโหลดรูปบัตรประชาชนและยืนยันข้อมูล' },
    {
      role: 'user',
      content:
        'ยินยอมครับ ข้อมูลผู้เช่าทั้งหมด: คำนำหน้า นาย, ชื่อ-นามสกุล ทดสอบ ระบบบอท, ' +
        `เลขบัตรประชาชน ${id}, เบอร์โทร 0812345678, อีเมล test-is662110063@example.com, ` +
        'ที่อยู่ตามทะเบียนบ้าน 168/9 หมู่ 2 ต.สุเทพ อ.เมืองเชียงใหม่ 50200, ' +
        'ผู้ติดต่อฉุกเฉิน สมชาย ทดสอบ เบอร์ 0898765432, เลือกห้อง 201, ' +
        'ระยะเวลาเช่า 12 เดือน, วันเริ่มสัญญา 2027-01-01',
    },
    {
      role: 'assistant',
      content: [
        '- **ความยินยอม PDPA:** ยินยอม',
        `- **เลขบัตรประชาชน:** \`${id}\``,
        '- **ห้องพัก:** 201',
        '- **ระยะเวลาเช่า:** 12 เดือน',
        '- **วันเริ่มสัญญา:** `2027-01-01`',
      ].join('\n'),
    },
    { role: 'user', content: 'ยืนยันข้อมูล' },
  ];

  const res = env.invokePost({
    action: 'botnoiCreateContract',
    customer_id: 'CUST_LIVE_PROSE',
    p_image_url: 'https://bn-sme-production-ap-southeast-1.s3.amazonaws.com/test/midflow-id.png',
    is_test_data: true,
    contract_history: history,
  }, { fmt: 'json' });

  assert.equal(res.ok, true);
  assert.equal(res.Result, 'Added');
  assert.equal(res.room_number, '201');
  assert.equal(res.monthly_rent, 4200);

  const saved = env.context.listContractsRaw_().find((c) => c.contract_id === res.contract_id);
  assert.ok(saved);
  assert.equal(saved.prefix, 'นาย');
  assert.equal(saved.full_name, 'ทดสอบ ระบบบอท');
  assert.equal(saved.registered_address, '168/9 หมู่ 2 ต.สุเทพ อ.เมืองเชียงใหม่ 50200');
  assert.equal(saved.emergency_name, 'สมชาย ทดสอบ');
  assert.equal(saved.emergency_phone, '0898765432');
  assert.equal(saved.national_id, id);
  assert.equal(saved.phone, '0812345678');
  assert.equal(saved.email, 'test-is662110063@example.com');
});
