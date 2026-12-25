/**
 * SheetsRepo.gs
 * Centralized repository layer for the 5 Google Sheets tabs:
 * DormSettings, Rooms, Contracts, AuditLogs, TestPurgeLog
 */

var SHEET_NAMES = {
  DORM_SETTINGS: 'DormSettings',
  ROOMS: 'Rooms',
  CONTRACTS: 'Contracts',
  AUDIT_LOGS: 'AuditLogs',
  TEST_PURGE_LOG: 'TestPurgeLog'
};

var DORM_SETTINGS_HEADERS = ['key', 'value', 'updated_at'];

var ROOM_HEADERS = [
  'room_number',
  'floor',
  'room_type',
  'monthly_rent',
  'security_deposit',
  'advance_rent',
  'water_rate',
  'electric_rate',
  'status'
];

var CONTRACT_HEADERS = [
  'contract_id',
  'contract_token',
  'status',
  'is_test_data',
  'pdpa_consent',
  'pdpa_consent_at',
  'line_user_id',
  'prefix',
  'full_name',
  'national_id',
  'phone',
  'email',
  'registered_address',
  'emergency_name',
  'emergency_phone',
  'room_number',
  'monthly_rent',
  'security_deposit',
  'advance_rent',
  'water_rate',
  'electric_rate',
  'lease_months',
  'start_date',
  'end_date',
  'id_card_drive_file_id',
  'tenant_signature_base64',
  'tenant_signed_at',
  'landlord_name',
  'landlord_signature_base64',
  'landlord_signed_at',
  'pdf_drive_file_id',
  'integrity_hash',
  'revision_note',
  'created_at',
  'updated_at'
];

var AUDIT_LOG_HEADERS = [
  'log_id',
  'timestamp',
  'actor_role',
  'actor_id',
  'action',
  'contract_id',
  'details'
];

var TEST_PURGE_LOG_HEADERS = [
  'purge_id',
  'purged_at',
  'actor_id',
  'contracts_deleted',
  'drive_files_deleted',
  'reason'
];

var CONTRACT_TEXT_FIELDS = {
  contract_id: true,
  contract_token: true,
  line_user_id: true,
  national_id: true,
  phone: true,
  emergency_phone: true,
  room_number: true,
  start_date: true,
  end_date: true,
  id_card_drive_file_id: true,
  pdf_drive_file_id: true,
  integrity_hash: true
};

var ROOM_TEXT_FIELDS = {
  room_number: true
};

var CONTRACT_NUMBER_FIELDS = {
  monthly_rent: true,
  security_deposit: true,
  advance_rent: true,
  water_rate: true,
  electric_rate: true,
  lease_months: true
};

var CONTRACT_DATE_ONLY_FIELDS = {
  start_date: true,
  end_date: true
};

var CONTRACT_BOOLEAN_FIELDS = {
  is_test_data: true,
  pdpa_consent: true
};

var DORM_NUMERIC_SETTINGS = {
  payment_due_day: true,
  default_water_rate: true,
  default_electric_rate: true
};

var ALLOWED_DORM_SETTING_KEYS = {
  dorm_name: true,
  dorm_address: true,
  landlord_name: true,
  landlord_title: true,
  landlord_phone: true,
  payment_due_day: true,
  default_water_rate: true,
  default_electric_rate: true,
  dorm_rules: true
};

var ALLOWED_ROOM_STATUSES = {
  available: true,
  occupied: true,
  maintenance: true
};

/**
 * Convert various Sheets cell representations to a strict boolean.
 * @param {*} value
 * @returns {boolean}
 */
function toBoolean_(value) {
  if (value === true) return true;
  if (value === false || value === null || value === undefined || value === '') return false;
  var normalized = String(value).trim().toLowerCase();
  return normalized === 'true' || normalized === '1' || normalized === 'yes' || normalized === 'ยินยอม';
}

/**
 * Format a cell value as YYYY-MM-DD when Google Sheets coerced a date string into a Date object.
 * @param {*} value
 * @returns {string}
 */
function normalizeDateOnlyCell_(value) {
  if (!value) return '';
  if (Object.prototype.toString.call(value) === '[object Date]' && !isNaN(value.getTime())) {
    return Utilities.formatDate(value, 'Asia/Bangkok', 'yyyy-MM-dd');
  }
  return String(value).trim();
}

/**
 * Format a cell value as ISO timestamp when Google Sheets coerced a timestamp into a Date object.
 * @param {*} value
 * @returns {string}
 */
function normalizeTimestampCell_(value) {
  if (!value) return '';
  if (Object.prototype.toString.call(value) === '[object Date]' && !isNaN(value.getTime())) {
    return value.toISOString();
  }
  return String(value).trim();
}

/**
 * Get the bound spreadsheet (or open by SPREADSHEET_ID property if standalone).
 * @returns {GoogleAppsScript.Spreadsheet.Spreadsheet}
 */
function getSpreadsheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (ss) {
    return ss;
  }
  var ssId = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  if (ssId) {
    return SpreadsheetApp.openById(ssId);
  }
  throw { status: 500, message: 'ไม่พบ Google Spreadsheet ที่ผูกไว้กับสคริปต์ (กรุณาตั้งค่า SPREADSHEET_ID)' };
}

/**
 * Retrieve a required sheet tab by name.
 * @param {string} name
 * @returns {GoogleAppsScript.Spreadsheet.Sheet}
 */
function getSheetByName_(name) {
  var ss = getSpreadsheet_();
  var sheet = ss.getSheetByName(name);
  if (!sheet) {
    throw { status: 500, message: 'ไม่พบแท็บ "' + name + '" ใน Google Sheets (กรุณารัน setupSystem())' };
  }
  return sheet;
}

/**
 * Ensure a sheet tab exists with exact headers in row 1.
 * @param {GoogleAppsScript.Spreadsheet.Spreadsheet} ss
 * @param {string} name
 * @param {string[]} headers
 * @returns {GoogleAppsScript.Spreadsheet.Sheet}
 */
function ensureSheetWithHeaders_(ss, name, headers) {
  var sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
  }
  var lastRow = sheet.getLastRow();
  if (lastRow === 0) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.setFrozenRows(1);
  } else {
    var existing = sheet.getRange(1, 1, 1, headers.length).getValues()[0];
    var mismatch = false;
    for (var i = 0; i < headers.length; i++) {
      if (String(existing[i] || '').trim() !== headers[i]) {
        mismatch = true;
        break;
      }
    }
    if (mismatch) {
      sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
      sheet.setFrozenRows(1);
    }
  }
  return sheet;
}

/**
 * Read all rows of a sheet as plain JS objects keyed by header names.
 * @param {string} sheetName
 * @param {string[]} expectedHeaders
 * @returns {Object[]}
 */
function readSheetObjects_(sheetName, expectedHeaders) {
  var sheet = getSheetByName_(sheetName);
  var values = sheet.getDataRange().getValues();
  if (values.length <= 1) {
    return [];
  }
  var headers = values[0];
  var results = [];
  for (var r = 1; r < values.length; r++) {
    var row = values[r];
    var hasAnyValue = false;
    for (var k = 0; k < row.length; k++) {
      if (row[k] !== '' && row[k] !== null && row[k] !== undefined) {
        hasAnyValue = true;
        break;
      }
    }
    if (!hasAnyValue) {
      continue;
    }
    var obj = {};
    for (var c = 0; c < expectedHeaders.length; c++) {
      var h = expectedHeaders[c];
      var idx = headers.indexOf(h);
      obj[h] = idx >= 0 ? row[idx] : '';
    }
    results.push(obj);
  }
  return results;
}

/**
 * Apply plain-text number format '@' to designated string columns so Sheets preserves leading zeros.
 * @param {GoogleAppsScript.Spreadsheet.Sheet} sheet
 * @param {number} rowNum 1-based row index
 * @param {string[]} headers
 * @param {Object} textFieldMap
 */
function formatTextColumns_(sheet, rowNum, headers, textFieldMap) {
  if (!textFieldMap) return;
  for (var i = 0; i < headers.length; i++) {
    if (textFieldMap[headers[i]]) {
      sheet.getRange(rowNum, i + 1).setNumberFormat('@');
    }
  }
}

/**
 * Append a single object row mapped strictly to the given header order.
 * @param {string} sheetName
 * @param {Object} obj
 * @param {string[]} headers
 * @param {Object=} textFieldMap
 */
function appendRowObject_(sheetName, obj, headers, textFieldMap) {
  var sheet = getSheetByName_(sheetName);
  var row = [];
  for (var i = 0; i < headers.length; i++) {
    var key = headers[i];
    var val = obj[key];
    row.push(val === undefined || val === null ? '' : val);
  }
  var targetRow = sheet.getLastRow() + 1;
  formatTextColumns_(sheet, targetRow, headers, textFieldMap);
  sheet.getRange(targetRow, 1, 1, headers.length).setValues([row]);
}

/**
 * Update an existing row matched by keyField === keyValue.
 * @param {string} sheetName
 * @param {string[]} headers
 * @param {string} keyField
 * @param {string} keyValue
 * @param {Object} updatedObj
 * @param {Object=} textFieldMap
 * @returns {boolean}
 */
function updateRowByKey_(sheetName, headers, keyField, keyValue, updatedObj, textFieldMap) {
  var sheet = getSheetByName_(sheetName);
  var values = sheet.getDataRange().getValues();
  if (values.length <= 1) {
    return false;
  }
  var sheetHeaders = values[0];
  var keyIdx = sheetHeaders.indexOf(keyField);
  if (keyIdx < 0) {
    return false;
  }
  for (var r = 1; r < values.length; r++) {
    if (String(values[r][keyIdx]) === String(keyValue)) {
      var row = [];
      for (var c = 0; c < headers.length; c++) {
        var h = headers[c];
        var v = updatedObj[h];
        row.push(v === undefined || v === null ? '' : v);
      }
      formatTextColumns_(sheet, r + 1, headers, textFieldMap);
      sheet.getRange(r + 1, 1, 1, headers.length).setValues([row]);
      return true;
    }
  }
  return false;
}

/**
 * Normalize a raw room object read from the Rooms sheet.
 * @param {Object} raw
 * @returns {Object}
 */
function normalizeRoom_(raw) {
  return {
    room_number: String(raw.room_number || '').trim(),
    floor: Number(raw.floor || 1),
    room_type: String(raw.room_type || '').trim(),
    monthly_rent: Number(raw.monthly_rent || 0),
    security_deposit: Number(raw.security_deposit || 0),
    advance_rent: Number(raw.advance_rent || 0),
    water_rate: Number(raw.water_rate || 0),
    electric_rate: Number(raw.electric_rate || 0),
    status: String(raw.status || 'available').trim()
  };
}

/**
 * Normalize a raw contract object read from the Contracts sheet.
 * @param {Object} raw
 * @param {Object=} roomMap Optional map of room_number -> room record
 * @returns {Object}
 */
function normalizeContract_(raw, roomMap) {
  var obj = {};
  for (var i = 0; i < CONTRACT_HEADERS.length; i++) {
    var key = CONTRACT_HEADERS[i];
    var val = raw[key];
    if (CONTRACT_BOOLEAN_FIELDS[key]) {
      obj[key] = toBoolean_(val);
    } else if (CONTRACT_NUMBER_FIELDS[key]) {
      obj[key] = Number(val || 0);
    } else if (CONTRACT_DATE_ONLY_FIELDS[key]) {
      obj[key] = normalizeDateOnlyCell_(val);
    } else if (
      key === 'pdpa_consent_at' ||
      key === 'tenant_signed_at' ||
      key === 'landlord_signed_at' ||
      key === 'created_at' ||
      key === 'updated_at'
    ) {
      obj[key] = normalizeTimestampCell_(val);
    } else {
      obj[key] = val === undefined || val === null ? '' : String(val);
    }
  }
  obj.national_id_masked = maskNationalId(obj.national_id);
  obj.has_id_card_image = Boolean(obj.id_card_drive_file_id);
  if (roomMap && roomMap[obj.room_number]) {
    obj.room_type = roomMap[obj.room_number].room_type;
    obj.floor = roomMap[obj.room_number].floor;
  }
  return obj;
}

/**
 * Build a lookup map of rooms keyed by room_number.
 * @returns {Object}
 */
function getRoomMap_() {
  var rooms = listRooms_();
  var map = {};
  for (var i = 0; i < rooms.length; i++) {
    map[rooms[i].room_number] = rooms[i];
  }
  return map;
}

/**
 * Read DormSettings as a typed object matching web/src/types/contract.ts.
 * @returns {Object}
 */
function getDormSettings_() {
  var rows = readSheetObjects_(SHEET_NAMES.DORM_SETTINGS, DORM_SETTINGS_HEADERS);
  var settings = {
    dorm_name: 'หอพักบ้านพุทธรักษา เชียงใหม่',
    dorm_address: '',
    landlord_name: '',
    landlord_title: 'ผู้มีอำนาจลงนาม / เจ้าของหอพัก',
    landlord_phone: '',
    payment_due_day: 5,
    default_water_rate: 18,
    default_electric_rate: 7,
    dorm_rules: '',
    updated_at: ''
  };
  var latestUpdatedAt = '';
  for (var i = 0; i < rows.length; i++) {
    var k = String(rows[i].key || '').trim();
    if (!k) continue;
    var v = rows[i].value;
    if (DORM_NUMERIC_SETTINGS[k]) {
      settings[k] = Number(v || 0);
    } else {
      settings[k] = v === undefined || v === null ? '' : String(v);
    }
    var ts = normalizeTimestampCell_(rows[i].updated_at);
    if (ts && (!latestUpdatedAt || ts > latestUpdatedAt)) {
      latestUpdatedAt = ts;
    }
  }
  settings.updated_at = latestUpdatedAt || new Date().toISOString();
  return settings;
}

/**
 * Update one or more allowed DormSettings keys and append an AuditLog.
 * @param {Object} patch
 * @param {string} actorId
 * @returns {Object}
 */
function updateDormSettings_(patch, actorId) {
  if (!patch || typeof patch !== 'object') {
    throw { status: 400, message: 'ข้อมูลการตั้งค่าหอพักไม่ถูกต้อง' };
  }
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var nowIso = new Date().toISOString();
    var sheet = getSheetByName_(SHEET_NAMES.DORM_SETTINGS);
    var values = sheet.getDataRange().getValues();
    var rowByKey = {};
    for (var r = 1; r < values.length; r++) {
      var k = String(values[r][0] || '').trim();
      if (k) rowByKey[k] = r + 1;
    }

    var changedKeys = [];
    var keys = Object.keys(patch);
    for (var i = 0; i < keys.length; i++) {
      var key = keys[i];
      if (!ALLOWED_DORM_SETTING_KEYS[key]) {
        continue;
      }
      var rawVal = patch[key];
      var storeVal = rawVal;
      if (DORM_NUMERIC_SETTINGS[key]) {
        var num = Number(rawVal);
        if (isNaN(num) || num < 0) {
          throw { status: 400, message: 'ค่าตัวเลขสำหรับ ' + key + ' ไม่ถูกต้อง' };
        }
        if (key === 'payment_due_day' && (num < 1 || num > 31)) {
          throw { status: 400, message: 'วันครบกำหนดชำระต้องอยู่ระหว่าง 1–31' };
        }
        storeVal = num;
      } else {
        storeVal = String(rawVal === undefined || rawVal === null ? '' : rawVal).trim();
      }
      if (rowByKey[key]) {
        sheet.getRange(rowByKey[key], 1, 1, 3).setValues([[key, storeVal, nowIso]]);
      } else {
        appendRowObject_(
          SHEET_NAMES.DORM_SETTINGS,
          { key: key, value: storeVal, updated_at: nowIso },
          DORM_SETTINGS_HEADERS
        );
      }
      changedKeys.push(key);
    }

    appendAuditLog({
      actor_role: 'admin',
      actor_id: actorId || 'admin',
      action: 'UPDATE_DORM_SETTINGS',
      contract_id: '-',
      details: 'Updated dorm settings keys: ' + (changedKeys.join(', ') || 'none')
    });

    return getDormSettings_();
  } finally {
    lock.releaseLock();
  }
}

/**
 * List all rooms sorted ascending by room_number.
 * @returns {Object[]}
 */
function listRooms_() {
  var rows = readSheetObjects_(SHEET_NAMES.ROOMS, ROOM_HEADERS);
  var rooms = [];
  for (var i = 0; i < rows.length; i++) {
    rooms.push(normalizeRoom_(rows[i]));
  }
  rooms.sort(function (a, b) {
    return a.room_number.localeCompare(b.room_number, 'en', { numeric: true });
  });
  return rooms;
}

/**
 * List only rooms whose status is 'available'.
 * @returns {Object[]}
 */
function listAvailableRooms_() {
  var all = listRooms_();
  var available = [];
  for (var i = 0; i < all.length; i++) {
    if (all[i].status === 'available') {
      available.push(all[i]);
    }
  }
  return available;
}

/**
 * Look up a single room by room_number.
 * @param {string} roomNumber
 * @returns {Object|null}
 */
function getRoomByNumber_(roomNumber) {
  var target = String(roomNumber || '').trim();
  var rooms = listRooms_();
  for (var i = 0; i < rooms.length; i++) {
    if (rooms[i].room_number === target) {
      return rooms[i];
    }
  }
  return null;
}

/**
 * Insert or update a room record in the Rooms sheet.
 * @param {Object} room
 * @param {string} actorId
 * @returns {Object}
 */
function upsertRoom_(room, actorId) {
  if (!room || !String(room.room_number || '').trim()) {
    throw { status: 400, message: 'กรุณาระบุหมายเลขห้องพัก (room_number)' };
  }
  var status = String(room.status || 'available').trim();
  if (!ALLOWED_ROOM_STATUSES[status]) {
    throw { status: 400, message: 'สถานะห้องพักไม่ถูกต้อง (ต้องเป็น available, occupied หรือ maintenance)' };
  }
  var normalized = {
    room_number: String(room.room_number).trim(),
    floor: Number(room.floor || 1),
    room_type: String(room.room_type || 'Standard').trim(),
    monthly_rent: Number(room.monthly_rent || 0),
    security_deposit: Number(room.security_deposit || 0),
    advance_rent: Number(room.advance_rent || 0),
    water_rate: Number(room.water_rate || 0),
    electric_rate: Number(room.electric_rate || 0),
    status: status
  };
  if (
    isNaN(normalized.monthly_rent) || normalized.monthly_rent < 0 ||
    isNaN(normalized.security_deposit) || normalized.security_deposit < 0 ||
    isNaN(normalized.advance_rent) || normalized.advance_rent < 0 ||
    isNaN(normalized.water_rate) || normalized.water_rate < 0 ||
    isNaN(normalized.electric_rate) || normalized.electric_rate < 0
  ) {
    throw { status: 400, message: 'อัตราค่าเช่าและค่าบริการต้องเป็นตัวเลขที่ไม่ติดลบ' };
  }

  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var updated = updateRowByKey_(
      SHEET_NAMES.ROOMS,
      ROOM_HEADERS,
      'room_number',
      normalized.room_number,
      normalized,
      ROOM_TEXT_FIELDS
    );
    if (!updated) {
      appendRowObject_(SHEET_NAMES.ROOMS, normalized, ROOM_HEADERS, ROOM_TEXT_FIELDS);
    }
    appendAuditLog({
      actor_role: 'admin',
      actor_id: actorId || 'admin',
      action: updated ? 'UPDATE_ROOM' : 'CREATE_ROOM',
      contract_id: '-',
      details:
        'Room ' +
        normalized.room_number +
        ' (' +
        normalized.status +
        ', rent=' +
        normalized.monthly_rent +
        ')'
    });
    return normalized;
  } finally {
    lock.releaseLock();
  }
}

/**
 * List all contracts enriched with room metadata (raw national_id included for internal callers ONLY).
 * @returns {Object[]}
 */
function listContractsRaw_() {
  var rows = readSheetObjects_(SHEET_NAMES.CONTRACTS, CONTRACT_HEADERS);
  var roomMap = getRoomMap_();
  var list = [];
  for (var i = 0; i < rows.length; i++) {
    list.push(normalizeContract_(rows[i], roomMap));
  }
  return list;
}

/**
 * Generate sequential contract ID for the current year, e.g. DC-2026-0001.
 * Must be called while holding LockService script lock.
 * @returns {string}
 */
function nextContractId_() {
  var year = Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy');
  var prefix = 'DC-' + year + '-';
  var existing = readSheetObjects_(SHEET_NAMES.CONTRACTS, CONTRACT_HEADERS);
  var maxSeq = 0;
  for (var i = 0; i < existing.length; i++) {
    var id = String(existing[i].contract_id || '');
    if (id.indexOf(prefix) === 0) {
      var seq = parseInt(id.substring(prefix.length), 10);
      if (!isNaN(seq) && seq > maxSeq) {
        maxSeq = seq;
      }
    }
  }
  var nextNum = String(maxSeq + 1).padStart(4, '0');
  return prefix + nextNum;
}

/**
 * Generate a 32-character random contract access token.
 * @returns {string}
 */
function generateContractToken_() {
  var seed =
    Utilities.getUuid() +
    ':' +
    Utilities.getUuid() +
    ':' +
    Date.now() +
    ':' +
    Math.random();
  return sha256Hex_(seed).substring(0, 32);
}

/**
 * Find a contract by contract_id.
 * @param {string} contractId
 * @returns {Object|null}
 */
function findContractById_(contractId) {
  var target = String(contractId || '').trim();
  if (!target) return null;
  var all = listContractsRaw_();
  for (var i = 0; i < all.length; i++) {
    if (all[i].contract_id === target) {
      return all[i];
    }
  }
  return null;
}

/**
 * Find a contract by contract_token.
 * @param {string} token
 * @returns {Object|null}
 */
function findContractByToken_(token) {
  var target = String(token || '').trim();
  if (!target) return null;
  var all = listContractsRaw_();
  for (var i = 0; i < all.length; i++) {
    if (constantTimeEquals(all[i].contract_token, target)) {
      return all[i];
    }
  }
  return null;
}

/**
 * Find the latest contract associated with a LINE user_id.
 * @param {string} lineUserId
 * @returns {Object|null}
 */
function findLatestContractByLineUserId_(lineUserId) {
  var target = String(lineUserId || '').trim();
  if (!target) return null;
  var all = listContractsRaw_();
  var matches = [];
  for (var i = 0; i < all.length; i++) {
    if (all[i].line_user_id === target) {
      matches.push(all[i]);
    }
  }
  if (matches.length === 0) return null;
  matches.sort(function (a, b) {
    return String(b.created_at || '').localeCompare(String(a.created_at || ''));
  });
  return matches[0];
}

/**
 * Persist an updated contract record back into the Contracts sheet by contract_id.
 * @param {Object} contract
 * @returns {Object}
 */
function saveContract_(contract) {
  var ok = updateRowByKey_(
    SHEET_NAMES.CONTRACTS,
    CONTRACT_HEADERS,
    'contract_id',
    contract.contract_id,
    contract,
    CONTRACT_TEXT_FIELDS
  );
  if (!ok) {
    throw { status: 404, message: 'ไม่พบสัญญาเช่าเลขที่ ' + contract.contract_id };
  }
  return contract;
}

/**
 * List audit logs sorted newest-first.
 * @returns {Object[]}
 */
function listAuditLogs_() {
  var rows = readSheetObjects_(SHEET_NAMES.AUDIT_LOGS, AUDIT_LOG_HEADERS);
  var logs = rows.map(function (r) {
    return {
      log_id: String(r.log_id || ''),
      timestamp: normalizeTimestampCell_(r.timestamp),
      actor_role: String(r.actor_role || ''),
      actor_id: String(r.actor_id || ''),
      action: String(r.action || ''),
      contract_id: String(r.contract_id || ''),
      details: String(r.details || '')
    };
  });
  logs.sort(function (a, b) {
    return String(b.timestamp).localeCompare(String(a.timestamp));
  });
  return logs;
}

/**
 * List test-data purge logs sorted newest-first.
 * @returns {Object[]}
 */
function listPurgeLogs_() {
  var rows = readSheetObjects_(SHEET_NAMES.TEST_PURGE_LOG, TEST_PURGE_LOG_HEADERS);
  var logs = rows.map(function (r) {
    return {
      purge_id: String(r.purge_id || ''),
      purged_at: normalizeTimestampCell_(r.purged_at),
      actor_id: String(r.actor_id || ''),
      contracts_deleted: Number(r.contracts_deleted || 0),
      drive_files_deleted: Number(r.drive_files_deleted || 0),
      reason: String(r.reason || '')
    };
  });
  logs.sort(function (a, b) {
    return String(b.purged_at).localeCompare(String(a.purged_at));
  });
  return logs;
}
