/**
 * Setup.gs
 * One-click idempotent provisioning for the Dormitory Automated Contract System
 * (IS 662110063: หอพักบ้านพุทธรักษา เชียงใหม่).
 *
 * Run setupSystem() ONCE from the Google Apps Script editor before deploying as a Web App.
 */

var DEFAULT_ADMIN_USERNAME = 'admin';
var DEFAULT_ADMIN_INITIAL_PASSWORD = 'Admin@662110063';

/**
 * Default seed settings written to DormSettings tab on first setup.
 * @returns {Array<{ key: string, value: string|number }>}
 */
function getDefaultDormSettingsSeed_() {
  return [
    { key: 'dorm_name', value: 'หอพักบ้านพุทธรักษา เชียงใหม่' },
    {
      key: 'dorm_address',
      value: '168/9 หมู่ 2 ถ.สุเทพ ต.สุเทพ อ.เมืองเชียงใหม่ จ.เชียงใหม่ 50200'
    },
    { key: 'landlord_name', value: 'นางสาวพุทธรักษา ศิริวัฒน์' },
    { key: 'landlord_title', value: 'เจ้าของหอพัก / ผู้มีอำนาจลงนาม' },
    { key: 'landlord_phone', value: '081-234-5678' },
    { key: 'payment_due_day', value: 5 },
    { key: 'default_water_rate', value: 18 },
    { key: 'default_electric_rate', value: 7 },
    {
      key: 'dorm_rules',
      value:
        '1. ห้ามส่งเสียงดังรบกวนผู้เช่าห้องอื่นหลังเวลา 22.00 น.\n' +
        '2. ห้ามเลี้ยงสัตว์ทุกชนิดภายในห้องพักและบริเวณอาคาร\n' +
        '3. ห้ามสูบบุหรี่หรือใช้สารเสพติดภายในห้องพักและพื้นที่ส่วนกลาง\n' +
        '4. ผู้เช่าต้องดูแลรักษาทรัพย์สินและเครื่องใช้ไฟฟ้าภายในห้องพักให้อยู่ในสภาพเรียบร้อย\n' +
        '5. กรณีชำระค่าเช่าเกินกำหนดวันที่ 5 ของเดือน คิดค่าปรับวันละ 100 บาท\n' +
        '6. การแจ้งย้ายออกต้องแจ้งล่วงหน้าอย่างน้อย 30 วันก่อนครบกำหนดสัญญา'
    }
  ];
}

/**
 * Default 8 rooms seeded into Rooms tab on first setup.
 * @returns {Object[]}
 */
function getDefaultRoomsSeed_() {
  return [
    { room_number: '101', floor: 1, room_type: 'Standard พัดลม', monthly_rent: 3200, security_deposit: 3200, advance_rent: 3200, water_rate: 18, electric_rate: 7, status: 'available' },
    { room_number: '102', floor: 1, room_type: 'Standard แอร์', monthly_rent: 3900, security_deposit: 3900, advance_rent: 3900, water_rate: 18, electric_rate: 7, status: 'available' },
    { room_number: '201', floor: 2, room_type: 'Standard แอร์', monthly_rent: 4200, security_deposit: 4200, advance_rent: 4200, water_rate: 18, electric_rate: 7, status: 'available' },
    { room_number: '202', floor: 2, room_type: 'Deluxe แอร์', monthly_rent: 4800, security_deposit: 4800, advance_rent: 4800, water_rate: 18, electric_rate: 7, status: 'available' },
    { room_number: '203', floor: 2, room_type: 'Standard แอร์', monthly_rent: 4200, security_deposit: 4200, advance_rent: 4200, water_rate: 18, electric_rate: 7, status: 'occupied' },
    { room_number: '301', floor: 3, room_type: 'Deluxe แอร์', monthly_rent: 5000, security_deposit: 5000, advance_rent: 5000, water_rate: 18, electric_rate: 7, status: 'available' },
    { room_number: '302', floor: 3, room_type: 'Suite แอร์ + เฟอร์ฯ', monthly_rent: 5800, security_deposit: 5800, advance_rent: 5800, water_rate: 18, electric_rate: 7, status: 'available' },
    { room_number: '303', floor: 3, room_type: 'Deluxe แอร์', monthly_rent: 5000, security_deposit: 5000, advance_rent: 5000, water_rate: 18, electric_rate: 7, status: 'maintenance' }
  ];
}

/**
 * Generate a random hex secret string for salts, HMAC keys, and webhook tokens.
 * @returns {string}
 */
function generateSecretHex_() {
  return sha256Hex_(
    Utilities.getUuid() + ':' + Utilities.getUuid() + ':' + Date.now() + ':' + Math.random()
  );
}

/**
 * Idempotently provision all 5 Google Sheets tabs, seed defaults, create private Drive vault
 * folders, and initialize required Script Properties.
 * @returns {Object} summary
 */
function setupSystem() {
  var ss = getSpreadsheet_();
  var nowIso = new Date().toISOString();

  // 1. Ensure exact 5 tabs & header rows
  var settingsSheet = ensureSheetWithHeaders_(ss, SHEET_NAMES.DORM_SETTINGS, DORM_SETTINGS_HEADERS);
  var roomsSheet = ensureSheetWithHeaders_(ss, SHEET_NAMES.ROOMS, ROOM_HEADERS);
  ensureSheetWithHeaders_(ss, SHEET_NAMES.CONTRACTS, CONTRACT_HEADERS);
  ensureSheetWithHeaders_(ss, SHEET_NAMES.AUDIT_LOGS, AUDIT_LOG_HEADERS);
  ensureSheetWithHeaders_(ss, SHEET_NAMES.TEST_PURGE_LOG, TEST_PURGE_LOG_HEADERS);

  // 2. Seed DormSettings only when empty
  var seededSettingsCount = 0;
  if (settingsSheet.getLastRow() <= 1) {
    var defaultSettings = getDefaultDormSettingsSeed_();
    var settingRows = defaultSettings.map(function (item) {
      return [item.key, item.value, nowIso];
    });
    settingsSheet.getRange(2, 1, settingRows.length, 3).setValues(settingRows);
    seededSettingsCount = settingRows.length;
  }

  // 3. Seed 8 Rooms only when empty
  var seededRoomsCount = 0;
  if (roomsSheet.getLastRow() <= 1) {
    var defaultRooms = getDefaultRoomsSeed_();
    for (var i = 0; i < defaultRooms.length; i++) {
      appendRowObject_(SHEET_NAMES.ROOMS, defaultRooms[i], ROOM_HEADERS, ROOM_TEXT_FIELDS);
    }
    seededRoomsCount = defaultRooms.length;
  }

  // 4. Ensure private Google Drive vault folders with Access.PRIVATE & Permission.NONE
  var vault = ensurePrivateDriveVault_();

  // 5. Initialize Script Properties without overwriting already-configured secrets
  var props = PropertiesService.getScriptProperties();
  var existingProps = props.getProperties();

  if (!existingProps['SPREADSHEET_ID'] && ss.getId) {
    props.setProperty('SPREADSHEET_ID', ss.getId());
  }
  if (!existingProps['ADMIN_USERNAME']) {
    props.setProperty('ADMIN_USERNAME', DEFAULT_ADMIN_USERNAME);
  }
  if (!existingProps['ADMIN_PASSWORD_SALT'] || !existingProps['ADMIN_PASSWORD_HASH']) {
    var salt = generateSecretHex_().substring(0, 32);
    var hash = hashPassword_(salt, DEFAULT_ADMIN_INITIAL_PASSWORD);
    props.setProperty('ADMIN_PASSWORD_SALT', salt);
    props.setProperty('ADMIN_PASSWORD_HASH', hash);
  }
  if (!existingProps['SESSION_HMAC_SECRET']) {
    props.setProperty('SESSION_HMAC_SECRET', generateSecretHex_());
  }
  if (!existingProps['BOTNOI_WEBHOOK_SECRET']) {
    props.setProperty('BOTNOI_WEBHOOK_SECRET', generateSecretHex_().substring(0, 32));
  }
  if (!existingProps['WEB_APP_BASE_URL']) {
    props.setProperty('WEB_APP_BASE_URL', 'https://turk210947.github.io/dorm-contract-system');
  }
  props.setProperty('PRIVATE_ID_FOLDER_ID', vault.idFolderId);
  props.setProperty('PRIVATE_PDF_FOLDER_ID', vault.pdfFolderId);
  if (existingProps['LINE_CHANNEL_ACCESS_TOKEN'] === undefined) {
    props.setProperty('LINE_CHANNEL_ACCESS_TOKEN', '');
  }

  appendAuditLog({
    actor_role: 'system',
    actor_id: 'setupSystem',
    action: 'SYSTEM_SETUP',
    contract_id: '-',
    details:
      'Ensured 5 sheets, seeded settings=' +
      seededSettingsCount +
      ', rooms=' +
      seededRoomsCount +
      ', private Drive vault ready'
  });

  var summary = {
    ok: true,
    sheets: [
      SHEET_NAMES.DORM_SETTINGS,
      SHEET_NAMES.ROOMS,
      SHEET_NAMES.CONTRACTS,
      SHEET_NAMES.AUDIT_LOGS,
      SHEET_NAMES.TEST_PURGE_LOG
    ],
    seeded_settings_count: seededSettingsCount,
    seeded_rooms_count: seededRoomsCount,
    private_id_folder_id: vault.idFolderId,
    private_pdf_folder_id: vault.pdfFolderId
  };
  Logger.log('setupSystem() completed: ' + JSON.stringify(summary));
  return summary;
}

/**
 * Rotate the admin password using a fresh random salt + SHA-256 hash.
 * @param {string} newPlainPassword
 */
function setAdminPassword(newPlainPassword) {
  var plain = String(newPlainPassword || '');
  if (plain.length < 8) {
    throw { status: 400, message: 'รหัสผ่านใหม่ต้องมีความยาวอย่างน้อย 8 ตัวอักษร' };
  }
  var salt = generateSecretHex_().substring(0, 32);
  var hash = hashPassword_(salt, plain);
  var props = PropertiesService.getScriptProperties();
  props.setProperty('ADMIN_PASSWORD_SALT', salt);
  props.setProperty('ADMIN_PASSWORD_HASH', hash);
  appendAuditLog({
    actor_role: 'admin',
    actor_id: props.getProperty('ADMIN_USERNAME') || 'admin',
    action: 'ROTATE_ADMIN_PASSWORD',
    contract_id: '-',
    details: 'Admin password updated with new random salt + SHA-256 hash'
  });
  Logger.log('Admin password updated successfully.');
}

/**
 * Configure the deployed frontend Web App base URL (GitHub Pages or Vercel) used in signing links.
 * @param {string} url
 */
function setWebAppBaseUrl(url) {
  var clean = String(url || '').trim().replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(clean)) {
    throw { status: 400, message: 'URL ต้องขึ้นต้นด้วย https:// หรือ http://' };
  }
  PropertiesService.getScriptProperties().setProperty('WEB_APP_BASE_URL', clean);
  Logger.log('WEB_APP_BASE_URL updated to: ' + clean);
}

/**
 * Configure the deployed Google Apps Script Web App exec URL (https://script.google.com/.../exec)
 * so generated signing links include ?gas=... for automatic multi-device connection.
 * @param {string} url
 */
function setGasWebAppUrl(url) {
  var clean = String(url || '').trim();
  if (!/^https:\/\/.+/i.test(clean)) {
    throw { status: 400, message: 'GAS Web App URL ต้องขึ้นต้นด้วย https://' };
  }
  PropertiesService.getScriptProperties().setProperty('GAS_WEB_APP_URL', clean);
  Logger.log('GAS_WEB_APP_URL updated to: ' + clean);
}

/**
 * Configure LINE Messaging API Channel Access Token for fetching ID card images from LINE Content API.
 * @param {string} token
 */
function setLineChannelAccessToken(token) {
  var clean = String(token || '').trim();
  PropertiesService.getScriptProperties().setProperty('LINE_CHANNEL_ACCESS_TOKEN', clean);
  Logger.log('LINE_CHANNEL_ACCESS_TOKEN updated (length=' + clean.length + ').');
}

/**
 * Optional daily time-driven trigger target for automatic 30-day PDPA test-data purge.
 */
function runScheduledPurgeTestData() {
  return purgeTestData({
    forceAllTestData: false,
    retentionDays: 30,
    reason: 'Scheduled daily 30-day PDPA test data retention purge',
    actorId: 'system-trigger'
  });
}
