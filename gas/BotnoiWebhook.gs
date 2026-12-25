/**
 * BotnoiWebhook.gs
 * Handles incoming requests from Botnoi SME Platform (console.botnoi.ai) and the Web Chatbot Simulator.
 * Returns flat top-level JSON compatible with Botnoi variable substitution (e.g., <<Api_สร้างสัญญาเช่า.contract_url>>).
 */

var STATUS_LABELS_TH = {
  pending_tenant_sign: 'รอผู้เช่าตรวจสอบและลงนาม',
  pending_admin_sign: 'ผู้เช่าลงนามแล้ว (รอผู้ดูแลหอพักลงนาม)',
  completed: 'เสร็จสมบูรณ์',
  purged: 'ลบข้อมูลตามนโยบาย PDPA แล้ว'
};

/**
 * Build the tenant signing HashRouter URL using configured WEB_APP_BASE_URL.
 * @param {string} contractToken
 * @returns {string}
 */
function buildContractSigningUrl_(contractToken) {
  var props = PropertiesService.getScriptProperties();
  var baseUrl = String(props.getProperty('WEB_APP_BASE_URL') || 'https://your-username.github.io/dorm-contract-system')
    .trim()
    .replace(/\/+$/, '');
  return baseUrl + '/#/contract/' + encodeURIComponent(String(contractToken || ''));
}

/**
 * Validate a Thai phone number (mobile 06/08/09 + 8 digits or landline 0[2-9] + 7-8 digits).
 * @param {string} phone
 * @returns {boolean}
 */
function validatePhoneGas_(phone) {
  var digits = stripDigits_(phone);
  return /^0[689]\d{8}$/.test(digits) || /^0[2-9]\d{7,8}$/.test(digits);
}

/**
 * Validate email ('-' allowed when tenant opts out).
 * @param {string} email
 * @returns {boolean}
 */
function validateEmailGas_(email) {
  var clean = String(email === undefined || email === null ? '' : email).trim();
  if (clean === '-' || clean === '') {
    return true;
  }
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean);
}

/**
 * Create a draft dormitory contract from Botnoi API Object / Chatbot Simulator.
 * - Verifies optional BOTNOI_WEBHOOK_SECRET if configured AND provided (or if REQUIRE_WEBHOOK_SECRET === 'true')
 * - Enforces PDPA consent (true or 'ยินยอม')
 * - Validates Thai National ID (mod-11 checksum)
 * - Looks up authoritative rent/deposit/utility rates from the Rooms tab (never trusts client values)
 * - Computes end_date = start_date + lease_months - 1 day
 * - Stores ID card image in Private Drive (Access.PRIVATE, Permission.NONE)
 * - Writes row under LockService.getScriptLock()
 * - Returns flat top-level JSON with Result: "Added"
 *
 * @param {Object} payload
 * @param {string=} queryWebhookSecret Optional webhook secret from URL query parameter
 * @returns {Object} Flat Botnoi-compatible JSON response
 */
function handleBotnoiCreateContract(payload, queryWebhookSecret) {
  var data = payload || {};
  var props = PropertiesService.getScriptProperties();

  // 1. Optional BOTNOI_WEBHOOK_SECRET verification
  var configuredSecret = String(props.getProperty('BOTNOI_WEBHOOK_SECRET') || '').trim();
  var providedSecret = String(
    queryWebhookSecret || data.webhook_secret || ''
  ).trim();
  var strictSecret = String(props.getProperty('REQUIRE_WEBHOOK_SECRET') || '').toLowerCase() === 'true';

  if (configuredSecret) {
    if (strictSecret && !providedSecret) {
      throw { status: 401, message: 'Unauthorized: ต้องส่ง webhook_secret ให้ถูกต้อง' };
    }
    if (providedSecret && !constantTimeEquals(providedSecret, configuredSecret)) {
      throw { status: 401, message: 'Unauthorized: webhook_secret ไม่ถูกต้อง' };
    }
  }

  // 2. Enforce PDPA consent
  var rawConsent = data.pdpa_consent;
  var consentGranted =
    rawConsent === true ||
    rawConsent === 'true' ||
    rawConsent === 'TRUE' ||
    String(rawConsent || '').trim() === 'ยินยอม';
  if (!consentGranted) {
    throw {
      status: 400,
      message: 'จำเป็นต้องได้รับความยินยอม PDPA (pdpa_consent) ก่อนเก็บข้อมูลและสร้างสัญญาเช่า'
    };
  }

  // 3. Validate Thai National ID (MOI mod-11 checksum)
  var nationalIdDigits = stripDigits_(data.national_id);
  if (!validateThaiNationalId(nationalIdDigits)) {
    throw { status: 400, message: 'เลขประจำตัวประชาชน 13 หลักไม่ถูกต้องตามหลักตรวจสอบ (mod-11)' };
  }

  // 4. Validate core required fields
  var prefix = String(data.prefix || '').trim();
  var fullName = String(data.full_name || '').trim();
  var phoneDigits = stripDigits_(data.phone);
  var email = String(data.email || '-').trim() || '-';
  var registeredAddress = String(data.registered_address || '').trim();
  var emergencyName = String(data.emergency_name || '').trim();
  var emergencyPhoneDigits = stripDigits_(data.emergency_phone || '');
  var roomNumber = String(data.room_number || '').trim();
  var leaseMonths = parseInt(data.lease_months, 10);
  var startDate = String(data.start_date || '').trim();
  var lineUserId = String(data.line_user_id || data.user_id || 'web-simulator').trim();
  var isTestData = toBoolean_(data.is_test_data);

  if (!fullName) {
    throw { status: 400, message: 'กรุณาระบุชื่อ-นามสกุลผู้เช่า (full_name)' };
  }
  if (!validatePhoneGas_(phoneDigits)) {
    throw { status: 400, message: 'รูปแบบเบอร์โทรศัพท์ผู้เช่าไม่ถูกต้อง' };
  }
  if (!validateEmailGas_(email)) {
    throw { status: 400, message: 'รูปแบบอีเมลไม่ถูกต้อง' };
  }
  if (!registeredAddress) {
    throw { status: 400, message: 'กรุณาระบุที่อยู่ตามทะเบียนบ้าน (registered_address)' };
  }
  if (emergencyPhoneDigits && !validatePhoneGas_(emergencyPhoneDigits)) {
    throw { status: 400, message: 'รูปแบบเบอร์ผู้ติดต่อฉุกเฉินไม่ถูกต้อง' };
  }
  if (!roomNumber) {
    throw { status: 400, message: 'กรุณาระบุหมายเลขห้องพัก (room_number)' };
  }
  if (isNaN(leaseMonths) || leaseMonths <= 0 || leaseMonths > 120) {
    throw { status: 400, message: 'ระยะเวลาสัญญา (lease_months) ไม่ถูกต้อง' };
  }

  // 5. Compute lease end date
  var endDate = calculateLeaseEndDateGas(startDate, leaseMonths);

  // 6. Lock critical section: lookup authoritative room rates, allocate ID, store Drive image, append row
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var room = getRoomByNumber_(roomNumber);
    if (!room) {
      throw { status: 404, message: 'ไม่พบห้องพักหมายเลข ' + roomNumber + ' ในระบบ' };
    }
    if (room.status !== 'available') {
      throw { status: 400, message: 'ห้องพักหมายเลข ' + roomNumber + ' ไม่ว่างในขณะนี้ (สถานะ: ' + room.status + ')' };
    }

    var contractId = nextContractId_();
    var contractToken = generateContractToken_();
    var nowIso = new Date().toISOString();

    var imageUrl = data.id_card_image_url || data.image_url || '';
    var lineMessageId = data.id_card_message_id || data.line_message_id || data.message_id || '';
    var base64Data = data.id_card_base64 || data.image_base64 || '';

    var idCardDriveFileId = '';
    if (imageUrl || lineMessageId || base64Data) {
      idCardDriveFileId = savePrivateIdCardImage({
        contractId: contractId,
        imageUrl: imageUrl,
        lineMessageId: lineMessageId,
        base64Data: base64Data
      });
    }

    var dorm = getDormSettings_();

    // Always use authoritative pricing from Rooms tab — never client-supplied values!
    var contractRecord = {
      contract_id: contractId,
      contract_token: contractToken,
      status: 'pending_tenant_sign',
      is_test_data: isTestData,
      pdpa_consent: true,
      pdpa_consent_at: nowIso,
      line_user_id: lineUserId,
      prefix: prefix,
      full_name: fullName,
      national_id: nationalIdDigits,
      phone: phoneDigits,
      email: email,
      registered_address: registeredAddress,
      emergency_name: emergencyName,
      emergency_phone: emergencyPhoneDigits,
      room_number: room.room_number,
      monthly_rent: room.monthly_rent,
      security_deposit: room.security_deposit,
      advance_rent: room.advance_rent,
      water_rate: room.water_rate,
      electric_rate: room.electric_rate,
      lease_months: leaseMonths,
      start_date: startDate,
      end_date: endDate,
      id_card_drive_file_id: idCardDriveFileId,
      tenant_signature_base64: '',
      tenant_signed_at: '',
      landlord_name: dorm.landlord_name || '',
      landlord_signature_base64: '',
      landlord_signed_at: '',
      pdf_drive_file_id: '',
      integrity_hash: '',
      revision_note: '',
      created_at: nowIso,
      updated_at: nowIso
    };

    appendRowObject_(SHEET_NAMES.CONTRACTS, contractRecord, CONTRACT_HEADERS, CONTRACT_TEXT_FIELDS);

    appendAuditLog({
      actor_role: 'botnoi',
      actor_id: lineUserId,
      action: 'CREATE_CONTRACT_CHATBOT',
      contract_id: contractId,
      details:
        'Created draft contract for room ' +
        room.room_number +
        ', ID=' +
        maskNationalId(nationalIdDigits) +
        ', test=' +
        isTestData +
        ', id_card_saved=' +
        Boolean(idCardDriveFileId)
    });

    var contractUrl = buildContractSigningUrl_(contractToken);
    var replyText =
      'สร้างร่างสัญญาเช่าเรียบร้อยแล้ว\n' +
      'เลขที่สัญญา: ' + contractId + '\n' +
      'ห้องพัก: ' + room.room_number + '\n' +
      'ค่าเช่า: ' + room.monthly_rent + ' บาท/เดือน\n' +
      'เงินประกัน: ' + room.security_deposit + ' บาท\n' +
      'ระยะเวลา: ' + startDate + ' ถึง ' + endDate + '\n' +
      'กรุณาตรวจสอบและลงลายมือชื่อที่ลิงก์:\n' + contractUrl;

    // Flat top-level JSON specifically designed for Botnoi SME Platform API Objects
    return {
      Result: 'Added',
      ok: true,
      contract_id: contractId,
      contract_token: contractToken,
      contract_url: contractUrl,
      room_number: room.room_number,
      monthly_rent: room.monthly_rent,
      security_deposit: room.security_deposit,
      start_date: startDate,
      end_date: endDate,
      reply_text: replyText
    };
  } finally {
    lock.releaseLock();
  }
}

/**
 * Look up contract status and signing URL by line_user_id or contract_id.
 * Safe for public / Botnoi GET API Object use (never returns raw national_id or Drive file ID).
 * @param {{ line_user_id?: string, user_id?: string, contract_id?: string }} query
 * @returns {Object}
 */
function handleCheckStatus(query) {
  var q = query || {};
  var contractId = String(q.contract_id || '').trim();
  var lineUserId = String(q.line_user_id || q.user_id || '').trim();

  if (!contractId && !lineUserId) {
    throw { status: 400, message: 'กรุณาระบุ line_user_id หรือ contract_id เพื่อตรวจสอบสถานะ' };
  }

  var contract = contractId
    ? findContractById_(contractId)
    : findLatestContractByLineUserId_(lineUserId);

  if (!contract) {
    return {
      ok: true,
      found: false,
      contract_id: '',
      status: 'not_found',
      status_th: 'ไม่พบข้อมูลสัญญา',
      room_number: '',
      start_date: '',
      end_date: '',
      contract_url: '',
      reply_text: 'ไม่พบข้อมูลสัญญาเช่าในระบบ กรุณาพิมพ์ "เริ่มทำสัญญาเช่า" เพื่อสร้างสัญญาใหม่ครับ'
    };
  }

  var statusTh = STATUS_LABELS_TH[contract.status] || contract.status;
  var contractUrl = buildContractSigningUrl_(contract.contract_token);
  var replyText =
    'สถานะสัญญาเช่าเลขที่ ' + contract.contract_id + '\n' +
    'ห้องพัก: ' + contract.room_number + '\n' +
    'สถานะ: ' + statusTh + '\n' +
    'ระยะเวลา: ' + contract.start_date + ' ถึง ' + contract.end_date + '\n' +
    'เปิดดู/ดำเนินการต่อได้ที่:\n' + contractUrl;

  return {
    ok: true,
    found: true,
    contract_id: contract.contract_id,
    status: contract.status,
    status_th: statusTh,
    room_number: contract.room_number,
    start_date: contract.start_date,
    end_date: contract.end_date,
    contract_url: contractUrl,
    reply_text: replyText
  };
}
