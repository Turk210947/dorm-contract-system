/**
 * DriveService.gs
 * Private Google Drive vault storage for sensitive ID card images and signed PDFs.
 * Every stored file explicitly enforces DriveApp.Access.PRIVATE and DriveApp.Permission.NONE.
 */

var VAULT_ROOT_FOLDER_NAME = 'DormContract_Private_Vault';
var ID_CARDS_FOLDER_NAME = 'ID_Cards_Private';
var SIGNED_PDFS_FOLDER_NAME = 'Signed_PDFs_Private';

/**
 * Find an existing child folder by name or create it with strict PRIVATE sharing.
 * @param {GoogleAppsScript.Drive.Folder} parentFolder
 * @param {string} folderName
 * @returns {GoogleAppsScript.Drive.Folder}
 */
function getOrCreatePrivateFolder_(parentFolder, folderName) {
  var existing = parentFolder.getFoldersByName(folderName);
  var folder = existing.hasNext() ? existing.next() : parentFolder.createFolder(folderName);
  folder.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE);
  return folder;
}

/**
 * Ensure the vault root and both private subfolders exist and enforce private sharing.
 * @returns {{ rootId: string, idFolderId: string, pdfFolderId: string }}
 */
function ensurePrivateDriveVault_() {
  var rootIter = DriveApp.getFoldersByName(VAULT_ROOT_FOLDER_NAME);
  var rootFolder = rootIter.hasNext()
    ? rootIter.next()
    : DriveApp.createFolder(VAULT_ROOT_FOLDER_NAME);
  rootFolder.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE);

  var idFolder = getOrCreatePrivateFolder_(rootFolder, ID_CARDS_FOLDER_NAME);
  var pdfFolder = getOrCreatePrivateFolder_(rootFolder, SIGNED_PDFS_FOLDER_NAME);

  return {
    rootId: rootFolder.getId(),
    idFolderId: idFolder.getId(),
    pdfFolderId: pdfFolder.getId()
  };
}

/**
 * Resolve file extension from MIME type.
 * @param {string} mimeType
 * @returns {string}
 */
function extensionFromMime_(mimeType) {
  var m = String(mimeType || '').toLowerCase();
  if (m.indexOf('png') !== -1) return 'png';
  if (m.indexOf('webp') !== -1) return 'webp';
  if (m.indexOf('gif') !== -1) return 'gif';
  if (m.indexOf('pdf') !== -1) return 'pdf';
  return 'jpg';
}

/**
 * Fetch image blob from Botnoi URL, LINE Content API, or Base64 Data URL and store it
 * inside PRIVATE_ID_FOLDER_ID with strictly PRIVATE sharing (never ANYONE_WITH_LINK).
 * @param {{ contractId: string, imageUrl?: string, lineMessageId?: string, base64Data?: string }} params
 * @returns {string} Drive file ID
 */
function savePrivateIdCardImage(params) {
  var opts = params || {};
  var contractId = String(opts.contractId || 'UNKNOWN').replace(/[^A-Za-z0-9_-]/g, '_');
  var props = PropertiesService.getScriptProperties();
  var folderId = props.getProperty('PRIVATE_ID_FOLDER_ID');
  if (!folderId) {
    var vault = ensurePrivateDriveVault_();
    folderId = vault.idFolderId;
    props.setProperty('PRIVATE_ID_FOLDER_ID', vault.idFolderId);
    props.setProperty('PRIVATE_PDF_FOLDER_ID', vault.pdfFolderId);
  }

  var blob = null;

  if (opts.base64Data && String(opts.base64Data).trim() !== '') {
    var raw = String(opts.base64Data).trim();
    var mimeType = 'image/jpeg';
    var base64Payload = raw;
    var match = raw.match(/^data:([^;]+);base64,(.+)$/);
    if (match) {
      mimeType = match[1];
      base64Payload = match[2];
    }
    var decodedBytes = Utilities.base64Decode(base64Payload);
    var extFromB64 = extensionFromMime_(mimeType);
    blob = Utilities.newBlob(decodedBytes, mimeType, contractId + '_id_card.' + extFromB64);
  } else if (opts.lineMessageId && String(opts.lineMessageId).trim() !== '') {
    var channelToken = props.getProperty('LINE_CHANNEL_ACCESS_TOKEN');
    if (!channelToken) {
      throw {
        status: 500,
        message: 'ยังไม่ได้ตั้งค่า LINE_CHANNEL_ACCESS_TOKEN สำหรับดาวน์โหลดรูปจาก LINE Content API'
      };
    }
    var lineUrl =
      'https://api-data.line.me/v2/bot/message/' +
      encodeURIComponent(String(opts.lineMessageId).trim()) +
      '/content';
    var lineRes = UrlFetchApp.fetch(lineUrl, {
      method: 'get',
      headers: { Authorization: 'Bearer ' + channelToken },
      muteHttpExceptions: true
    });
    if (lineRes.getResponseCode() < 200 || lineRes.getResponseCode() >= 300) {
      throw {
        status: 502,
        message: 'ไม่สามารถดาวน์โหลดรูปบัตรประชาชนจาก LINE Content API ได้ (HTTP ' + lineRes.getResponseCode() + ')'
      };
    }
    blob = lineRes.getBlob();
    var lineMime = blob.getContentType() || 'image/jpeg';
    blob.setName(contractId + '_id_card.' + extensionFromMime_(lineMime));
  } else if (opts.imageUrl && String(opts.imageUrl).trim() !== '') {
    var imgUrl = String(opts.imageUrl).trim();
    if (!/^https?:\/\//i.test(imgUrl)) {
      throw { status: 400, message: 'URL รูปบัตรประชาชนไม่ถูกต้อง (ต้องขึ้นต้นด้วย http:// หรือ https://)' };
    }
    var res = UrlFetchApp.fetch(imgUrl, {
      method: 'get',
      followRedirects: true,
      muteHttpExceptions: true
    });
    if (res.getResponseCode() < 200 || res.getResponseCode() >= 300) {
      throw {
        status: 502,
        message: 'ไม่สามารถดาวน์โหลดรูปบัตรประชาชนจาก URL ได้ (HTTP ' + res.getResponseCode() + ')'
      };
    }
    blob = res.getBlob();
    var urlMime = blob.getContentType() || 'image/jpeg';
    blob.setName(contractId + '_id_card.' + extensionFromMime_(urlMime));
  } else {
    return '';
  }

  var folder = DriveApp.getFolderById(folderId);
  var file = folder.createFile(blob);
  // PDPA safeguard: strictly private — NEVER ANYONE_WITH_LINK.
  file.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE);
  return file.getId();
}

/**
 * Retrieve a private ID card image as a Base64 Data URL for authenticated Admin proxy viewing.
 * @param {string} fileId
 * @returns {{ mime_type: string, data_url: string }}
 */
function getPrivateIdCardBase64(fileId) {
  var cleanId = String(fileId || '').trim();
  if (!cleanId) {
    throw { status: 404, message: 'ไม่พบรูปบัตรประชาชนที่แนบมากับสัญญานี้' };
  }
  var file;
  try {
    file = DriveApp.getFileById(cleanId);
  } catch (_err) {
    throw { status: 404, message: 'ไม่พบไฟล์รูปบัตรประชาชนใน Private Drive Vault' };
  }
  if (file.isTrashed && file.isTrashed()) {
    throw { status: 410, message: 'ไฟล์รูปบัตรประชาชนถูกลบแล้วตามนโยบาย PDPA' };
  }
  var blob = file.getBlob();
  var mimeType = blob.getContentType() || 'image/jpeg';
  var base64 = Utilities.base64Encode(blob.getBytes());
  return {
    mime_type: mimeType,
    data_url: 'data:' + mimeType + ';base64,' + base64
  };
}

/**
 * Safely trash a file in Private Drive during PDPA test-data purge.
 * Returns true if the file existed and was trashed, false otherwise.
 * @param {string} fileId
 * @returns {boolean}
 */
function trashPrivateDriveFile(fileId) {
  var cleanId = String(fileId || '').trim();
  if (!cleanId) {
    return false;
  }
  try {
    var file = DriveApp.getFileById(cleanId);
    if (file.isTrashed && file.isTrashed()) {
      return false;
    }
    file.setTrashed(true);
    return true;
  } catch (err) {
    Logger.log('trashPrivateDriveFile skipped for ' + cleanId + ': ' + err);
    return false;
  }
}
