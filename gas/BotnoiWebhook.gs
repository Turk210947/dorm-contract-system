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

var DEFAULT_WEB_APP_BASE_URL = 'https://turk210947.github.io/dorm-contract-system';

/**
 * Clean a Botnoi parameter value: trim whitespace and normalize literal 'null', 'undefined',
 * 'none' (case-insensitive) and unreplaced '<<...>>' placeholders to ''.
 * @param {*} val
 * @returns {string}
 */
function cleanBotnoiParam_(val) {
  if (val === undefined || val === null) {
    return '';
  }
  var clean = String(val).trim();
  if (!clean) {
    return '';
  }
  var lower = clean.toLowerCase();
  if (lower === 'null' || lower === 'undefined' || lower === 'none') {
    return '';
  }
  if (/^<<[^>]*>>$/.test(clean)) {
    return '';
  }
  return clean;
}

/**
 * Normalize an ISO-like date YYYY-MM-DD, converting Buddhist Era years (25xx) to Gregorian (25xx - 543).
 * @param {string} dateStr
 * @returns {string}
 */
function normalizeIsoDateGas_(dateStr) {
  var clean = cleanBotnoiParam_(dateStr);
  var match = /^(\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.exec(clean);
  if (!match) {
    return clean;
  }
  var year = parseInt(match[1], 10);
  if (year >= 2500 && year <= 2599) {
    year -= 543;
  }
  return String(year) + '-' + match[2] + '-' + match[3];
}

/**
 * Append role-prefixed lines from a single structured chat turn into outLines.
 * Prefixing every line of a multi-line bot message prevents bot PDPA prompts
 * containing "หรือไม่ยินยอม" from being parsed as user consent decisions.
 * @param {*} roleRaw
 * @param {*} textRaw
 * @param {string[]} outLines
 */
function appendTurnLines_(roleRaw, textRaw, outLines) {
  var role = String(roleRaw === undefined || roleRaw === null ? '' : roleRaw).trim();
  var prefix = '';
  if (/^(user|human|customer|client|ผู้ใช้|ผู้เช่า)$/i.test(role)) {
    prefix = 'User: ';
  } else if (/^(assistant|bot|agent|model|ai|system|บอท)$/i.test(role)) {
    prefix = 'Bot: ';
  }
  var text = '';
  if (Array.isArray(textRaw)) {
    var joined = [];
    for (var ti = 0; ti < textRaw.length; ti++) {
      var part = textRaw[ti];
      if (typeof part === 'string') {
        joined.push(part);
      } else if (part && typeof part === 'object' && part.text !== undefined) {
        joined.push(String(part.text));
      }
    }
    text = joined.join('\n');
  } else if (textRaw !== undefined && textRaw !== null) {
    text = String(textRaw);
  }
  if (!text) {
    return;
  }
  var splitLines = text.split(/\r?\n/);
  for (var li = 0; li < splitLines.length; li++) {
    var singleLine = splitLines[li].trim();
    if (singleLine) {
      outLines.push(prefix + singleLine);
    }
  }
}

/**
 * Recursively walk a parsed JSON conversation history array/object and emit role-prefixed lines.
 * @param {*} node
 * @param {string[]} outLines
 */
function walkHistoryNode_(node, outLines) {
  if (!node) {
    return;
  }
  if (Array.isArray(node)) {
    for (var i = 0; i < node.length; i++) {
      walkHistoryNode_(node[i], outLines);
    }
    return;
  }
  if (typeof node === 'object') {
    var container = node.messages || node.history || node.turns || node.items || node.data;
    if (Array.isArray(container)) {
      walkHistoryNode_(container, outLines);
      return;
    }
    var roleVal =
      node.role || node.sender || node.speaker || node.author || node.from || node.type || '';
    var textVal =
      node.content !== undefined ? node.content :
      node.message !== undefined ? node.message :
      node.text !== undefined ? node.text :
      node.value !== undefined ? node.value :
      node.reply !== undefined ? node.reply :
      node.utterance !== undefined ? node.utterance :
      node.parts !== undefined ? node.parts : '';
    if (textVal !== '') {
      appendTurnLines_(roleVal, textVal, outLines);
    }
  }
}

/**
 * Normalize Botnoi contract_history (plain multiline string, JSON array/object,
 * stringified JSON array, or loose unescaped-quote JSON array) into role-prefixed text.
 * Rejects coerced "[object Object],[object Object]" strings to ''.
 * @param {*} historyInput
 * @returns {string}
 */
function normalizeContractHistoryToText_(historyInput) {
  if (historyInput === undefined || historyInput === null) {
    return '';
  }
  if (typeof historyInput === 'object') {
    var objLines = [];
    walkHistoryNode_(historyInput, objLines);
    return objLines.join('\n');
  }
  var clean = cleanBotnoiParam_(historyInput);
  if (!clean) {
    return '';
  }
  if (/^(?:\[object Object\],?\s*)+$/i.test(clean)) {
    return '';
  }
  if (clean.charAt(0) === '[' || clean.charAt(0) === '{') {
    var parsed = null;
    try {
      parsed = JSON.parse(clean);
    } catch (_e1) {
      try {
        parsed = JSON.parse(clean.replace(/\r?\n/g, '\\n'));
      } catch (_e2) {
        parsed = null;
      }
    }
    if (parsed !== null && typeof parsed === 'object') {
      var parsedLines = [];
      walkHistoryNode_(parsed, parsedLines);
      return parsedLines.join('\n');
    }
    // Fallback regex extractor for unescaped-quote JSON-like message arrays
    var segments = clean.split(/\}\s*,\s*\{/);
    var fallbackLines = [];
    for (var si = 0; si < segments.length; si++) {
      var seg = segments[si];
      var rMatch = /"(?:role|sender|speaker|author|from|type)"\s*:\s*"([^"]*)"/i.exec(seg);
      var cMatch = /"(?:content|message|text|value|reply|utterance)"\s*:\s*"([\s\S]*)"\s*[\}\]]?\s*$/i.exec(seg);
      if (cMatch) {
        appendTurnLines_(rMatch ? rMatch[1] : '', cMatch[1], fallbackLines);
      }
    }
    if (fallbackLines.length > 0) {
      return fallbackLines.join('\n');
    }
  }
  return clean;
}

/**
 * Extract contract slots from Botnoi's Collect Historical Messages To Parameter text or JSON array.
 * - Turn-boundary slicing: slices strictly AFTER the last occurrence of /DC-\d{4}-\d{4}/g or
 *   'สร้างร่างสัญญาเช่าเรียบร้อยแล้ว' so consecutive contracts never reuse old fields.
 * - Supports both labeled summary lines and natural user turns (mod-11 National ID, Thai phones,
 *   email or '-', rooms 101..303, lease 6/12, ISO dates with BE 25xx->CE conversion, https:// image
 *   URLs, and latest PDPA consent choice).
 * @param {*} historyText
 * @returns {Object}
 */
function extractSlotsFromContractHistory_(historyText) {
  var raw = normalizeContractHistoryToText_(historyText);
  if (!raw) {
    return {};
  }

  // 1. Turn-boundary slicing after the last completed contract marker
  var cutIndex = 0;
  var idRegex = /DC-\d{4}-\d{4}/g;
  var idMatch;
  while ((idMatch = idRegex.exec(raw)) !== null) {
    var afterId = idMatch.index + idMatch[0].length;
    if (afterId > cutIndex) {
      cutIndex = afterId;
    }
  }
  var marker = 'สร้างร่างสัญญาเช่าเรียบร้อยแล้ว';
  var markerIdx = raw.lastIndexOf(marker);
  if (markerIdx !== -1) {
    var afterMarker = markerIdx + marker.length;
    if (afterMarker > cutIndex) {
      cutIndex = afterMarker;
    }
  }
  var sliced = cutIndex > 0 ? raw.substring(cutIndex) : raw;

  var result = {};
  var lines = sliced.split(/\r?\n/);

  // Track if we are still inside the previous contract's bot confirmation footer
  var inOldBotSummary = cutIndex > 0;
  var userLines = [];

  for (var i = 0; i < lines.length; i++) {
    var line = lines[i].trim();
    if (!line) {
      continue;
    }

    // Detect explicit role prefixes
    var isUserTurn = /^(user|ผู้ใช้|ผู้เช่า|customer)\s*[:：]/i.test(line);
    var isBotTurn = /^(bot|assistant|agent|บอท|ai)\s*[:：]/i.test(line);
    var content = line.replace(/^(user|ผู้ใช้|ผู้เช่า|customer|bot|assistant|agent|บอท|ai)\s*[:：]\s*/i, '');
    content = content.replace(/^[-*•]\s*/, '').replace(/\*\*/g, '').replace(/`/g, '').trim();

    // Skip leftover footer lines from the prior contract's confirmation message
    var isOldFooterLine =
      /^(เลขที่สัญญา|ค่าเช่า|เงินประกัน|กรุณาตรวจสอบและลงลายมือชื่อที่ลิงก์)\s*[:：]/.test(content) ||
      /^ระยะเวลา\s*[:：]\s*\d{4}-\d{2}-\d{2}\s*ถึง\s*\d{4}-\d{2}-\d{2}/.test(content) ||
      /^https?:\/\/\S*#\/contract\//i.test(content);

    if (inOldBotSummary) {
      if (isUserTurn) {
        inOldBotSummary = false;
      } else if (isOldFooterLine || /^ห้องพัก\s*[:：]\s*[1-3]0[1-9]$/.test(content)) {
        continue;
      } else {
        inOldBotSummary = false;
      }
    } else if (isOldFooterLine && !isUserTurn) {
      continue;
    }

    // 2. Check labeled summary lines (always take the latest occurrence after boundary)
    var labelMatch = /^([^:：]+)\s*[:：]\s*(.*)$/.exec(content);
    var matchedLabel = false;
    if (labelMatch) {
      var label = labelMatch[1].trim();
      var value = cleanBotnoiParam_(labelMatch[2]);
      if (label === 'ความยินยอม PDPA' || /^pdpa/i.test(label)) {
        if (value) {
          if (/(ไม่ยินยอม|decline)/i.test(value)) {
            result.pdpa_consent = 'ไม่ยินยอม';
            result.pdpa_declined = true;
          } else if (/(ยินยอม|accept)/i.test(value)) {
            result.pdpa_consent = 'ยินยอม';
            result.pdpa_declined = false;
          }
        }
        matchedLabel = true;
      } else if (label === 'คำนำหน้า') {
        if (value) result.prefix = value;
        matchedLabel = true;
      } else if (label === 'ชื่อ-นามสกุล') {
        if (value) result.full_name = value;
        matchedLabel = true;
      } else if (label === 'เลขบัตรประชาชน') {
        if (value) result.national_id = value;
        matchedLabel = true;
      } else if (label === 'เบอร์โทร') {
        if (value) result.phone = value;
        matchedLabel = true;
      } else if (label === 'อีเมล') {
        if (value) result.email = value;
        matchedLabel = true;
      } else if (label === 'ที่อยู่ตามทะเบียนบ้าน') {
        if (value) result.registered_address = value;
        matchedLabel = true;
      } else if (label === 'ผู้ติดต่อฉุกเฉิน') {
        if (value) result.emergency_name = value;
        matchedLabel = true;
      } else if (label === 'เบอร์ฉุกเฉิน') {
        if (value) result.emergency_phone = value;
        matchedLabel = true;
      } else if (label === 'ห้องพัก') {
        if (value) {
          var roomLabelMatch = /([1-3]0[1-9])/.exec(value);
          result.room_number = roomLabelMatch ? roomLabelMatch[1] : value;
        }
        matchedLabel = true;
      } else if (label === 'ระยะเวลาเช่า') {
        if (value) {
          var leaseLabelMatch = /(6|12|\d+)/.exec(value);
          result.lease_months = leaseLabelMatch ? leaseLabelMatch[1] : value;
        }
        matchedLabel = true;
      } else if (label === 'วันเริ่มสัญญา') {
        if (value) result.start_date = normalizeIsoDateGas_(value);
        matchedLabel = true;
      } else if (label === 'รูปบัตร') {
        if (value && /^https?:\/\//i.test(value)) {
          result.id_card_image_url = value;
        }
        matchedLabel = true;
      }
    }

    if (!isBotTurn && !matchedLabel && content) {
      userLines.push(content);
    }
  }

  // 3. Natural user turns extraction (fills any fields not provided via labeled lines,
  //    and tracks latest consent decision)
  var userText = userLines.join('\n');

  // PDPA consent: evaluate latest explicit choice (ignore prompt lines mentioning both)
  for (var ui = 0; ui < userLines.length; ui++) {
    var uLine = userLines[ui];
    var hasDecline = /(ไม่ยินยอม|decline)/i.test(uLine);
    var hasAccept = /(?:^|[^่])ยินยอม|accept/i.test(uLine);
    if (hasDecline && hasAccept) {
      // Likely a prompt listing both options; check which occurs last only if short choice
      var cRegex = /(ไม่ยินยอม|decline|ยินยอม|accept)/gi;
      var cm;
      var lastChoice = '';
      if (uLine.length <= 40) {
        while ((cm = cRegex.exec(uLine)) !== null) {
          lastChoice = cm[1].toLowerCase();
        }
        if (lastChoice === 'ไม่ยินยอม' || lastChoice === 'decline') {
          result.pdpa_consent = 'ไม่ยินยอม';
          result.pdpa_declined = true;
        } else if (lastChoice === 'ยินยอม' || lastChoice === 'accept') {
          result.pdpa_consent = 'ยินยอม';
          result.pdpa_declined = false;
        }
      }
      continue;
    }
    if (hasDecline) {
      result.pdpa_consent = 'ไม่ยินยอม';
      result.pdpa_declined = true;
    } else if (hasAccept) {
      result.pdpa_consent = 'ยินยอม';
      result.pdpa_declined = false;
    }
  }

  // Inline comma-separated Thai prose (without colons) & standalone prefix / emergency turns
  var fallback = {};
  for (var fi = 0; fi < userLines.length; fi++) {
    var rawUserLine = userLines[fi];
    var standalonePrefixMatch = /^(นาย|นางสาว|นาง)$/.exec(rawUserLine);
    if (standalonePrefixMatch) {
      fallback.prefix = standalonePrefixMatch[1];
      continue;
    }

    var slashEmergencyMatch = /^([ก-๙a-zA-Z\s().]{2,80}?)\s*\/\s*(0[2-9](?:[-\s]?\d){7,8})$/.exec(rawUserLine);
    if (slashEmergencyMatch) {
      var slashPhone = stripDigits_(slashEmergencyMatch[2]);
      if (validatePhoneGas_(slashPhone)) {
        fallback.emergency_name = slashEmergencyMatch[1].trim();
        fallback.emergency_phone = slashPhone;
        continue;
      }
    }

    if (rawUserLine.indexOf(',') !== -1) {
      var clauses = rawUserLine.split(/\s*,\s*/);
      for (var ci = 0; ci < clauses.length; ci++) {
        var clause = clauses[ci].trim();
        if (ci === 0) {
          clause = clause.replace(/^[^:：]+[:：]\s*/, '').trim();
        }
        var pfxMatch = /^คำนำหน้า\s*[:：]?\s*(นาย|นางสาว|นาง)(?:\s|$)/.exec(clause);
        if (pfxMatch) {
          fallback.prefix = pfxMatch[1];
          continue;
        }
        var fnMatch = /^ชื่อ-?นามสกุล\s*[:：]?\s*(.+)$/.exec(clause);
        if (fnMatch) {
          fallback.full_name = cleanBotnoiParam_(fnMatch[1]);
          continue;
        }
        var addrMatch = /^ที่อยู่ตามทะเบียนบ้าน\s*[:：]?\s*(.+)$/.exec(clause);
        if (addrMatch) {
          fallback.registered_address = cleanBotnoiParam_(addrMatch[1]);
          continue;
        }
        var emgMatch = /^ผู้ติดต่อฉุกเฉิน\s*[:：]?\s*(.+?)(?:\s*(?:เบอร์(?:โทร|ฉุกเฉิน)?|โทร|\/)\s*[:：]?\s*(0[2-9](?:[-\s]?\d){7,8}))?$/.exec(clause);
        if (emgMatch) {
          var emgName = cleanBotnoiParam_(emgMatch[1]);
          if (emgName) fallback.emergency_name = emgName;
          if (emgMatch[2]) {
            var emgDigits = stripDigits_(emgMatch[2]);
            if (validatePhoneGas_(emgDigits)) fallback.emergency_phone = emgDigits;
          }
          continue;
        }
      }
    }
  }
  if (!result.prefix && fallback.prefix) result.prefix = fallback.prefix;
  if (!result.full_name && fallback.full_name) result.full_name = fallback.full_name;
  if (!result.registered_address && fallback.registered_address) {
    result.registered_address = fallback.registered_address;
  }
  if (!result.emergency_name && fallback.emergency_name) {
    result.emergency_name = fallback.emergency_name;
  }
  if (!result.emergency_phone && fallback.emergency_phone) {
    result.emergency_phone = fallback.emergency_phone;
  }

  // 13-digit mod-11 National ID
  if (!result.national_id) {
    var nidRegex = /(?:\b|^)(\d{13}|\d-\d{4}-\d{5}-\d{2}-\d)(?:\b|$)/g;
    var nidMatch;
    while ((nidMatch = nidRegex.exec(userText)) !== null) {
      var candidateDigits = stripDigits_(nidMatch[1]);
      if (validateThaiNationalId(candidateDigits)) {
        result.national_id = candidateDigits;
      }
    }
  }

  // Thai phones 0[2-9]\d{7,8} (supporting optional dashes/spaces)
  if (!result.phone || !result.emergency_phone) {
    var phoneRegex = /(?:^|[^\d])(0[2-9](?:[-\s]?\d){7,8})(?=[^\d]|$)/g;
    var phones = [];
    var pm;
    while ((pm = phoneRegex.exec(userText)) !== null) {
      var pDigits = stripDigits_(pm[1]);
      if (validatePhoneGas_(pDigits)) {
        phones.push(pDigits);
      }
    }
    if (!result.phone && phones.length >= 1) {
      result.phone = phones[0];
    }
    if (!result.emergency_phone && phones.length >= 2) {
      // Pick the latest phone distinct from tenant phone if available
      for (var pi = phones.length - 1; pi >= 1; pi--) {
        if (phones[pi] !== result.phone) {
          result.emergency_phone = phones[pi];
          break;
        }
      }
      if (!result.emergency_phone) {
        result.emergency_phone = phones[phones.length - 1];
      }
    }
  }

  // Email or '-'
  if (!result.email) {
    var emailRegex = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
    var em;
    var lastEmail = '';
    while ((em = emailRegex.exec(userText)) !== null) {
      lastEmail = em[0];
    }
    if (lastEmail) {
      result.email = lastEmail;
    } else if (userLines.some(function (l) { return l === '-'; })) {
      result.email = '-';
    }
  }

  // Room number 101..303
  if (!result.room_number) {
    var roomRegex = /(?:^|[^\d])(10[1-3]|20[1-3]|30[1-3])(?=[^\d]|$)/g;
    var rm;
    while ((rm = roomRegex.exec(userText)) !== null) {
      result.room_number = rm[1];
    }
  }

  // Lease months 6 or 12
  if (!result.lease_months) {
    var leaseRegex = /(?:^|\s)(6|12)\s*(?:เดือน|months?)?(?=\s|$|[.,])/gi;
    var lm;
    while ((lm = leaseRegex.exec(userText)) !== null) {
      result.lease_months = lm[1];
    }
  }

  // ISO date YYYY-MM-DD (convert Buddhist Era 25xx -> 25xx - 543)
  if (!result.start_date) {
    var dateRegex = /\b(20\d{2}|25\d{2})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])\b/g;
    var dm;
    while ((dm = dateRegex.exec(userText)) !== null) {
      result.start_date = normalizeIsoDateGas_(dm[0]);
    }
  }

  // https:// image URLs (exclude signing links & GAS exec endpoints)
  if (!result.id_card_image_url) {
    var urlRegex = /https:\/\/[^\s"'<>)]+/gi;
    var um;
    var lastUrl = '';
    while ((um = urlRegex.exec(userText)) !== null) {
      var candidateUrl = um[0].replace(/[.,;]+$/, '');
      if (/#\/contract\//i.test(candidateUrl) || /script\.google\.com\/macros\//i.test(candidateUrl)) {
        continue;
      }
      lastUrl = candidateUrl;
    }
    if (lastUrl) {
      result.id_card_image_url = lastUrl;
    }
  }

  return result;
}

/**
 * Build the tenant signing HashRouter URL using configured WEB_APP_BASE_URL.
 * When Script Property GAS_WEB_APP_URL is set to a valid https:// URL, appends ?gas=<encoded>
 * so signing links auto-configure live GAS on any new device.
 * @param {string} contractToken
 * @returns {string}
 */
function buildContractSigningUrl_(contractToken) {
  var props = PropertiesService.getScriptProperties();
  var baseUrl = String(props.getProperty('WEB_APP_BASE_URL') || DEFAULT_WEB_APP_BASE_URL)
    .trim()
    .replace(/\/+$/, '');
  var gasExecUrl = cleanBotnoiParam_(props.getProperty('GAS_WEB_APP_URL'));
  var encodedToken = encodeURIComponent(String(contractToken || ''));
  if (gasExecUrl && /^https:\/\/.+/i.test(gasExecUrl)) {
    return baseUrl + '/?gas=' + encodeURIComponent(gasExecUrl) + '#/contract/' + encodedToken;
  }
  return baseUrl + '/#/contract/' + encodedToken;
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
  var providedSecret = cleanBotnoiParam_(
    queryWebhookSecret || data.webhook_secret || ''
  );
  var strictSecret = String(props.getProperty('REQUIRE_WEBHOOK_SECRET') || '').toLowerCase() === 'true';

  if (configuredSecret) {
    if (strictSecret && !providedSecret) {
      throw { status: 401, message: 'Unauthorized: ต้องส่ง webhook_secret ให้ถูกต้อง' };
    }
    if (providedSecret && !constantTimeEquals(providedSecret, configuredSecret)) {
      throw { status: 401, message: 'Unauthorized: webhook_secret ไม่ถูกต้อง' };
    }
  }

  // Extract fallback slots from Botnoi v6.46.0 contract_history (supports both String & Type:JSON arrays)
  var extractedHistory = extractSlotsFromContractHistory_(data.contract_history);

  // 2. Enforce PDPA consent (clean explicit value first; otherwise fall back to contract_history)
  var explicitConsent =
    typeof data.pdpa_consent === 'boolean'
      ? (data.pdpa_consent ? 'true' : 'false')
      : cleanBotnoiParam_(data.pdpa_consent);
  var consentValue = explicitConsent || cleanBotnoiParam_(extractedHistory.pdpa_consent);
  var consentLower = consentValue.toLowerCase();
  var consentDeclined =
    consentLower === 'false' ||
    consentValue === 'ไม่ยินยอม' ||
    consentLower === 'decline' ||
    (!explicitConsent && extractedHistory.pdpa_declined === true);
  var consentGranted =
    !consentDeclined &&
    (consentLower === 'true' ||
      consentValue === 'ยินยอม' ||
      consentLower === 'accept');
  if (!consentGranted) {
    throw {
      status: 400,
      message: 'จำเป็นต้องได้รับความยินยอม PDPA (pdpa_consent) ก่อนเก็บข้อมูลและสร้างสัญญาเช่า'
    };
  }

  // 3. Validate Thai National ID (MOI mod-11 checksum)
  var rawNationalId = cleanBotnoiParam_(data.national_id) || cleanBotnoiParam_(extractedHistory.national_id);
  var nationalIdDigits = stripDigits_(rawNationalId);
  if (!validateThaiNationalId(nationalIdDigits)) {
    throw { status: 400, message: 'เลขประจำตัวประชาชน 13 หลักไม่ถูกต้องตามหลักตรวจสอบ (mod-11)' };
  }

  // 4. Validate core required fields (cleaned incoming values with contract_history fallback)
  var prefix = cleanBotnoiParam_(data.prefix) || cleanBotnoiParam_(extractedHistory.prefix);
  var fullName = cleanBotnoiParam_(data.full_name) || cleanBotnoiParam_(extractedHistory.full_name);
  var rawPhone = cleanBotnoiParam_(data.phone) || cleanBotnoiParam_(extractedHistory.phone);
  var phoneDigits = stripDigits_(rawPhone);
  var email = cleanBotnoiParam_(data.email) || cleanBotnoiParam_(extractedHistory.email) || '-';
  var registeredAddress =
    cleanBotnoiParam_(data.registered_address) || cleanBotnoiParam_(extractedHistory.registered_address);
  var emergencyName =
    cleanBotnoiParam_(data.emergency_name) || cleanBotnoiParam_(extractedHistory.emergency_name);
  var rawEmergencyPhone =
    cleanBotnoiParam_(data.emergency_phone) || cleanBotnoiParam_(extractedHistory.emergency_phone);
  var emergencyPhoneDigits = stripDigits_(rawEmergencyPhone);
  var roomNumber = cleanBotnoiParam_(data.room_number) || cleanBotnoiParam_(extractedHistory.room_number);
  var rawLeaseMonths =
    cleanBotnoiParam_(data.lease_months) || cleanBotnoiParam_(extractedHistory.lease_months);
  var leaseMonths = parseInt(rawLeaseMonths, 10);
  var startDate = normalizeIsoDateGas_(
    cleanBotnoiParam_(data.start_date) || cleanBotnoiParam_(extractedHistory.start_date)
  );
  var lineUserId =
    cleanBotnoiParam_(data.line_user_id) ||
    cleanBotnoiParam_(data.customer_id) ||
    cleanBotnoiParam_(data.user_id) ||
    'botnoi-webchat';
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

    var imageUrl =
      cleanBotnoiParam_(data.id_card_image_url) ||
      cleanBotnoiParam_(data.p_image_url) ||
      cleanBotnoiParam_(data.last_image_url) ||
      cleanBotnoiParam_(data.image_url) ||
      cleanBotnoiParam_(extractedHistory.id_card_image_url);
    var lineMessageId =
      cleanBotnoiParam_(data.id_card_message_id) ||
      cleanBotnoiParam_(data.line_message_id) ||
      cleanBotnoiParam_(data.message_id);
    var base64Data = cleanBotnoiParam_(data.id_card_base64) || cleanBotnoiParam_(data.image_base64);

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
  var contractId = cleanBotnoiParam_(q.contract_id);
  var lineUserId =
    cleanBotnoiParam_(q.line_user_id) ||
    cleanBotnoiParam_(q.customer_id) ||
    cleanBotnoiParam_(q.user_id);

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
