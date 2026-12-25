/**
 * PdpaService.gs
 * PDPA (พ.ร.บ. คุ้มครองข้อมูลส่วนบุคคล พ.ศ. 2562) safeguards:
 * - Thai National ID validation (MOI mod-11 checksum)
 * - National ID masking (1-XXXX-XXXXX-12-3)
 * - List payload sanitization (strip raw national_id)
 * - Audit log writing & retrieval
 * - SHA-256 contract integrity hashing
 * - Automated / manual test-data & Drive file purge
 */

/**
 * Convert signed byte array (from GAS Utilities.computeDigest / HMAC) to lowercase hex string.
 * @param {number[]} bytes
 * @returns {string}
 */
function bytesToHex_(bytes) {
  var hex = '';
  for (var i = 0; i < bytes.length; i++) {
    var b = bytes[i] < 0 ? bytes[i] + 256 : bytes[i];
    var h = b.toString(16);
    hex += h.length === 1 ? '0' + h : h;
  }
  return hex;
}

/**
 * Compute SHA-256 lowercase hex digest of a UTF-8 string.
 * @param {string} input
 * @returns {string}
 */
function sha256Hex_(input) {
  var digest = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    String(input),
    Utilities.Charset.UTF_8
  );
  return bytesToHex_(digest);
}

/**
 * Constant-time string equality check to mitigate timing side-channels.
 * @param {string} a
 * @param {string} b
 * @returns {boolean}
 */
function constantTimeEquals(a, b) {
  var strA = String(a === undefined || a === null ? '' : a);
  var strB = String(b === undefined || b === null ? '' : b);
  var maxLen = Math.max(strA.length, strB.length);
  var diff = strA.length ^ strB.length;
  for (var i = 0; i < maxLen; i++) {
    var charA = i < strA.length ? strA.charCodeAt(i) : 0;
    var charB = i < strB.length ? strB.charCodeAt(i) : 0;
    diff |= charA ^ charB;
  }
  return diff === 0;
}

/**
 * Strip all non-digit characters from a string.
 * @param {string} value
 * @returns {string}
 */
function stripDigits_(value) {
  return String(value === undefined || value === null ? '' : value).replace(/\D/g, '');
}

/**
 * Validate a 13-digit Thai National ID using the Ministry of Interior mod-11 checksum.
 * Formula: (11 - (sum_{i=0..11} d[i] * (13 - i)) % 11) % 10 === d[12]
 * @param {string} id
 * @returns {boolean}
 */
function validateThaiNationalId(id) {
  var digits = stripDigits_(id);
  if (digits.length !== 13 || /^(\d)\1{12}$/.test(digits)) {
    return false;
  }
  var sum = 0;
  for (var i = 0; i < 12; i++) {
    sum += parseInt(digits.charAt(i), 10) * (13 - i);
  }
  var checkDigit = (11 - (sum % 11)) % 10;
  return checkDigit === parseInt(digits.charAt(12), 10);
}

/**
 * Mask a Thai National ID to PDPA display format: 1-XXXX-XXXXX-12-3.
 * Preserves already-masked values that match the masked pattern.
 * @param {string} id
 * @returns {string}
 */
function maskNationalId(id) {
  var raw = String(id === undefined || id === null ? '' : id).trim();
  if (/^\d-XXXX-XXXXX-\d{2}-\d$/.test(raw)) {
    return raw;
  }
  var digits = stripDigits_(raw);
  if (digits.length !== 13) {
    return 'X-XXXX-XXXXX-XX-X';
  }
  return (
    digits.charAt(0) +
    '-XXXX-XXXXX-' +
    digits.substring(10, 12) +
    '-' +
    digits.charAt(12)
  );
}

/**
 * Format a 13-digit Thai National ID as 1-2345-67890-12-3.
 * @param {string} id
 * @returns {string}
 */
function formatNationalId(id) {
  var digits = stripDigits_(id);
  if (digits.length !== 13) {
    return String(id || '');
  }
  return (
    digits.charAt(0) +
    '-' +
    digits.substring(1, 5) +
    '-' +
    digits.substring(5, 10) +
    '-' +
    digits.substring(10, 12) +
    '-' +
    digits.charAt(12)
  );
}

/**
 * Remove raw national_id from a contract record and guarantee national_id_masked.
 * Used for list endpoints and public summaries under PDPA data minimization.
 * @param {Object} contract
 * @returns {Object}
 */
function sanitizeContractForList(contract) {
  var copy = {};
  var keys = Object.keys(contract || {});
  for (var i = 0; i < keys.length; i++) {
    var k = keys[i];
    if (k === 'national_id') {
      continue;
    }
    copy[k] = contract[k];
  }
  copy.national_id_masked = maskNationalId(contract.national_id || contract.national_id_masked || '');
  copy.has_id_card_image = Boolean(contract.id_card_drive_file_id || contract.has_id_card_image);
  return copy;
}

/**
 * Prepare a contract record for public tenant-token viewing:
 * keeps the tenant's own fields for signing while hiding internal Drive file IDs.
 * @param {Object} contract
 * @returns {Object}
 */
function sanitizeContractForTenantToken(contract) {
  var copy = {};
  var keys = Object.keys(contract || {});
  for (var i = 0; i < keys.length; i++) {
    var k = keys[i];
    copy[k] = contract[k];
  }
  copy.national_id_masked = maskNationalId(contract.national_id || '');
  copy.has_id_card_image = Boolean(contract.id_card_drive_file_id);
  copy.id_card_drive_file_id = '';
  return copy;
}

/**
 * Append a structured audit event into the AuditLogs sheet.
 * @param {{ actor_role: string, actor_id: string, action: string, contract_id: string, details: string }} entry
 * @returns {Object}
 */
function appendAuditLog(entry) {
  var logRecord = {
    log_id: 'LOG-' + Utilities.getUuid().replace(/-/g, '').substring(0, 12).toUpperCase(),
    timestamp: new Date().toISOString(),
    actor_role: String(entry && entry.actor_role ? entry.actor_role : 'system'),
    actor_id: String(entry && entry.actor_id ? entry.actor_id : 'system'),
    action: String(entry && entry.action ? entry.action : 'UNKNOWN'),
    contract_id: String(entry && entry.contract_id ? entry.contract_id : '-'),
    details: String(entry && entry.details ? entry.details : '')
  };
  appendRowObject_(SHEET_NAMES.AUDIT_LOGS, logRecord, AUDIT_LOG_HEADERS);
  return logRecord;
}

/**
 * Compute deterministic SHA-256 integrity hash (uppercase hex) for a completed contract.
 * @param {Object} contract
 * @returns {string}
 */
function computeContractIntegrityHash(contract) {
  var tenantSig = String(contract.tenant_signature_base64 || '');
  var landlordSig = String(contract.landlord_signature_base64 || '');
  var tenantSigPrefix =
    contract.tenant_sig_prefix !== undefined
      ? String(contract.tenant_sig_prefix)
      : tenantSig.substring(0, 64);
  var landlordSigPrefix =
    contract.landlord_sig_prefix !== undefined
      ? String(contract.landlord_sig_prefix)
      : landlordSig.substring(0, 64);
  var canonical = [
    String(contract.contract_id || ''),
    String(contract.room_number || ''),
    String(Number(contract.monthly_rent || 0)),
    String(contract.start_date || ''),
    String(contract.end_date || ''),
    String(contract.tenant_signed_at || ''),
    String(contract.landlord_signed_at || ''),
    tenantSigPrefix,
    landlordSigPrefix
  ].join('|');
  return sha256Hex_(canonical).toUpperCase();
}

/**
 * Compute lease end date as YYYY-MM-DD (start_date + lease_months - 1 day), using UTC math
 * with safe month-end clamping (e.g., 2027-01-01 + 12 -> 2027-12-31).
 * @param {string} startDateIso
 * @param {number} leaseMonths
 * @returns {string}
 */
function calculateLeaseEndDateGas(startDateIso, leaseMonths) {
  var parts = String(startDateIso || '').trim().split('-');
  if (parts.length !== 3) {
    throw { status: 400, message: 'รูปแบบวันเริ่มสัญญาไม่ถูกต้อง (ต้องเป็น YYYY-MM-DD)' };
  }
  var year = parseInt(parts[0], 10);
  var month = parseInt(parts[1], 10);
  var day = parseInt(parts[2], 10);
  var months = parseInt(leaseMonths, 10);
  if (isNaN(year) || isNaN(month) || isNaN(day) || isNaN(months) || months <= 0 || months > 120) {
    throw { status: 400, message: 'วันเริ่มสัญญาหรือระยะเวลาเช่าไม่ถูกต้อง' };
  }
  var checkStart = new Date(Date.UTC(year, month - 1, day));
  if (
    checkStart.getUTCFullYear() !== year ||
    checkStart.getUTCMonth() !== month - 1 ||
    checkStart.getUTCDate() !== day
  ) {
    throw { status: 400, message: 'วันเริ่มสัญญาไม่มีอยู่จริงในปฏิทิน' };
  }
  var targetMonthIndex = (month - 1) + months;
  var targetYear = year + Math.floor(targetMonthIndex / 12);
  var targetMonth = targetMonthIndex % 12;
  var daysInTargetMonth = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  var targetDay = Math.min(day, daysInTargetMonth);
  var endDate = new Date(Date.UTC(targetYear, targetMonth, targetDay));
  endDate.setUTCDate(endDate.getUTCDate() - 1);
  return (
    endDate.getUTCFullYear() +
    '-' +
    String(endDate.getUTCMonth() + 1).padStart(2, '0') +
    '-' +
    String(endDate.getUTCDate()).padStart(2, '0')
  );
}

/**
 * Purge test contracts (is_test_data === true) and their linked private Drive files,
 * keeping non-test contracts intact, and record proof in TestPurgeLog and AuditLogs.
 * @param {{ forceAllTestData?: boolean, retentionDays?: number, reason?: string, actorId?: string }} options
 * @returns {Object} purgeLogRecord
 */
function purgeTestData(options) {
  var opts = options || {};
  var forceAll = opts.forceAllTestData === true;
  var retentionDays =
    typeof opts.retentionDays === 'number' && !isNaN(opts.retentionDays) && opts.retentionDays >= 0
      ? opts.retentionDays
      : 30;
  var reason = String(opts.reason || 'PDPA 30-day test data retention purge').trim();
  var actorId = String(opts.actorId || 'admin');
  var nowMs = Date.now();
  var cutoffMs = nowMs - retentionDays * 24 * 60 * 60 * 1000;

  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var sheet = getSheetByName_(SHEET_NAMES.CONTRACTS);
    var values = sheet.getDataRange().getValues();
    var contractsDeleted = 0;
    var driveFilesDeleted = 0;
    var deletedIds = [];

    if (values.length > 1) {
      var headers = values[0];
      var colIdx = {};
      for (var c = 0; c < headers.length; c++) {
        colIdx[String(headers[c]).trim()] = c;
      }

      // Iterate bottom-up so row deletions do not shift pending indices.
      for (var r = values.length - 1; r >= 1; r--) {
        var row = values[r];
        var isTest = toBoolean_(row[colIdx['is_test_data']]);
        if (!isTest) {
          continue;
        }

        var createdAtRaw = row[colIdx['created_at']];
        var createdMs = createdAtRaw ? new Date(createdAtRaw).getTime() : 0;
        var expired = !isNaN(createdMs) && createdMs <= cutoffMs;
        if (!forceAll && !expired) {
          continue;
        }

        var contractId = String(row[colIdx['contract_id']] || '');
        var idCardFileId = String(row[colIdx['id_card_drive_file_id']] || '').trim();
        var pdfFileId = String(row[colIdx['pdf_drive_file_id']] || '').trim();

        if (idCardFileId) {
          if (trashPrivateDriveFile(idCardFileId)) {
            driveFilesDeleted++;
          }
        }
        if (pdfFileId) {
          if (trashPrivateDriveFile(pdfFileId)) {
            driveFilesDeleted++;
          }
        }

        sheet.deleteRow(r + 1);
        contractsDeleted++;
        deletedIds.push(contractId);
      }
    }

    var purgeRecord = {
      purge_id: 'PRG-' + Utilities.getUuid().replace(/-/g, '').substring(0, 12).toUpperCase(),
      purged_at: new Date(nowMs).toISOString(),
      actor_id: actorId,
      contracts_deleted: contractsDeleted,
      drive_files_deleted: driveFilesDeleted,
      reason: reason
    };
    appendRowObject_(SHEET_NAMES.TEST_PURGE_LOG, purgeRecord, TEST_PURGE_LOG_HEADERS);

    appendAuditLog({
      actor_role: actorId === 'system-trigger' ? 'system' : 'admin',
      actor_id: actorId,
      action: 'PURGE_TEST_DATA',
      contract_id: deletedIds.length > 0 ? deletedIds.join(',') : '-',
      details:
        'Deleted ' +
        contractsDeleted +
        ' test contract(s) and ' +
        driveFilesDeleted +
        ' private Drive file(s). Mode=' +
        (forceAll ? 'force_all' : 'older_than_' + retentionDays + 'd') +
        '. Reason: ' +
        reason
    });

    return purgeRecord;
  } finally {
    lock.releaseLock();
  }
}
