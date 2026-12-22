'use strict';
(function () {
  // Thông báo bản mới (1.8.6-test): gọi mạng tự động tối đa 1 lần/24 giờ,
  // nhưng kết quả bản mới đã biết được cache trong chrome.storage.local để
  // dòng chú ý hiện ngay khi mở panel dù chưa tới hạn kiểm tra lại.
  // Có bản mới hơn thì CHỈ hiện một dòng nhỏ dưới tiêu đề chat; bấm
  // "Tải về" mới mở hộp giới thiệu (highlights, hoặc câu dự phòng) với
  // nút Tải / Hủy. Notes kỹ thuật trong version.json không hiện cho
  // người dùng thường. Không còn cơ chế "Để sau"/bỏ qua chặn thông báo.
  const DAY_MS = 24 * 60 * 60 * 1000;
  const KEYS = {
    url: 'hisUpdateManifestUrl',
    lastCheck: 'hisUpdateLastCheckAt',
    cache: 'hisUpdateKnownVersion',
    // Khóa cũ của cơ chế "Để sau" (trước 1.8.6): chỉ còn để dọn, không đọc.
    skippedLegacy: 'hisUpdateSkippedVersion'
  };
  const MAX_HIGHLIGHTS = 6;
  const MAX_HIGHLIGHT_CHARS = 160;
  const FALLBACK_HIGHLIGHT = 'Bản cập nhật mới tối ưu trải nghiệm.';
  // 1.9.4 P0-005/P1-010: đường cập nhật ĐÓNG BĂNG cho tới khi có artifact
  // addon bất biến cài được trên máy sạch. version.json hiện không có
  // zipUrl/sha256 nên không thông báo, không mời tải. Khi có artifact
  // thật, chỉ chấp nhận đúng allowlist dưới đây + SHA-256 bắt buộc;
  // archive nhánh di động (main.zip), host/repo/file khác, thiếu/sai hash đều
  // bị từ chối. Không bịa URL/hash trong code hay version.json.
  const UPDATE_TIMEOUT_MS = 8000;
  const MANIFEST_ALLOWLIST = 'https://raw.githubusercontent.com/Vinhdo5885/home-clinic-chatbot/main/version.json';
  const ZIP_ALLOWLIST = 'https://github.com/Vinhdo5885/home-clinic-chatbot/releases/latest/download/Home-Clinic-Chatbot-Chrome.zip';
  function allowedManifestUrl(value) {
    const u = httpsUrl(value);
    return u && u.href === MANIFEST_ALLOWLIST ? u : null;
  }
  function allowedZipUrl(value) {
    const u = httpsUrl(value);
    if (!u || u.hostname !== 'github.com' || u.search || u.hash) return null;
    return u.href === ZIP_ALLOWLIST ? u : null;
  }
  let shownInfo = null;

  function parseSemver(value) {
    if (typeof value !== 'string') return null;
    const m = value.trim().match(/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*)(?:\.(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*))*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/);
    if (!m) return null;
    return { raw: value.trim(), core: [Number(m[1]), Number(m[2]), Number(m[3])], pre: m[4] ? m[4].split('.') : null };
  }

  function compareSemver(a, b) {
    const x = parseSemver(a), y = parseSemver(b);
    if (!x || !y) return null;
    for (let i = 0; i < 3; i++) if (x.core[i] !== y.core[i]) return x.core[i] < y.core[i] ? -1 : 1;
    if (!x.pre && !y.pre) return 0;
    if (!x.pre) return 1;
    if (!y.pre) return -1;
    const len = Math.max(x.pre.length, y.pre.length);
    for (let i = 0; i < len; i++) {
      if (x.pre[i] === undefined) return -1;
      if (y.pre[i] === undefined) return 1;
      if (x.pre[i] === y.pre[i]) continue;
      const xn = /^\d+$/.test(x.pre[i]), yn = /^\d+$/.test(y.pre[i]);
      if (xn && yn) return Number(x.pre[i]) < Number(y.pre[i]) ? -1 : 1;
      if (xn !== yn) return xn ? -1 : 1;
      return x.pre[i] < y.pre[i] ? -1 : 1;
    }
    return 0;
  }

  function httpsUrl(value) {
    try {
      const u = new URL(String(value || '').trim());
      if (u.protocol !== 'https:' || u.username || u.password) return null;
      return u;
    } catch (_) { return null; }
  }

  function cleanText(value, max) {
    return String(value == null ? '' : value)
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ')
      .replace(/\s+/g, ' ').trim().slice(0, max);
  }

  // Tính năng nổi bật cho người dùng thường: mảng chuỗi ngắn, bỏ thẻ HTML,
  // giới hạn số mục/độ dài; khi hiện luôn dùng textContent, không innerHTML.
  function cleanHighlights(value) {
    if (!Array.isArray(value)) return [];
    const out = [];
    for (const item of value) {
      if (typeof item !== 'string') continue;
      const text = cleanText(item.replace(/<[^>]*>/g, ' '), MAX_HIGHLIGHT_CHARS);
      if (text && !out.includes(text)) out.push(text);
      if (out.length >= MAX_HIGHLIGHTS) break;
    }
    return out;
  }

  function validateManifest(data) {
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('File version.json không đúng định dạng.');
    if (!parseSemver(data.version)) throw new Error('Số phiên bản trong version.json không đúng dạng 1.2.3.');
    const zip = allowedZipUrl(data.zipUrl);
    if (!zip) throw new Error('Chưa có gói cập nhật cài được trong danh sách cho phép.');
    let publishedAt = '';
    if (data.publishedAt) {
      const d = new Date(data.publishedAt);
      if (Number.isNaN(d.getTime())) throw new Error('Ngày phát hành trong version.json không hợp lệ.');
      publishedAt = d.toISOString();
    }
    const sha256 = data.sha256 ? String(data.sha256).trim().toLowerCase() : '';
    if (!/^[a-f0-9]{64}$/.test(sha256)) throw new Error('Gói cập nhật thiếu mã SHA-256 bắt buộc.');
    return {
      version: String(data.version).trim(),
      zipUrl: zip.href,
      highlights: cleanHighlights(data.highlights),
      notes: cleanText(data.notes, 500),
      publishedAt,
      sha256
    };
  }

  // Cache chỉ giữ đúng phần cần để hiện lại dòng chú ý + hộp giới thiệu.
  function cacheOf(info) {
    return {
      version: info.version,
      zipUrl: info.zipUrl,
      highlights: info.highlights || [],
      publishedAt: info.publishedAt || '',
      sha256: info.sha256
    };
  }

  function storageGet(keys) {
    return new Promise((resolve) => chrome.storage.local.get(keys, (v) => resolve(v || {})));
  }
  function storageSet(values) {
    return new Promise((resolve) => chrome.storage.local.set(values, resolve));
  }
  function storageRemove(key) {
    return new Promise((resolve) => {
      try {
        const p = chrome.storage.local.remove(key, resolve);
        if (p && typeof p.then === 'function') p.then(resolve, resolve);
      } catch (_) { resolve(); }
    });
  }
  function currentVersion() {
    // Một nguồn phiên bản: manifest. Không đọc được thì không thông báo
    // cập nhật (không dùng số dự phòng cũ).
    try { return chrome.runtime.getManifest().version || ''; } catch (_) { return ''; }
  }
  function configuredUrl() {
    // URL override cũ trong storage bị bỏ hẳn (dọn ở checkForUpdate);
    // chỉ link đóng gói trong code và vẫn phải qua allowlist.
    const fallback = typeof window !== 'undefined' ? window.UPDATE_MANIFEST_URL : '';
    return String(fallback || '').trim();
  }
  async function hasOrigin(url) {
    try { return !!(await chrome.permissions.contains({ origins: [url.origin + '/*'] })); }
    catch (_) { return false; }
  }
  async function requestOrigin(url) {
    if (await hasOrigin(url)) return true;
    try { return !!(await chrome.permissions.request({ origins: [url.origin + '/*'] })); }
    catch (_) { return false; }
  }

  function els() {
    return {
      notice: document.getElementById('update-notice'),
      noticeText: document.getElementById('update-notice-text'),
      open: document.getElementById('update-open'),
      dialog: document.getElementById('update-dialog'),
      dialogTitle: document.getElementById('update-dialog-title'),
      highlights: document.getElementById('update-highlights'),
      highlightsFallback: document.getElementById('update-highlights-fallback'),
      download: document.getElementById('update-download'),
      cancel: document.getElementById('update-cancel'),
      status: document.getElementById('update-status')
    };
  }
  function setStatus(text) { const e = els(); if (e.status) e.status.textContent = text; }

  function openDialog(dialog) {
    if (!dialog || dialog.open) return;
    if (typeof dialog.showModal === 'function') {
      try { dialog.showModal(); return; } catch (_) { /* dự phòng bên dưới */ }
    }
    dialog.open = true;
  }
  function closeDialog(dialog) {
    if (!dialog) return;
    if (typeof dialog.close === 'function' && dialog.open) {
      try { dialog.close(); return; } catch (_) { /* dự phòng bên dưới */ }
    }
    dialog.open = false;
  }

  function bindNoticeEvents() {
    const e = els();
    if (e.open && !e.open.dataset.updateBound) {
      e.open.dataset.updateBound = '1';
      e.open.addEventListener('click', () => { if (shownInfo) showUpdateDialog(shownInfo); });
    }
    if (e.cancel && !e.cancel.dataset.updateBound) {
      e.cancel.dataset.updateBound = '1';
      // Hủy chỉ đóng hộp giới thiệu; dòng chú ý nhỏ vẫn còn.
      e.cancel.addEventListener('click', () => closeDialog(els().dialog));
    }
  }

  // Một phần tử dòng chú ý duy nhất trong HTML, cập nhật tại chỗ nên gọi
  // nhiều lần không trùng dòng. Nhận info (đã validate hoặc chưa đều được
  // kiểm tra lại); bằng/cũ hơn bản đang dùng thì không hiện.
  function showUpdateNotice(info) {
    let clean;
    try { clean = validateManifest(info); } catch (_) { return false; }
    if (!(compareSemver(clean.version, currentVersion()) > 0)) { hideUpdateNotice(); return false; }
    const e = els();
    if (!e.notice || !e.noticeText) return false;
    shownInfo = clean;
    bindNoticeEvents();
    e.noticeText.textContent = 'Đã có phiên bản tối ưu mới ' + clean.version;
    if (e.open) e.open.setAttribute('aria-label', 'Tải về phiên bản mới ' + clean.version);
    e.notice.hidden = false;
    return true;
  }

  function hideUpdateNotice() {
    shownInfo = null;
    const e = els();
    if (e.notice) e.notice.hidden = true;
    closeDialog(e.dialog);
  }

  function showUpdateDialog(info) {
    const e = els();
    if (!e.dialog) return false;
    bindNoticeEvents();
    e.dialogTitle.textContent = 'Giới thiệu phiên bản mới ' + info.version;
    const items = (info.highlights || []).map((text) => {
      const li = document.createElement('li');
      li.textContent = text;
      return li;
    });
    e.highlights.replaceChildren(...items);
    e.highlights.hidden = !items.length;
    e.highlightsFallback.textContent = FALLBACK_HIGHLIGHT;
    e.highlightsFallback.hidden = !!items.length;
    // Chỉ hộp này mới nhận link tải, và chỉ zipUrl HTTPS đã kiểm tra.
    e.download.href = info.zipUrl;
    e.download.setAttribute('target', '_blank');
    e.download.setAttribute('rel', 'noopener noreferrer');
    e.download.setAttribute('aria-label', 'Tải phiên bản mới ' + info.version);
    openDialog(e.dialog);
    return true;
  }

  // Cache còn mới hơn bản đang dùng thì hiện ngay; cache hỏng/bằng/cũ hơn
  // thì dọn và không hiện. Trả info đang hiện (nếu có).
  async function showCached(cached) {
    if (!cached) return null;
    let info = null;
    try { info = validateManifest(cached); } catch (_) { info = null; }
    if (!info || !(compareSemver(info.version, currentVersion()) > 0)) {
      await storageRemove(KEYS.cache);
      hideUpdateNotice();
      return null;
    }
    return showUpdateNotice(info) ? info : null;
  }

  async function checkForUpdate(options) {
    const manual = !!(options && options.manual);
    const now = options && Number.isFinite(options.now) ? options.now : Date.now();
    const stored = await storageGet([KEYS.url, KEYS.lastCheck, KEYS.cache, KEYS.skippedLegacy]);
    if (stored[KEYS.skippedLegacy]) await storageRemove(KEYS.skippedLegacy);
    if (stored[KEYS.url]) await storageRemove(KEYS.url); // bỏ override cũ
    const rawUrl = configuredUrl();
    if (!rawUrl) {
      await storageRemove(KEYS.cache);
      hideUpdateNotice();
      setStatus('Chưa cấu hình link cập nhật. Addon không gọi mạng để kiểm tra bản mới.');
      return { state: 'unconfigured' };
    }
    // Hiện ngay bản mới đã biết từ cache trước khi xét hạn 24 giờ/mạng.
    const cached = await showCached(stored[KEYS.cache]);
    const url = allowedManifestUrl(rawUrl);
    if (!url) {
      if (manual) setStatus('Link version.json không hợp lệ. Hãy dán link HTTPS đầy đủ rồi lưu lại.');
      return { state: 'invalid-url', info: cached || undefined };
    }
    if (!manual && Number(stored[KEYS.lastCheck] || 0) > now - DAY_MS) {
      return { state: 'throttled', info: cached || undefined };
    }

    const permitted = manual ? await requestOrigin(url) : await hasOrigin(url);
    if (!permitted) {
      if (manual) setStatus('Chưa được cấp quyền đọc ' + url.origin + '. ');
      return { state: 'no-permission', info: cached || undefined };
    }

    await storageSet({ [KEYS.lastCheck]: now });
    try {
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = controller ? setTimeout(() => controller.abort(), UPDATE_TIMEOUT_MS) : null;
      let response;
      try {
        response = await fetch(url.href, {
          method: 'GET', credentials: 'omit', cache: 'no-store',
          headers: { Accept: 'application/json' },
          ...(controller ? { signal: controller.signal } : {})
        });
      } finally { if (timer) clearTimeout(timer); }
      if (!response.ok) throw new Error('Máy chủ cập nhật trả lỗi ' + response.status + '. Kiểm tra lại link version.json.');
      const info = validateManifest(await response.json());
      if (!(compareSemver(info.version, currentVersion()) > 0)) {
        await storageRemove(KEYS.cache);
        hideUpdateNotice();
        setStatus('Bạn đang dùng bản mới nhất v' + currentVersion() + '.');
        return { state: 'current', info };
      }
      await storageSet({ [KEYS.cache]: cacheOf(info) });
      showUpdateNotice(info);
      setStatus('Đã có phiên bản tối ưu mới ' + info.version + '. Bấm Tải về ở dòng thông báo trên đầu khung chat để xem giới thiệu.');
      return { state: 'available', info };
    } catch (error) {
      // Lỗi mạng giữ nguyên dòng chú ý từ cache (nếu có); không cache thì không hiện gì.
      if (!cached) hideUpdateNotice();
      if (manual) setStatus('Không kiểm tra được bản mới: ' + cleanText(error && error.message ? error.message : 'lỗi mạng', 240) + ' Hãy kiểm tra mạng và link version.json.');
      return { state: 'error', error, info: cached || undefined };
    }
  }

  async function init() {
    // Không có mục Cập nhật trong Cài đặt (1.8.9): chỉ kiểm tra tự động
    // tối đa 1 lần/24 giờ + cache; có bản mới hơn mới hiện một dòng nhỏ
    // dưới tiêu đề chat, không có bản mới/lỗi mạng thì không hiện gì.
    if (!els().notice) return;
    bindNoticeEvents();
    await checkForUpdate({ manual: false });
  }

  const api = {
    KEYS, DAY_MS, FALLBACK_HIGHLIGHT, UPDATE_TIMEOUT_MS, MANIFEST_ALLOWLIST,
    parseSemver, compareSemver, httpsUrl, allowedManifestUrl, allowedZipUrl,
    validateManifest, showUpdateNotice, hideUpdateNotice, showUpdateDialog,
    checkForUpdate, init
  };
  if (typeof window !== 'undefined') window.HIS_UPDATE = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof document !== 'undefined' && !(typeof window !== 'undefined' && window.__HIS_UPDATE_TEST__)) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
  }
})();
