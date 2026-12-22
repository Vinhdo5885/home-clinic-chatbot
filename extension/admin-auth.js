// Xác thực Admin cục bộ bằng TOTP (Google/Microsoft Authenticator).
//
// Giới hạn phải hiểu đúng: đây là khóa GIAO DIỆN trên máy này, không phải
// bảo mật máy chủ. Tài liệu đóng gói trong addon vẫn nằm trong source;
// người cài Authenticator đầu tiên trên một máy là người giữ mã của máy đó.
// Tuyệt đối không đưa mật khẩu/token/CCCD thật vào kho Admin.
//
// Không gọi mạng: secret sinh bằng crypto trên máy, QR vẽ cục bộ
// (vendor-qr.js), secret chỉ lưu trong chrome.storage.local sau khi mã
// 6 số đầu tiên đúng. Phiên Admin chỉ ở bộ nhớ panel, không lưu lại.
(function () {
  'use strict';

  const ADMIN_SESSION_MS = 15 * 60 * 1000;
  const ADMIN_MAX_FAILS = 5;
  const ADMIN_LOCKOUT_MS = 5 * 60 * 1000;
  const ADMIN_AUTH_DELAY_MS = 5000;
  const ADMIN_NOT_UNDERSTOOD_TEXT = 'Dường như tôi chưa hiểu câu hỏi của bạn.';
  // Chỉ lưu SHA-256 của hai tên Admin đã chuẩn hóa (chủ dự án chốt
  // 14/12/2026), không lưu tên dạng chữ rõ. Băm chỉ tránh đọc trực tiếp:
  // tên dễ đoán vẫn có thể thử đoán, và code phía máy người dùng vẫn có
  // thể bị sửa/bỏ qua. Đây chỉ che luồng giao diện, không phải bảo mật thật.
  const ADMIN_NAME_HASHES = new Set([
    '2e32058c4e59addcac1b58ab456c70646282933f4cc25a3d482346273d526853',
    '1e12eeab20e3f13230cd1805173b107b4349170053c9196ecd6a6a478fa3fd2c',
  ]);

  const clean = (value) => String(value ?? '').replace(/\s+/g, ' ').trim();

  // Chỉ đúng một tên Admin đứng một mình trong tin nhắn mới hẹn hiện
  // Authenticator. Không phân biệt hoa thường/khoảng trắng thừa, nhưng
  // không chấp nhận tiền tố, câu dài chứa tên hay câu xưng Admin. Chỉ so
  // bản băm SHA-256 của tên đã chuẩn hóa; không lưu tên dạng chữ rõ.
  async function matchAdminName(text) {
    const name = clean(text).toLowerCase().replace(/\s*\.\s*/g, '.');
    if (!/^[a-z0-9]+(?:\.[a-z0-9]+)?$/.test(name)) return false;
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(name));
    const hex = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
    return ADMIN_NAME_HASHES.has(hex);
  }

  // ---- Base32 (RFC 4648, không đệm) ----
  const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  function base32Encode(bytes) {
    let bits = 0; let value = 0; let out = '';
    for (const byte of bytes) {
      value = (value << 8) | byte; bits += 8;
      while (bits >= 5) { out += B32[(value >>> (bits - 5)) & 31]; bits -= 5; }
    }
    if (bits > 0) out += B32[(value << (5 - bits)) & 31];
    return out;
  }
  function base32Decode(text) {
    const cleanText = String(text || '').toUpperCase().replace(/[^A-Z2-7]/g, '');
    let bits = 0; let value = 0; const out = [];
    for (const ch of cleanText) {
      value = (value << 5) | B32.indexOf(ch); bits += 5;
      if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; }
    }
    return new Uint8Array(out);
  }

  function generateSecret() {
    const bytes = new Uint8Array(20); // 160 bit, đúng khuyến nghị TOTP
    crypto.getRandomValues(bytes);
    return base32Encode(bytes);
  }

  function otpauthUrl(secret) {
    const issuer = 'Home&Clinic - Chatbot';
    return 'otpauth://totp/' + encodeURIComponent(issuer + ':admin')
      + '?secret=' + encodeURIComponent(secret)
      + '&issuer=' + encodeURIComponent(issuer)
      + '&algorithm=SHA1&digits=6&period=30';
  }

  // ---- HOTP/TOTP (RFC 4226 / RFC 6238, HMAC-SHA1) ----
  async function hotp(secret, counter, digits = 6) {
    const keyBytes = typeof secret === 'string' ? base32Decode(secret) : secret;
    const key = await crypto.subtle.importKey('raw', keyBytes, { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
    const buffer = new ArrayBuffer(8);
    const view = new DataView(buffer);
    view.setUint32(0, Math.floor(counter / 0x100000000));
    view.setUint32(4, counter >>> 0);
    const signature = new Uint8Array(await crypto.subtle.sign('HMAC', key, buffer));
    const offset = signature[signature.length - 1] & 0x0f;
    const binary = ((signature[offset] & 0x7f) << 24) | (signature[offset + 1] << 16)
      | (signature[offset + 2] << 8) | signature[offset + 3];
    return String(binary % (10 ** digits)).padStart(digits, '0');
  }
  const totp = (secret, timeMs = Date.now(), digits = 6) =>
    hotp(secret, Math.floor(timeMs / 30000), digits);

  async function verifyTotp(secret, code, timeMs = Date.now(), windowSteps = 1) {
    const given = String(code || '').replace(/\s+/g, '');
    if (!/^\d{6}$/.test(given)) return false;
    const counter = Math.floor(timeMs / 30000);
    for (let step = -windowSteps; step <= windowSteps; step += 1) {
      if (await hotp(secret, counter + step) === given) return true;
    }
    return false;
  }

  // ---- Cổng Admin: trạng thái hội thoại + phiên 15 phút ----
  // storage: { async get() -> object|null, async set(object) }.
  // Chỉ { secret, fails, lockedUntil } được lưu; phiên không lưu.
  function createAdminGate({
    storage,
    now = () => Date.now(),
    setTimer = (callback, delayMs) => setTimeout(callback, delayMs),
    clearTimer = (timer) => clearTimeout(timer),
    onDelayedAuth = () => {},
  }) {
    let delayedAuthTimer = null;
    let pendingSecret = null; // secret cài lần đầu, chỉ ở bộ nhớ
    let awaitingCode = false;
    let unlockedUntil = 0;

    const load = async () => (await storage.get()) || {};
    const isUnlocked = () => {
      if (unlockedUntil && now() >= unlockedUntil) unlockedUntil = 0;
      return unlockedUntil > now();
    };
    const lock = () => {
      unlockedUntil = 0; awaitingCode = false; pendingSecret = null;
      if (delayedAuthTimer !== null) clearTimer(delayedAuthTimer);
      delayedAuthTimer = null;
    };

    async function startAuth() {
      const saved = await load();
      if (saved.lockedUntil && saved.lockedUntil > now()) {
        return { type: 'locked-out', lockedUntil: saved.lockedUntil };
      }
      awaitingCode = true;
      if (saved.secret) { pendingSecret = null; return { type: 'ask-code' }; }
      pendingSecret = generateSecret();
      return { type: 'enroll', secret: pendingSecret, otpauth: otpauthUrl(pendingSecret) };
    }

    // Đúng tên đứng một mình: trả ngay câu chưa hiểu như câu thường,
    // đồng thời hẹn đúng một timer 5 giây. Timer/thẻ đang chờ hoặc phiên
    // Admin đang mở thì không hẹn thêm. Tin khác trả null để chatbot xử lý
    // bình thường và không làm chồng thẻ.
    async function handleMessage(text) {
      if (!(await matchAdminName(text))) return null;
      if (isUnlocked() || delayedAuthTimer !== null || awaitingCode) {
        return { type: 'not-understood', text: ADMIN_NOT_UNDERSTOOD_TEXT, scheduled: false };
      }
      delayedAuthTimer = setTimer(async () => {
        delayedAuthTimer = null;
        if (!isUnlocked() && !awaitingCode) onDelayedAuth(await startAuth());
      }, ADMIN_AUTH_DELAY_MS);
      return { type: 'not-understood', text: ADMIN_NOT_UNDERSTOOD_TEXT, scheduled: true };
    }

    async function submitCode(code) {
      if (!awaitingCode) return { type: 'no-pending-auth' };
      const saved = await load();
      if (saved.lockedUntil && saved.lockedUntil > now()) {
        return { type: 'locked-out', lockedUntil: saved.lockedUntil };
      }
      const secret = pendingSecret || saved.secret;
      if (!secret) { awaitingCode = false; return { type: 'no-pending-auth' }; }
      if (await verifyTotp(secret, code, now())) {
        const enrolled = Boolean(pendingSecret);
        await storage.set({ secret, fails: 0, lockedUntil: 0 });
        pendingSecret = null; awaitingCode = false;
        unlockedUntil = now() + ADMIN_SESSION_MS;
        return { type: 'unlocked', enrolled, unlockedUntil };
      }
      const fails = (saved.fails || 0) + 1;
      if (fails >= ADMIN_MAX_FAILS) {
        const lockedUntil = now() + ADMIN_LOCKOUT_MS;
        // Giữ secret đã cài (nếu có); secret cài dở bị bỏ, lần sau quét QR mới.
        await storage.set({ secret: saved.secret || undefined, fails: 0, lockedUntil });
        pendingSecret = null; awaitingCode = false;
        return { type: 'locked-out', lockedUntil };
      }
      await storage.set({ ...saved, fails });
      return { type: 'wrong-code', failsLeft: ADMIN_MAX_FAILS - fails };
    }

    return {
      handleMessage, submitCode, isUnlocked, lock,
      get unlockedUntil() { return isUnlocked() ? unlockedUntil : 0; },
      get awaitingCode() { return awaitingCode; },
      get delayedAuthPending() { return delayedAuthTimer !== null; },
      cancelAuth() { awaitingCode = false; pendingSecret = null; },
    };
  }

  globalThis.HisAdminAuth = {
    ADMIN_SESSION_MS, ADMIN_MAX_FAILS, ADMIN_LOCKOUT_MS, ADMIN_AUTH_DELAY_MS,
    ADMIN_NOT_UNDERSTOOD_TEXT, matchAdminName, base32Encode, base32Decode,
    generateSecret, otpauthUrl, hotp, totp, verifyTotp, createAdminGate,
  };
})();
