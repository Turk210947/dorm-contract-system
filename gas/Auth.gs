/**
 * Auth.gs
 * Admin authentication & HMAC-SHA256 stateless session management.
 * - Salted SHA-256 password verification with constant-time equality
 * - Base64URL HMAC-SHA256 signed session tokens with 8-hour TTL
 */

var SESSION_TTL_MS = 8 * 60 * 60 * 1000;

/**
 * Compute salted SHA-256 password hash.
 * @param {string} salt
 * @param {string} plainPassword
 * @returns {string}
 */
function hashPassword_(salt, plainPassword) {
  return sha256Hex_(String(salt) + ':' + String(plainPassword));
}

/**
 * Encode a UTF-8 string as base64url without padding.
 * @param {string} str
 * @returns {string}
 */
function toBase64UrlString_(str) {
  return Utilities.base64EncodeWebSafe(String(str), Utilities.Charset.UTF_8).replace(/=+$/, '');
}

/**
 * Encode raw byte array as base64url without padding.
 * @param {number[]} bytes
 * @returns {string}
 */
function toBase64UrlBytes_(bytes) {
  return Utilities.base64EncodeWebSafe(bytes).replace(/=+$/, '');
}

/**
 * Decode a base64url string back into UTF-8 text.
 * @param {string} b64url
 * @returns {string}
 */
function fromBase64UrlString_(b64url) {
  var padded = String(b64url);
  var mod = padded.length % 4;
  if (mod === 2) padded += '==';
  else if (mod === 3) padded += '=';
  else if (mod === 1) throw new Error('Invalid base64url length');
  var bytes = Utilities.base64DecodeWebSafe(padded);
  return Utilities.newBlob(bytes).getDataAsString('UTF-8');
}

/**
 * Compute HMAC-SHA256 signature encoded as base64url.
 * @param {string} data
 * @param {string} secret
 * @returns {string}
 */
function signHmacBase64Url_(data, secret) {
  var sigBytes = Utilities.computeHmacSha256Signature(
    String(data),
    String(secret),
    Utilities.Charset.UTF_8
  );
  return toBase64UrlBytes_(sigBytes);
}

/**
 * Retrieve the server HMAC secret from Script Properties.
 * @returns {string}
 */
function getSessionSecret_() {
  var props = PropertiesService.getScriptProperties();
  var secret = props.getProperty('SESSION_HMAC_SECRET');
  if (!secret) {
    throw { status: 500, message: 'Server configuration error: ยังไม่ได้รัน setupSystem() (ขาด SESSION_HMAC_SECRET)' };
  }
  return secret;
}

/**
 * Issue a signed session token for an authenticated admin user.
 * @param {string} username
 * @returns {{ sessionToken: string, expiresAt: string }}
 */
function issueSessionToken_(username) {
  var nowMs = Date.now();
  var expMs = nowMs + SESSION_TTL_MS;
  var payload = {
    sub: String(username),
    role: 'admin',
    iat: nowMs,
    exp: expMs,
    jti: Utilities.getUuid()
  };
  var payloadB64 = toBase64UrlString_(JSON.stringify(payload));
  var sigB64 = signHmacBase64Url_(payloadB64, getSessionSecret_());
  return {
    sessionToken: payloadB64 + '.' + sigB64,
    expiresAt: new Date(expMs).toISOString()
  };
}

/**
 * Authenticate administrator credentials and return a signed session token.
 * @param {string} username
 * @param {string} password
 * @returns {{ sessionToken: string, adminName: string, username: string, expiresAt: string }}
 */
function loginAdmin(username, password) {
  var props = PropertiesService.getScriptProperties();
  var expectedUser = props.getProperty('ADMIN_USERNAME') || 'admin';
  var salt = props.getProperty('ADMIN_PASSWORD_SALT') || '';
  var expectedHash = props.getProperty('ADMIN_PASSWORD_HASH') || '';

  if (!salt || !expectedHash) {
    throw { status: 500, message: 'Server configuration error: ยังไม่ได้ตั้งค่ารหัสผ่านผู้ดูแล (กรุณารัน setupSystem())' };
  }

  var providedUser = String(username || '').trim();
  var providedPass = String(password || '');
  var candidateHash = hashPassword_(salt, providedPass);

  var userOk = constantTimeEquals(providedUser, expectedUser);
  var passOk = constantTimeEquals(candidateHash, expectedHash);
  if (!userOk || !passOk) {
    try {
      appendAuditLog({
        actor_role: 'admin',
        actor_id: providedUser || 'unknown',
        action: 'ADMIN_LOGIN_FAILED',
        contract_id: '-',
        details: 'Failed admin login attempt'
      });
    } catch (_err) {
      // Never block 401 rejection on audit logging failure.
    }
    throw { status: 401, message: 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง' };
  }

  var issued = issueSessionToken_(expectedUser);
  var dorm = getDormSettings_();
  var adminName = (dorm && dorm.landlord_name) ? dorm.landlord_name : 'ผู้ดูแลหอพัก';

  appendAuditLog({
    actor_role: 'admin',
    actor_id: expectedUser,
    action: 'ADMIN_LOGIN',
    contract_id: '-',
    details: 'Admin logged in successfully (8h session issued)'
  });

  return {
    sessionToken: issued.sessionToken,
    adminName: adminName,
    username: expectedUser,
    expiresAt: issued.expiresAt
  };
}

/**
 * Verify an HMAC-SHA256 signed session token. Returns decoded payload if valid, else null.
 * @param {string} token
 * @returns {Object|null}
 */
function verifySessionToken(token) {
  if (!token || typeof token !== 'string') {
    return null;
  }
  var parts = token.trim().split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return null;
  }
  var secret;
  try {
    secret = getSessionSecret_();
  } catch (_err) {
    return null;
  }
  var expectedSig = signHmacBase64Url_(parts[0], secret);
  if (!constantTimeEquals(parts[1], expectedSig)) {
    return null;
  }
  try {
    var payload = JSON.parse(fromBase64UrlString_(parts[0]));
    if (!payload || payload.role !== 'admin' || typeof payload.exp !== 'number') {
      return null;
    }
    if (Date.now() > payload.exp) {
      return null;
    }
    return payload;
  } catch (_err) {
    return null;
  }
}

/**
 * Guard helper for all admin endpoints. Throws 401 when session is missing/invalid/expired.
 * @param {string} token
 * @returns {Object} Verified session payload
 */
function requireAdmin(token) {
  var session = verifySessionToken(token);
  if (!session) {
    throw { status: 401, message: 'Unauthorized: กรุณาเข้าสู่ระบบผู้ดูแลหอพัก' };
  }
  return session;
}
