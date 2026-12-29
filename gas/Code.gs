/**
 * Code.gs
 * Google Apps Script Web App entrypoint & router (doGet / doPost).
 * Always returns ContentService JSON output.
 * All admin routes strictly enforce requireAdmin(sessionToken) -> 401.
 */

var SERVICE_NAME = 'DormContractGAS';
var SERVICE_VERSION = '1.0.0';

/**
 * Parse JSON body strictly first; if that fails and rawBody contains "contract_history",
 * safely parse keys before "contract_history" and extract the trailing raw string value
 * up to the closing quote before the final "}" so raw newlines/quotes from Botnoi's
 * Collect Historical Messages To Parameter never cause 400 Invalid JSON.
 * @param {string} rawBody
 * @returns {Object}
 */
function parseLooseJsonBody_(rawBody) {
  var text = String(rawBody || '');
  try {
    return JSON.parse(text);
  } catch (strictErr) {
    if (text.indexOf('"contract_history"') === -1) {
      throw strictErr;
    }

    var keyMatch = /"contract_history"\s*:\s*"/.exec(text);
    if (!keyMatch) {
      // Handle unquoted trailing JSON array/object with raw newlines
      var rawKeyMatch = /"contract_history"\s*:\s*([\[{])/.exec(text);
      if (!rawKeyMatch) {
        throw strictErr;
      }
      var rkStart = rawKeyMatch.index;
      var rvStart = rkStart + rawKeyMatch[0].length - 1;
      var lastBrace = text.lastIndexOf('}');
      if (lastBrace <= rvStart) {
        throw strictErr;
      }
      var rawJsonSlice = text.substring(rvStart, lastBrace).replace(/,\s*$/, '').trim();
      var prefixRaw = text.substring(0, rkStart).replace(/,\s*$/, '');
      var baseObj = /^\s*\{\s*$/.test(prefixRaw) ? {} : JSON.parse(prefixRaw + '}');
      if (!baseObj || typeof baseObj !== 'object' || Array.isArray(baseObj)) {
        throw strictErr;
      }
      try {
        baseObj.contract_history = JSON.parse(rawJsonSlice);
      } catch (_e1) {
        try {
          baseObj.contract_history = JSON.parse(rawJsonSlice.replace(/\r?\n/g, '\\n'));
        } catch (_e2) {
          baseObj.contract_history = rawJsonSlice;
        }
      }
      return baseObj;
    }

    var keyStart = keyMatch.index;
    var valueStart = keyStart + keyMatch[0].length;
    var lastBraceIdx = text.lastIndexOf('}');
    if (lastBraceIdx <= valueStart) {
      throw strictErr;
    }

    // Walk backwards from final '}' to locate the closing quote of contract_history
    var cursor = lastBraceIdx - 1;
    while (cursor >= valueStart && /\s/.test(text.charAt(cursor))) {
      cursor--;
    }
    if (cursor >= valueStart && text.charAt(cursor) === ',') {
      cursor--;
      while (cursor >= valueStart && /\s/.test(text.charAt(cursor))) {
        cursor--;
      }
    }
    if (cursor < valueStart || text.charAt(cursor) !== '"') {
      throw strictErr;
    }

    var rawHistory = text.substring(valueStart, cursor);
    var parsedHistory = null;
    var trimmedHistory = rawHistory.trim();
    if (trimmedHistory.charAt(0) === '[' || trimmedHistory.charAt(0) === '{') {
      try {
        parsedHistory = JSON.parse(trimmedHistory);
      } catch (_arrErr1) {
        try {
          parsedHistory = JSON.parse(trimmedHistory.replace(/\r?\n/g, '\\n'));
        } catch (_arrErr2) {
          parsedHistory = null;
        }
      }
    }

    // Unescape common JSON escape sequences when value is plain text (not already parsed JSON)
    var decodedHistory =
      parsedHistory !== null
        ? parsedHistory
        : rawHistory.replace(/\\([nrt"\\])/g, function (_m, ch) {
            if (ch === 'n') return '\n';
            if (ch === 'r') return '\r';
            if (ch === 't') return '\t';
            if (ch === '"') return '"';
            if (ch === '\\') return '\\';
            return ch;
          });

    // Rebuild the prefix JSON object containing all keys before "contract_history"
    var prefix = text.substring(0, keyStart).replace(/,\s*$/, '');
    var obj;
    if (/^\s*\{\s*$/.test(prefix)) {
      obj = {};
    } else {
      obj = JSON.parse(prefix + '}');
    }
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
      throw strictErr;
    }
    obj.contract_history = decodedHistory;
    return obj;
  }
}

/**
 * Wrap any payload into a GAS ContentService pure UTF-8 JSON TextOutput.
 * Never wraps responses in line_payload or response_type: "object" (safe for &fmt=json).
 * @param {Object} body
 * @returns {GoogleAppsScript.Content.TextOutput}
 */
function jsonResponse_(body) {
  return ContentService.createTextOutput(JSON.stringify(body)).setMimeType(
    ContentService.MimeType.JSON
  );
}

/**
 * Build a standardized health payload.
 * @returns {Object}
 */
function buildHealthPayload_() {
  return {
    ok: true,
    service: SERVICE_NAME,
    version: SERVICE_VERSION,
    timestamp: new Date().toISOString()
  };
}

/**
 * Validate a Base64 PNG/JPEG signature data URL.
 * @param {string} dataUrl
 */
function assertValidSignatureDataUrl_(dataUrl) {
  var sig = String(dataUrl || '').trim();
  if (!sig || sig.indexOf('data:image/') !== 0 || sig.indexOf(';base64,') === -1) {
    throw { status: 400, message: 'รูปแบบลายมือชื่ออิเล็กทรอนิกส์ไม่ถูกต้อง (ต้องเป็น Base64 Data URL)' };
  }
  if (sig.length < 100) {
    throw { status: 400, message: 'กรุณาลงลายมือชื่อในกรอบให้ชัดเจนก่อนกดยืนยัน' };
  }
}

/**
 * HTTP GET handler supporting health checks, available room lists, and Botnoi status lookups.
 * @param {GoogleAppsScript.Events.DoGet} e
 * @returns {GoogleAppsScript.Content.TextOutput}
 */
function doGet(e) {
  try {
    var params = (e && e.parameter) ? e.parameter : {};
    var action = String(params.action || 'health').trim();
    // &fmt=json is always honored: doGet/doPost always emit pure UTF-8 JSON (never line_payload)
    var fmt = String(params.fmt || 'json').trim().toLowerCase();
    if (fmt && fmt !== 'json') {
      return jsonResponse_({
        ok: false,
        status: 400,
        error: 'Unsupported format: ' + fmt + ' (only fmt=json is supported)',
        message: 'รองรับเฉพาะรูปแบบ JSON (fmt=json) เท่านั้น'
      });
    }

    if (action === 'health') {
      return jsonResponse_(buildHealthPayload_());
    }
    if (action === 'listAvailableRooms') {
      var rooms = listAvailableRooms_();
      var lines = ['ห้องว่างขณะนี้ (' + rooms.length + ' ห้อง):'];
      for (var ri = 0; ri < rooms.length; ri++) {
        var rm = rooms[ri];
        lines.push(
          '- ห้อง ' +
            rm.room_number +
            ' (ชั้น ' +
            rm.floor +
            ' ' +
            rm.room_type +
            ') ค่าเช่า ' +
            rm.monthly_rent +
            ' บาท/เดือน เงินประกัน ' +
            rm.security_deposit +
            ' บาท'
        );
      }
      var roomsReplyText =
        rooms.length > 0
          ? lines.join('\n')
          : 'ขณะนี้ไม่มีห้องพักว่างครับ สามารถติดต่อผู้ดูแลหอพักเพื่อสอบถามรอบว่างถัดไปได้';
      return jsonResponse_({
        ok: true,
        count: rooms.length,
        data: rooms,
        rooms: rooms,
        reply_text: roomsReplyText
      });
    }
    if (action === 'getDormSettingsPublic') {
      var dorm = getDormSettings_();
      return jsonResponse_({ ok: true, data: dorm, dorm: dorm });
    }
    if (action === 'checkContractStatus') {
      return jsonResponse_(handleCheckStatus(params));
    }

    return jsonResponse_({
      ok: false,
      status: 400,
      error: 'Unknown GET action: ' + action,
      message: 'ไม่พบ action ที่ร้องขอ'
    });
  } catch (err) {
    var status = (err && err.status) ? err.status : 500;
    var msg = (err && err.message) ? err.message : String(err);
    Logger.log('doGet error [' + status + ']: ' + msg);
    return jsonResponse_({ ok: false, status: status, error: msg, message: msg });
  }
}

/**
 * HTTP POST handler accepting text/plain or application/json bodies (CORS-preflight friendly).
 * Supports both wrapped { action, sessionToken, payload } and flat Botnoi payloads.
 * @param {GoogleAppsScript.Events.DoPost} e
 * @returns {GoogleAppsScript.Content.TextOutput}
 */
function doPost(e) {
  var action = '';
  try {
    var rawBody = e && e.postData && e.postData.contents ? String(e.postData.contents) : '';
    if (!rawBody) {
      return jsonResponse_({
        ok: false,
        status: 400,
        error: 'Empty request body',
        message: 'ไม่พบข้อมูลคำขอ (request body ว่าง)'
      });
    }

    var body;
    try {
      body = parseLooseJsonBody_(rawBody);
    } catch (_parseErr) {
      return jsonResponse_({
        ok: false,
        status: 400,
        error: 'Invalid JSON payload',
        message: 'รูปแบบ JSON ไม่ถูกต้อง'
      });
    }

    if (!body || typeof body !== 'object') {
      return jsonResponse_({
        ok: false,
        status: 400,
        error: 'JSON body must be an object',
        message: 'รูปแบบข้อมูลไม่ถูกต้อง'
      });
    }

    var queryParams = (e && e.parameter) ? e.parameter : {};
    var fmt = String(queryParams.fmt || body.fmt || 'json').trim().toLowerCase();
    if (fmt && fmt !== 'json') {
      return jsonResponse_({
        ok: false,
        status: 400,
        error: 'Unsupported format: ' + fmt + ' (only fmt=json is supported)',
        message: 'รองรับเฉพาะรูปแบบ JSON (fmt=json) เท่านั้น'
      });
    }
    action = String(body.action || '').trim();
    var sessionToken = body.sessionToken || '';
    var payload = body.payload !== undefined ? body.payload : {};

    // Support flat Botnoi webhook POST payload when action is omitted
    if (
      !action &&
      ((body.room_number !== undefined && body.national_id !== undefined) ||
        body.contract_history !== undefined)
    ) {
      action = 'botnoiCreateContract';
      payload = body;
    } else if (
      (action === 'botnoiCreateContract' || action === 'createContractFromChatbot') &&
      body.payload === undefined
    ) {
      payload = body;
    }

    // ---- Public / Chatbot Routes ----
    if (action === 'health') {
      return jsonResponse_(buildHealthPayload_());
    }

    if (action === 'listAvailableRooms') {
      return jsonResponse_({ ok: true, data: listAvailableRooms_() });
    }

    if (action === 'getDormSettingsPublic') {
      return jsonResponse_({ ok: true, data: getDormSettings_() });
    }

    if (action === 'createContractFromChatbot' || action === 'botnoiCreateContract') {
      var botnoiSecret = body.webhook_secret || queryParams.webhook_secret;
      var botnoiResult = handleBotnoiCreateContract(payload, botnoiSecret);
      return jsonResponse_(botnoiResult);
    }

    if (action === 'checkContractStatus') {
      return jsonResponse_(handleCheckStatus(payload && Object.keys(payload).length > 0 ? payload : body));
    }

    if (action === 'getContractByToken') {
      var lookupToken = String((payload && payload.token) || body.token || '').trim();
      if (!lookupToken) {
        throw { status: 400, message: 'กรุณาระบุ token ของสัญญาเช่า' };
      }
      var foundContract = findContractByToken_(lookupToken);
      if (!foundContract) {
        throw { status: 404, message: 'ไม่พบสัญญาเช่าตามลิงก์ที่ระบุ' };
      }
      return jsonResponse_({
        ok: true,
        data: {
          contract: sanitizeContractForTenantToken(foundContract),
          dorm: getDormSettings_()
        }
      });
    }

    if (action === 'submitTenantSignature') {
      return jsonResponse_({ ok: true, data: handleSubmitTenantSignature_(payload) });
    }

    // ---- Public Admin Login Route ----
    if (action === 'adminLogin') {
      var username = (payload && payload.username) || body.username || '';
      var password = (payload && payload.password) || body.password || '';
      return jsonResponse_({ ok: true, data: loginAdmin(username, password) });
    }

    // ---- Protected Admin Routes (ALL require valid HMAC sessionToken) ----
    if (action === 'listContractsAdmin') {
      requireAdmin(sessionToken);
      var allContracts = listContractsRaw_();
      var sanitizedList = allContracts.map(function (c) {
        return sanitizeContractForList(c);
      });
      return jsonResponse_({ ok: true, data: sanitizedList });
    }

    if (action === 'getContractDetailAdmin') {
      requireAdmin(sessionToken);
      var detailId = String((payload && (payload.contractId || payload.contract_id)) || '').trim();
      var detailContract = findContractById_(detailId);
      if (!detailContract) {
        throw { status: 404, message: 'ไม่พบสัญญาเช่าเลขที่ ' + detailId };
      }
      return jsonResponse_({
        ok: true,
        data: {
          contract: detailContract,
          dorm: getDormSettings_()
        }
      });
    }

    if (action === 'getIdCardImageAdmin') {
      var idViewerSession = requireAdmin(sessionToken);
      var imgContractId = String((payload && (payload.contractId || payload.contract_id)) || '').trim();
      var imgContract = findContractById_(imgContractId);
      if (!imgContract) {
        throw { status: 404, message: 'ไม่พบสัญญาเช่าเลขที่ ' + imgContractId };
      }
      if (!imgContract.id_card_drive_file_id) {
        throw { status: 404, message: 'สัญญานี้ไม่มีไฟล์รูปบัตรประชาชนที่บันทึกไว้' };
      }
      var filePayload = getPrivateIdCardBase64(imgContract.id_card_drive_file_id);
      var retrievedAt = new Date().toISOString();

      appendAuditLog({
        actor_role: 'admin',
        actor_id: idViewerSession.sub,
        action: 'VIEW_ID_CARD',
        contract_id: imgContract.contract_id,
        details:
          'Admin viewed private ID card image for contract ' +
          imgContract.contract_id +
          ' (masked ID: ' +
          maskNationalId(imgContract.national_id) +
          ')'
      });

      return jsonResponse_({
        ok: true,
        data: {
          contract_id: imgContract.contract_id,
          mime_type: filePayload.mime_type,
          data_url: filePayload.data_url,
          retrieved_at: retrievedAt,
          retrieved_by: idViewerSession.sub
        }
      });
    }

    if (action === 'submitLandlordSignatureAdmin') {
      var signSession = requireAdmin(sessionToken);
      return jsonResponse_({
        ok: true,
        data: handleSubmitLandlordSignature_(payload, signSession.sub)
      });
    }

    if (action === 'returnContractForRevisionAdmin') {
      var revSession = requireAdmin(sessionToken);
      return jsonResponse_({
        ok: true,
        data: handleReturnContractForRevision_(payload, revSession.sub)
      });
    }

    if (action === 'listRoomsAdmin') {
      requireAdmin(sessionToken);
      return jsonResponse_({ ok: true, data: listRooms_() });
    }

    if (action === 'upsertRoomAdmin') {
      var roomSession = requireAdmin(sessionToken);
      var roomPayload = (payload && payload.room) ? payload.room : payload;
      return jsonResponse_({ ok: true, data: upsertRoom_(roomPayload, roomSession.sub) });
    }

    if (action === 'updateDormSettingsAdmin') {
      var settingsSession = requireAdmin(sessionToken);
      var settingsPayload = (payload && payload.settings) ? payload.settings : payload;
      return jsonResponse_({ ok: true, data: updateDormSettings_(settingsPayload, settingsSession.sub) });
    }

    if (action === 'listAuditLogsAdmin') {
      requireAdmin(sessionToken);
      return jsonResponse_({ ok: true, data: listAuditLogs_() });
    }

    if (action === 'listPurgeLogsAdmin') {
      requireAdmin(sessionToken);
      return jsonResponse_({ ok: true, data: listPurgeLogs_() });
    }

    if (action === 'purgeTestDataAdmin') {
      var purgeSession = requireAdmin(sessionToken);
      var purgeResult = purgeTestData({
        forceAllTestData: payload && payload.forceAllTestData === true,
        retentionDays: payload && payload.retentionDays,
        reason: payload && payload.reason,
        actorId: purgeSession.sub
      });
      return jsonResponse_({ ok: true, data: purgeResult });
    }

    return jsonResponse_({
      ok: false,
      status: 400,
      error: 'Unknown action: ' + action,
      message: 'ไม่พบ action ที่ร้องขอ'
    });
  } catch (err) {
    var statusCode = (err && err.status) ? err.status : 500;
    var errMsg = (err && err.message) ? err.message : String(err);
    Logger.log('doPost error [' + action + ' / ' + statusCode + ']: ' + errMsg);
    var errorBody = {
      ok: false,
      status: statusCode,
      error: errMsg,
      message: errMsg
    };
    if (action === 'botnoiCreateContract' || action === 'createContractFromChatbot') {
      errorBody.Result = 'Error';
      errorBody.reply_text = errMsg;
    }
    return jsonResponse_(errorBody);
  }
}

/**
 * Process tenant e-signature submission:
 * strictly enforces status === 'pending_tenant_sign' and acceptedTerms === true.
 * @param {Object} payload
 * @returns {Object}
 */
function handleSubmitTenantSignature_(payload) {
  var data = payload || {};
  var token = String(data.token || '').trim();
  if (!token) {
    throw { status: 400, message: 'กรุณาระบุ token ของสัญญาเช่า' };
  }
  if (data.acceptedTerms !== true) {
    throw { status: 400, message: 'กรุณายืนยันการอ่านและยอมรับข้อกำหนดในสัญญาก่อนลงนาม' };
  }
  assertValidSignatureDataUrl_(data.signatureBase64);

  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var contract = findContractByToken_(token);
    if (!contract) {
      throw { status: 404, message: 'ไม่พบสัญญาเช่าตามลิงก์ที่ระบุ' };
    }
    if (contract.status !== 'pending_tenant_sign') {
      throw {
        status: 400,
        message: 'สัญญานี้ไม่อยู่ในสถานะรอผู้เช่าลงนาม (สถานะปัจจุบัน: ' + contract.status + ')'
      };
    }

    var nowIso = new Date().toISOString();
    contract.tenant_signature_base64 = String(data.signatureBase64).trim();
    contract.tenant_signed_at = nowIso;
    contract.revision_note = '';
    contract.status = 'pending_admin_sign';
    contract.updated_at = nowIso;

    saveContract_(contract);

    appendAuditLog({
      actor_role: 'tenant',
      actor_id: contract.line_user_id || contract.contract_id,
      action: 'TENANT_SIGN_CONTRACT',
      contract_id: contract.contract_id,
      details: 'Tenant signed contract ' + contract.contract_id + ' (accepted terms = true)'
    });

    return sanitizeContractForTenantToken(contract);
  } finally {
    lock.releaseLock();
  }
}

/**
 * Process landlord counter-signature:
 * strictly enforces tenant-first order (status === 'pending_admin_sign'),
 * stamps landlord_signed_at, computes SHA-256 integrity_hash, transitions to completed.
 * @param {Object} payload
 * @param {string} actorId
 * @returns {Object}
 */
function handleSubmitLandlordSignature_(payload, actorId) {
  var data = payload || {};
  var contractId = String(data.contractId || data.contract_id || '').trim();
  if (!contractId) {
    throw { status: 400, message: 'กรุณาระบุเลขที่สัญญา (contractId)' };
  }
  assertValidSignatureDataUrl_(data.signatureBase64);

  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var contract = findContractById_(contractId);
    if (!contract) {
      throw { status: 404, message: 'ไม่พบสัญญาเช่าเลขที่ ' + contractId };
    }
    if (
      contract.status !== 'pending_admin_sign' ||
      !contract.tenant_signature_base64 ||
      !contract.tenant_signed_at
    ) {
      throw {
        status: 400,
        message: 'ไม่สามารถลงนามได้: ผู้เช่าต้องลงนามก่อนผู้ให้เช่าเสมอ (สถานะปัจจุบัน: ' + contract.status + ')'
      };
    }

    var dorm = getDormSettings_();
    var landlordName = String(data.landlordName || dorm.landlord_name || 'ผู้ดูแลหอพัก').trim();
    var nowIso = new Date().toISOString();

    contract.landlord_name = landlordName;
    contract.landlord_signature_base64 = String(data.signatureBase64).trim();
    contract.landlord_signed_at = nowIso;
    contract.status = 'completed';
    contract.updated_at = nowIso;
    contract.integrity_hash = computeContractIntegrityHash(contract);

    saveContract_(contract);

    appendAuditLog({
      actor_role: 'admin',
      actor_id: actorId || 'admin',
      action: 'LANDLORD_SIGN_CONTRACT',
      contract_id: contract.contract_id,
      details:
        'Landlord counter-signed contract ' +
        contract.contract_id +
        ' as ' +
        landlordName +
        ', hash=' +
        contract.integrity_hash.substring(0, 16) +
        '...'
    });

    return contract;
  } finally {
    lock.releaseLock();
  }
}

/**
 * Return a contract back to pending_tenant_sign with a revision note for the tenant to review/re-sign.
 * @param {Object} payload
 * @param {string} actorId
 * @returns {Object}
 */
function handleReturnContractForRevision_(payload, actorId) {
  var data = payload || {};
  var contractId = String(data.contractId || data.contract_id || '').trim();
  var reason = String(data.reason || '').trim();
  if (!contractId) {
    throw { status: 400, message: 'กรุณาระบุเลขที่สัญญา (contractId)' };
  }
  if (!reason) {
    throw { status: 400, message: 'กรุณาระบุเหตุผลในการส่งคืนแก้ไข (reason)' };
  }

  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var contract = findContractById_(contractId);
    if (!contract) {
      throw { status: 404, message: 'ไม่พบสัญญาเช่าเลขที่ ' + contractId };
    }
    if (contract.status === 'completed' || contract.status === 'purged') {
      throw { status: 400, message: 'ไม่สามารถส่งคืนแก้ไขสัญญาที่เสร็จสมบูรณ์หรือถูกลบแล้ว' };
    }

    var nowIso = new Date().toISOString();
    contract.status = 'pending_tenant_sign';
    contract.revision_note = reason;
    contract.tenant_signature_base64 = '';
    contract.tenant_signed_at = '';
    contract.landlord_signature_base64 = '';
    contract.landlord_signed_at = '';
    contract.integrity_hash = '';
    contract.updated_at = nowIso;

    saveContract_(contract);

    appendAuditLog({
      actor_role: 'admin',
      actor_id: actorId || 'admin',
      action: 'RETURN_FOR_REVISION',
      contract_id: contract.contract_id,
      details: 'Returned contract for tenant revision. Reason: ' + reason
    });

    return sanitizeContractForList(contract);
  } finally {
    lock.releaseLock();
  }
}
