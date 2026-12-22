'use strict';
// Cổng nhạy cảm DÙNG CHUNG (1.9.4-test, P0-008): một bản chặt nhất cho
// AI trực tiếp/tự động, hàng chờ câu chưa trả lời, phản hồi, xuất file,
// popup/form cục bộ. relay/worker.js và mac-api/server.js chạy ở máy
// riêng nên giữ BẢN SAO của đúng file này (relay/sensitive-policy.js,
// mac-api/sensitive-policy.js); test corpus chung
// (tests/sensitive-corpus.js + tests/test-safety-1.9.4.js) chứng minh
// ba bản cho cùng quyết định và so khớp nội dung để bản sao không lệch.
//
// Giới hạn thật: regex không bảo đảm bắt hết tên riêng không nhãn/không
// dấu. Vì vậy nghi nhạy cảm là CHẶN trước mọi fetch ra ngoài, giao diện
// vẫn cảnh báo không nhập dữ liệu bệnh nhân, và Admin vẫn phải duyệt.
(function () {
  const cleanText = (value) => String(value ?? '').replace(/\s+/g, ' ').trim();
  const noAccentText = (value) => cleanText(value).toLocaleLowerCase('vi-VN')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');

  // Lớp nền (trước đây là scrubSensitiveText trong chatbot.js).
  function scrubSensitiveText(input) {
    let text = String(input || '');
    const found = [];
    const apply = (label, pattern, replacement) => {
      if (pattern.test(text)) found.push(label);
      pattern.lastIndex = 0;
      text = text.replace(pattern, replacement);
    };
    apply('khóa/mật khẩu/token', /\b(?:bearer\s+\S+|sk-[A-Za-z0-9_-]{8,}|AIza[0-9A-Za-z_-]{10,}|(?:api[_ -]?key|access[_ -]?token|token|mật khẩu|mat khau|password)\s*[:=]\s*\S+)/gi, '[đã ẩn bí mật]');
    apply('email', /[\w.+-]+@[\w-]+\.[\w.]+/g, '[email đã ẩn]');
    apply('thông tin định danh/hồ sơ theo nhãn',
      /(họ\s*(?:và\s*)?tên|tên bệnh nhân|bệnh nhân|mã bệnh nhân|mã BN|mã bệnh án|mã hồ sơ|số bệnh án|CCCD|CMND|căn cước|thẻ BHYT|số thẻ|mã thẻ|điện thoại|SĐT|địa chỉ|ngày sinh|chẩn đoán|kết luận|điều trị)\s*[:\-]\s*[^,;|\n]+/gi,
      '$1: [đã ẩn]');
    apply('ngày tháng năm', /\b\d{1,2}[\/-]\d{1,2}[\/-](?:19|20)\d{2}\b/g, '[ngày đã ẩn]');
    apply('dãy số dài (mã/số điện thoại/CCCD)', /\b\d[\d .-]{6,}\d\b/g, '[số đã ẩn]');
    apply('mã chữ-số dài', /\b(?=[A-Za-z0-9-]*\d)(?=[A-Za-z0-9-]*[A-Za-z])[A-Za-z0-9-]{10,}\b/g, '[mã đã ẩn]');
    return { text, found: [...new Set(found)] };
  }

  // Lớp chặt (trước đây chỉ hàng chờ trong unanswered.js có): bí mật rộng
  // hơn, URL, họ tên Việt, tên sau bệnh nhân/ông/bà/cháu, ngày ISO/chữ,
  // năm sinh, dãy số từ 7 chữ số, tên miền, mã theo nhãn không dấu hai
  // chấm. Giữ mã MSG công khai.
  function scrubQuestion(input) {
    let text = cleanText(input);
    const found = [];
    const msgCodes = [];
    text = text.replace(/MSG\s?\d+/gi, (code) => {
      msgCodes.push(code.toUpperCase().replace(/\s+/g, ''));
      return `\uE000${msgCodes.length - 1}\uE001`;
    });
    const first = scrubSensitiveText(text);
    text = first.text;
    found.push(...first.found);
    const apply = (label, pattern, replacement) => {
      if (pattern.test(text)) found.push(label);
      pattern.lastIndex = 0;
      text = text.replace(pattern, replacement);
    };
    apply('khóa/mật khẩu/token',
      /\b(?:bearer\s+\S+|sk-[A-Za-z0-9_-]{8,}|AIza[0-9A-Za-z_-]{10,}|ghp_[A-Za-z0-9]{10,}|github_pat_[A-Za-z0-9_]{10,}|AKIA[0-9A-Z]{16}|xox[baprs]-[A-Za-z0-9-]{10,}|eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.\S*|(?:api[_ -]?key|access[_ -]?token|refresh[_ -]?token|token|secret|password|mật khẩu|mat khau|mã xác thực|ma xac thuc|otp|totp|mã đồng bộ|ma dong bo|khóa bí mật)\s*(?:là|la|:|=|-)\s*\S+)/gi,
      '[đã ẩn bí mật]');
    apply('email', /[\w.+-]+@[\w-]+\.[\w.]+/g, '[email đã ẩn]');
    apply('đường dẫn', /https?:\/\/\S+/gi, '[đường dẫn đã ẩn]');
    apply('đường dẫn', /\b(?:www\.\S+|[a-z0-9-]+\.(?:com|vn|net|org|io|dev|info|edu|gov)(?:\/\S*)?)/gi, '[đường dẫn đã ẩn]');
    apply('thông tin định danh/hồ sơ theo nhãn',
      /(họ\s*(?:và\s*)?tên|tên bệnh nhân|mã bệnh nhân|mã BN|mã bệnh án|mã hồ sơ|số bệnh án|CCCD|CMND|căn cước|thẻ BHYT|số thẻ|mã thẻ|điện thoại|SĐT|địa chỉ|ngày sinh|chẩn đoán|kết luận)\s*(?:là|:|=|-)\s*[^,;|]+/gi,
      '$1: [đã ẩn]');
    apply('thông tin định danh/hồ sơ theo nhãn',
      /\b(mã bệnh nhân|mã BN|mã hồ sơ|mã bệnh án|số bệnh án|CCCD|CMND|căn cước|số thẻ|mã thẻ|điện thoại|SĐT)\s+(?!(?:19|20)\d{2}\b)[A-Za-z0-9]{3,}\b/gi,
      '$1 [đã ẩn]');
    apply('họ tên',
      /(?:Nguyễn|Trần|Lê|Phạm|Hoàng|Huỳnh|Phan|Vũ|Võ|Đặng|Bùi|Đỗ|Hồ|Ngô|Dương|Lý)(?:\s+[A-ZÀ-ỸĐ][\p{Ll}]+){1,3}/gu,
      '[tên đã ẩn]');
    apply('họ tên',
      /((?:bệnh nhân|ông|bà|cháu)\s+)(?:[A-ZÀ-ỸĐ][\p{Ll}]+\s+){1,3}[A-ZÀ-ỸĐ][\p{Ll}]+/gu,
      '$1[tên đã ẩn]');
    apply('ngày tháng năm',
      /\b(?:\d{1,2}[\/-]\d{1,2}[\/-](?:19|20)\d{2}|(?:19|20)\d{2}-\d{1,2}-\d{1,2}|ngày\s+\d{1,2}\s+tháng\s+\d{1,2}\s+năm\s+(?:19|20)\d{2})\b/gi,
      '[ngày đã ẩn]');
    apply('năm sinh', /(năm sinh|sinh năm)\s+(?:19|20)\d{2}\b/gi, '$1 [đã ẩn]');
    apply('dãy số dài (mã/số điện thoại/CCCD)', /\b\d(?:[ .-]?\d){7,}\b/g, '[số đã ẩn]');
    apply('dãy số dài (mã/số điện thoại/CCCD)', /\b\d{7,}\b/g, '[số đã ẩn]');
    apply('mã chữ-số dài', /\b(?=[A-Za-z0-9-]*\d)(?=[A-Za-z0-9-]*[A-Za-z])[A-Za-z0-9-]{10,}\b/g, '[mã đã ẩn]');
    text = text.replace(/\uE000(\d+)\uE001/g, (all, i) => msgCodes[Number(i)] || '');
    return { text: cleanText(text), found: [...new Set(found)] };
  }

  // Dấu hiệu nghi nhạy cảm ngoài phần đã che: chỉ tính khi có giá trị đi
  // kèm, tên ô như "ngày sinh"/"địa chỉ" đứng một mình không bị nghi.
  function suspectSignals(question) {
    const q = noAccentText(question);
    const signals = [];
    if (/ngay sinh[^a-z0-9]{0,4}\d|sinh nam\s+\d|nam sinh\s+\d/.test(q)) signals.push('ngày sinh');
    if (/dia chi[^a-z0-9]{0,4}(\d|duong|pho|thon|xa |huyen|tinh|so )/.test(q)) signals.push('địa chỉ');
    if (/chan doan\s*(la|:|=|cua benh nhan)/.test(q)) signals.push('chẩn đoán cá nhân');
    // Năm trơn sau nhãn ("thẻ BHYT 2026") không phải giá trị định danh.
    if ([...q.matchAll(/(?:cccd|cmnd|can cuoc|the bhyt|ma the|so the|dien thoai|sdt|ma benh nhan|ma bn|ma ho so|ma benh an)[^a-z0-9]{0,4}([a-z0-9]{4,})/g)]
      .some((m) => !/^(19|20)\d{2}$/.test(m[1]))) signals.push('mã định danh');
    if (/(benh nhan|ho ten)\s+[A-ZÀ-ỸĐ]/u.test(cleanText(question))) signals.push('họ tên bệnh nhân');
    return signals;
  }

  // Bí mật/xác thực không ghi hàng chờ, kể cả đã che. "Token" ký số USB
  // là nghiệp vụ thường nên chỉ chặn token khi kèm giá trị.
  function hasSecret(question) {
    const q = noAccentText(question);
    return /\b(bearer\s+\S+|sk-[a-z0-9_-]{8,}|aiza[0-9a-z_-]{10,}|ghp_|github_pat_)/.test(q)
      || /\b(mat khau|password|api[_ -]?key|secret|ma xac thuc|ma dong bo|khoa bi mat|otp|totp|authenticator)\b/.test(q)
      || /\b(access[_ -]?token|refresh[_ -]?token|token)\s*(la|:|=|-)\s*\S+/.test(q);
  }

  // Lớp kiểm lại phía máy chủ trước đây chỉ relay có (nhãn kèm giá trị
  // không dấu, ngày hợp lệ, số nhóm dài, mã liền dài): gộp vào cùng cổng
  // để addon/relay/Mac không còn quyết định khác nhau.
  const ALL_LABELS = [
    'can cuoc cong dan', 'so the bhyt', 'ma dong bo', 'khoa bi mat',
    'access token', 'refresh token', 'so dien thoai', 'ten benh nhan',
    'ma benh nhan', 'ma tiep nhan', 'so tiep nhan', 'so bao hiem',
    'ma bao hiem', 'ho va ten', 'mat khau', 'password', 'can cuoc',
    'the bhyt', 'ma bhyt', 'so bhyt', 'dien thoai', 'ngay sinh',
    'ho ten', 'ma ho so', 'so ho so', 'dia chi', 'api key',
    'passwd', 'apikey', 'token', 'secret', 'email', 'cccd', 'cmnd',
    'bhyt', 'sdt',
  ];
  const STRONG_LABELS = [
    'can cuoc cong dan', 'so the bhyt', 'ma dong bo', 'access token',
    'refresh token', 'so dien thoai', 'ma benh nhan', 'ma tiep nhan',
    'so tiep nhan', 'so bao hiem', 'ma bao hiem', 'mat khau', 'password',
    'can cuoc', 'ma bhyt', 'so bhyt', 'ma ho so', 'so ho so', 'api key',
    'passwd', 'apikey', 'token', 'secret', 'cccd', 'cmnd', 'sdt',
  ];
  const NON_VALUE_WORDS = new Set([
    'gi', 'sao', 'nao', 'dau', 'the', 'nhu', 'co', 'khong', 'bi', 'da',
    'se', 'can', 'phai', 'cua', 'trong', 'o', 'tren', 'duoi', 'nay',
    'do', 'het', 'sai', 'dung', 'loi', 'expired', 'invalid', 'rong',
    'chua', 'thieu', 'mat', 'quen', 'cu', 'moi', 'khac', 'giong',
    'trung', 'hop', 'duoc',
  ]);
  function hasDateValue(text) {
    for (const m of text.matchAll(/\b(19|20)\d{2}-(\d{1,2})-(\d{1,2})\b/g)) {
      const month = Number(m[2]), day = Number(m[3]);
      if (month >= 1 && month <= 12 && day >= 1 && day <= 31) return true;
    }
    for (const m of text.matchAll(/(?<![\d.])(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4}|\d{2})(?!\d)/g)) {
      const day = Number(m[1]), month = Number(m[2]), year = m[3];
      if (day < 1 || day > 31 || month < 1 || month > 12) continue;
      if (year.length === 4 && (Number(year) < 1900 || Number(year) > 2100)) continue;
      return true;
    }
    return false;
  }
  function serverSideSensitive(rawText) {
    if (rawText == null) return false;
    const text = String(rawText);
    const ascii = noAccentText(text);
    const noMsg = text.replace(/\bMSG\d{1,6}\b/gi, 'MSG');
    if (/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i.test(text)) return true;
    if (/https?:\/\/|www\./i.test(text)) return true;
    if (/\b[a-z0-9-]+\.(com|vn|net|org|io|dev|info|edu|gov)(\b|\/)/i.test(text)) return true;
    const tokenPatterns = [
      /\b(ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{16,}\b/,
      /\bgithub_pat_[A-Za-z0-9_]{16,}\b/,
      /\bsk-[A-Za-z0-9_-]{16,}\b/,
      /\bAKIA[0-9A-Z]{16}\b/,
      /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/,
      /\bAIza[0-9A-Za-z_-]{20,}\b/,
      /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\./,
      /-----BEGIN\b/,
      /\bbearer\s+[A-Za-z0-9._-]{8,}/i,
    ];
    if (tokenPatterns.some((re) => re.test(text))) return true;
    if (hasDateValue(text)) return true;
    if (/\bngay\s+\d{1,2}\s+thang\s+\d{1,2}\s+nam\s+\d{2,4}\b/.test(ascii)) return true;
    if (/\b(sinh nam|nam sinh)\s*[:=]?\s*(19|20)\d{2}\b/.test(ascii)) return true;
    if (/\d{7,}/.test(noMsg)) return true;
    for (const m of noMsg.matchAll(/\d+(?:[ .\-]\d+)+/g)) {
      if (m[0].replace(/\D/g, '').length >= 9) return true;
    }
    for (const m of noMsg.matchAll(/[A-Za-z0-9]{12,}/g)) {
      if (/[A-Za-z]/.test(m[0]) && /\d/.test(m[0])) return true;
    }
    const sepRe = new RegExp(
      `\\b(?:${ALL_LABELS.join('|')})\\b\\s*(?::|=|\\bla\\b)\\s*["']?([^\\s,;.?!]+)`, 'g');
    for (const m of ascii.matchAll(sepRe)) {
      const value = m[1].replace(/^["'(\[]+|["')\]]+$/g, '');
      if (value && !NON_VALUE_WORDS.has(value)) return true;
    }
    const strongRe = new RegExp(
      `\\b(?:${STRONG_LABELS.join('|')})\\b\\s+([a-z0-9]*\\d[a-z0-9]*)\\b`, 'g');
    for (const m of ascii.matchAll(strongRe)) {
      const value = m[1];
      if (value.length < 3) continue;
      if (/^(19|20)\d{2}$/.test(value)) continue;
      return true;
    }
    return false;
  }

  // Quyết định duy nhất: blocked = bí mật HOẶC phần đã che HOẶC dấu hiệu
  // nghi HOẶC lớp máy chủ. Mọi đường ra ngoài (AI/fetch/relay) phải dừng
  // khi blocked; đường lưu cục bộ chỉ giữ text đã che + cờ suspect, và
  // bí mật thì không lưu.
  function assessSensitive(input) {
    const raw = String(input ?? '');
    const scrubbed = scrubQuestion(raw);
    const signals = suspectSignals(raw);
    const secret = hasSecret(raw);
    const server = serverSideSensitive(raw);
    return {
      text: scrubbed.text,
      found: scrubbed.found,
      signals,
      secret,
      server,
      suspect: scrubbed.found.length > 0 || signals.length > 0 || server,
      blocked: secret || scrubbed.found.length > 0 || signals.length > 0 || server,
    };
  }
  const isSensitiveBlocked = (input) => assessSensitive(input).blocked;

  const api = {
    cleanText, noAccentText, scrubSensitiveText, scrubQuestion,
    suspectSignals, hasSecret, serverSideSensitive, assessSensitive,
    isSensitiveBlocked,
  };
  if (typeof globalThis !== 'undefined') globalThis.HisSensitivePolicy = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
