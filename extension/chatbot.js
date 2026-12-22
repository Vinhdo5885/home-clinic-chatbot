const $ = (id) => document.getElementById(id);
// Cổng nhạy cảm dùng chung 1.9.4 (P0-008): sensitive-policy.js nạp trước
// file này ở sidepanel/content script/test. Thiếu policy là lỗi đóng gói.
if (!globalThis.HisSensitivePolicy) throw new Error('Thiếu sensitive-policy.js.');
const { scrubSensitiveText, scrubQuestion: scrubSensitiveStrict,
  assessSensitive } = globalThis.HisSensitivePolicy;
const clean = (value) => String(value ?? '').replace(/\s+/g, ' ').trim();
const lower = (value) => clean(value).toLocaleLowerCase('vi-VN');
const ABBREVIATIONS = { bn:'benh nhan', cls:'can lam sang', bhyt:'bao hiem y te', bhxh:'bao hiem xa hoi', hddt:'hoa don dien tu', badn:'benh an dai ngay', ksk:'kham suc khoe', kcb:'kham chua benh', cdha:'chan doan hinh anh', tdcn:'tham do chuc nang', hsba:'ho so benh an', emr:'benh an dien tu', ds:'danh sach', hd:'huong dan', hdsd:'huong dan su dung', xml:'xml bao hiem', vpi:'vien phi', dv:'dich vu', xn:'xet nghiem', sa:'sieu am', ct:'cat lop vi tinh', mri:'cong huong tu' };
const noAccent = (value) => lower(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd')
  .replace(/\b(bn|cls|bhyt|bhxh|hddt|badn|ksk|kcb|cdha|tdcn|hsba|emr|ds|hdsd|vpi|dv|xn|sa|ct|mri)\b/g, (m) => ABBREVIATIONS[m] || m);
const escapeHtml = (value) => String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const CHATBOT_STOPWORDS = new Set(('cach lam sao nhu nao gi toi minh ban xin giup hoi muon la va cua trong tren khi voi mot cac nhung nay').split(' '));

function chatbotWords(text) {
  return [...new Set(noAccent(text).split(/[^a-z0-9]+/).filter((word) => word.length > 1 && !CHATBOT_STOPWORDS.has(word)))];
}


// 1.9.3, quyết định chủ dự án 16/12/2026 17:20 +07: mở khóa mọi phần
// TRỪ ba nhóm vẫn thuộc Admin — (1) Cấu hình hệ thống, (2) phân quyền,
// (3) Quản trị hệ thống. Danh mục, báo cáo và cấu hình nghiệp vụ NGOÀI
// menu Cấu hình hệ thống mở cho người thường; không khóa chỉ vì chữ
// "cấu hình"/"tham số"/nhãn Admin cũ trong dữ liệu. Phân loại theo menu/
// nội dung thật: đường menu chứa Cấu hình hệ thống/Quản trị hệ thống/phân
// quyền thì khóa (gồm menu Cấu hình nghiệp vụ nằm TRONG Cấu hình hệ thống
// và 927 tham số tra ở đúng menu đó, cấu hình cổng/thanh toán/kết nối
// thuộc nhóm này). Nhóm mơ hồ không xác định được là ngoài ba nhóm trên
// thì giữ khóa và ghi rõ ở đây: HL7 FHIR Configuration (Test kết nối có
// trường xác thực, Message log có mã bệnh án), cấu hình liên thông DMS
// Trạm-Điểm trạm + tổng quan của nó (gồm bước phân quyền), cấu hình ký số
// hệ thống/tổng quan HMIS (không menu ngoài ba nhóm đã xác minh), lá Danh
// mục hệ thống/Danh mục chức năng hệ thống/Quản lý log tập trung Mongodb/
// Danh mục form động (trùng Cấu hình form động), tài khoản cổng, import
// gộp người dùng-nhân viên, API/DevTools của báo cáo, ký danh mục BHXH/
// danh mục phiếu CA. Secret/giá trị nhạy cảm/dữ liệu bệnh nhân vẫn bị
// scrub và không gửi AI; cài đặt kỹ thuật addon/API/hàng chờ vẫn chỉ hiện
// trong phiên Admin như cũ (chỉ che giao diện), không mở API key.
function lockedMenuPath(path) {
  if (!Array.isArray(path) || !path.length) return false;
  return path.includes('Cấu hình hệ thống') || path.includes('Quản trị hệ thống')
    || path.some((x) => /phân quyền/i.test(x));
}
// Menu người hỏi được thấy: bản đồ thường + menu Admin cũ đã phân loại
// ngoài ba nhóm khóa; phiên Admin thấy toàn bộ.
function visibleMenuEntries() {
  return [...MENU_MAP_ENTRIES];
}
// FAQ/KB: nhãn audience cũ không quyết định nữa; chỉ nội dung thuộc ba
// nhóm khóa (hoặc nhóm mơ hồ ở trên) mới khóa, kể cả mục cũ ghi user như
// phân quyền báo cáo/tham số cấu hình hệ thống BADN.
const RESTRICTED_PHRASES = [
  'cau hinh he thong', 'cau hinh tham so', 'tham so he thong', 'phan quyen',
  'cap quyen', 'gan quyen', 'thu hoi quyen', 'quyen root', 'tai khoan root',
  'quan tri he thong', 'nhom nguoi dung', 'quan ly quyen', 'quan ly nguoi dung',
  'quan ly nhan vien', 'cau hinh menu', 'log phan quyen', 'cau hinh ket noi',
  'cau hinh cong', 'tai khoan cong', 'ket noi thanh toan', 'cau hinh thanh toan',
  'cau hinh qrcode', 'cau hinh form dong', 'quan ly form dong', 'cau hinh ky so',
  'cau hinh lien thong', 'dang ky lien thong', 'dang nhap saas',
  'quan ly kinh doanh', 'thiet lap he thong', 'thiet lap don vi',
  'reset mat khau', 'dat lai mat khau cho', 'tao tai khoan', 'them tai khoan',
  'xoa tai khoan', 'khoa tai khoan', 'mo khoa tai khoan', 'them nguoi dung',
  'tao nguoi dung', 'xoa nguoi dung', 'vai tro nguoi dung', 'hl7', 'fhir',
  'api key', 'client secret', 'access token', 'secret key', 'mat khau cong',
  'danh muc api', 'devtools', 'nang cap he thong', 'bao tri he thong',
];
// Diễn đạt lại thuộc ba nhóm khóa. Không bắt danh mục/khoa/phòng/giá dịch
// vụ/báo cáo nữa (đã mở), không bắt thao tác trên hồ sơ bệnh nhân.
const RESTRICTED_PATTERNS = [
  /\b(them|tao|sua|xoa|cap nhat|thiet lap|khai bao)\b[^.]{0,24}\b(nhan vien|nguoi dung|tai khoan|nhom nguoi dung)\b/,
  /\b(cap|gan|thu hoi|bo)\b[^.]{0,12}\bquyen\b/,
  /\b(doi|reset|dat lai)\b[^.]{0,16}\bmat khau\b[^.]{0,24}\b(nhan vien|nguoi dung|tai khoan|nguoi khac|dong nghiep)\b/,
  /\bmat khau\b[^.]{0,16}\b(admin|root|he thong|quan tri)\b/,
  /\b(cho|xem|biet|lay)\b[^.]{0,12}\bmat khau\b/,
];
const ACCOUNT_HELP_PHRASES = [
  'quen mat khau', 'khong dang nhap duoc', 'khong vao duoc his',
  'tai khoan bi khoa', 'sai mat khau',
];
// Errors that belong to the system (not end-user operations) go to
// VNPT support instead of chatbot guidance.
const SYSTEM_ERROR_PHRASES = [
  'loi he thong', 'may chu', 'server', 'ket noi', 'mat mang', 'mang cham',
  'het thoi gian cho', 'timeout', 'time out', 'khong phan hoi',
  'dich vu khong kha dung', 'exception', 'stack trace', 'database',
  'co so du lieu', 'internal server', 'bad gateway', 'service unavailable',
  'gateway', 'loi 500', 'loi 502', 'loi 503', 'loi 504', 'http 500',
  'khong ket noi duoc', 'loi dong bo', 'loi lien thong he thong',
];
const VNPT_SUPPORT_TEXT = 'Lỗi này thuộc về hệ thống, bạn liên hệ VNPT hỗ trợ để được kiểm tra nhé. Khi liên hệ, bạn gửi kèm ảnh chụp màn hình popup lỗi, thao tác bạn vừa làm và thời gian xảy ra lỗi để VNPT kiểm tra nhanh hơn.';
function isSystemError(text) {
  const t = noAccent(text);
  return SYSTEM_ERROR_PHRASES.some((phrase) => t.includes(phrase));
}

function strongRestrictedTopic(question) {
  const q = noAccent(question);
  if (ACCOUNT_HELP_PHRASES.some((phrase) => q.includes(phrase))) return 'account-help';
  if (RESTRICTED_PHRASES.some((phrase) => q.includes(phrase))) return 'restricted';
  if (RESTRICTED_PATTERNS.some((pattern) => pattern.test(q))) return 'restricted';
  // Chỉ ý định thuộc ba nhóm khóa (theo menu thật/danh sách mơ hồ) mới
  // chặn; ý định Admin cũ ngoài ba nhóm đã mở cho người thường.
  return null;
}

// Chủ đề thuộc ba nhóm khóa trong chính dữ liệu (FAQ/KB/ý định đã phân
// loại lại 1.9.3), để câu diễn đạt lại không lọt xuống kho chỉ vì không
// trùng nguyên chuỗi. Không dùng tên menu ở đây: tên menu ngắn như
// "Đăng ký lịch" được xét riêng bằng khớp menu khóa trong audienceGate.
// Khớp mờ này chỉ chặn khi không có ý định rõ ràng (xem audienceGate).
// Danh sách ngắn có chủ ý: bỏ dấu làm nhiều từ nội dung va chạm từ hỏi
// (thẻ/thế, lâm/làm, cận/cần, chờ/cho) nên không đưa chúng vào đây.

function restrictedTopic(question) {
  return strongRestrictedTopic(question);
}

// Chỉ chặn quyết định lâm sàng cho API ngoài; thao tác nhập liệu
// như "cách nhập chẩn đoán" vẫn là vận hành phần mềm.
function clinicalTopic(question) {
  const q = noAccent(question);
  return /(chan doan.*(bi benh|benh gi|mac benh)|benh nhan nay bi gi|ke thuoc gi|thuoc nao.*dieu tri|lieu (thuoc|dung|uong|tiem)|dieu tri (gi|nhu the nao|the nao)|chi dinh thuoc nao|doc ket qua xet nghiem.*benh nhan|ket qua nay co nguy hiem|co nen mo|phau thuat khong)/.test(q);
}

// Quyết định lâm sàng nêu rõ thì chặn ngay trong pipeline chính (1.9.3:
// trước đây câu "kê thuốc gì" vẫn xuống kho dự phòng). Hẹp hơn
// clinicalTopic dùng cho AI: thao tác nhập liệu như "nhập liều thuốc ở
// đâu", "cách nhập chẩn đoán" vẫn là vận hành phần mềm.
function clinicalDecision(question) {
  const q = noAccent(question);
  return /(ke thuoc gi|thuoc nao.*dieu tri|chi dinh thuoc nao|benh nhan nay bi gi|chan doan.*(bi benh|benh gi|mac benh)|ket qua nay co nguy hiem|co nen mo|phau thuat khong|lieu (thuoc|dung|uong|tiem) (gi|bao nhieu|the nao|ra sao)|lieu[^.]{0,24}bao nhieu|ke [^.]{0,32}lieu (bao nhieu|gi|the nao)|dieu tri (gi|nhu the nao|the nao)( |$))/.test(q);
}



// ---- Chế độ Admin: Authenticator cục bộ (admin-auth.js) ----
// Khóa giao diện trên máy này, không phải bảo mật máy chủ. Secret TOTP
// lưu chrome.storage.local; phiên 15 phút chỉ ở bộ nhớ panel. Khi Admin
// đang mở, các chặn cấu hình/quản trị bên dưới được bỏ; câu hỏi cấu hình
// vẫn không bao giờ được gửi AI ngoài.
let adminMemoryStore = null;
const adminGate = typeof HisAdminAuth !== 'undefined' ? HisAdminAuth.createAdminGate({
  storage: {
    async get() {
      try {
        if (typeof chrome !== 'undefined' && chrome.storage?.local) {
          const items = await chrome.storage.local.get('hisAdminAuth');
          return items.hisAdminAuth || null;
        }
      } catch (error) { /* dùng bộ nhớ tạm */ }
      return adminMemoryStore;
    },
    async set(value) {
      adminMemoryStore = value;
      try {
        if (typeof chrome !== 'undefined' && chrome.storage?.local) {
          await chrome.storage.local.set({ hisAdminAuth: value });
        }
      } catch (error) { /* bộ nhớ tạm đã giữ */ }
    },
  },
  onDelayedAuth: (flow) => handleDelayedAdminFlow(flow),
}) : null;
const adminUnlocked = () => Boolean(adminGate?.isUnlocked());


// Bản đồ menu thật Home&Clinic nạp từ home-clinic-menu.js qua
// home-clinic-scenarios.js lúc chạy, trước mọi câu hỏi.
const MENU_MAP_ENTRIES = [];

// ---- Trả lời theo bước ----
function normalizeQuestion(question) {
  return ` ${noAccent(question).replace(/[^a-z0-9*]+/g, ' ')} `
    .replace(/\b(bn|nb)\b/g, 'benh nhan').replace(/\bhd\b/g, 'huong dan')
    .replace(/\bpk\b/g, 'phong kham').replace(/\bko\b/g, 'khong').replace(/\bbc\b/g, 'bao cao').replace(/\bck\b/g, 'cong kham')
    .replace(/tiep nan|tieps nhan|tiep nhann/g, 'tiep nhan')
    .replace(/nhap lieu/g, 'nhap').replace(/bao hiem y te/g, 'bhyt')
    .replace(/benh ann? (ngoai tru )?dai (ngay|ngya|ngai)/g, 'badn')
    .replace(/\bba dai ngay\b/g, 'badn').replace(/\bbadnn?\b/g, 'badn')
    .replace(/\s+/g, ' ').trim()
    // Dạng câu hỏi gợi ý trong bộ kiểm thử: bỏ khung hỏi, giữ tên chức năng.
    .replace(/^huong dan (toi|cho toi|giup toi) /, '')
    .replace(/^toi (lam|thuc hien|muon lam) /, '')
    .replace(/^chuc nang (.+) o dau$/, '$1')
    .replace(/ (the nao|ra sao|nhu the nao|thi sao)$/, '');
}
// Chatbox tự nhận biết loại câu hỏi; người dùng không phải chọn chế độ.
const intentKind = () => 'guide';
// noAccent mở viết tắt thành cụm đầy đủ (kcb -> kham chua benh, bhxh ->
// bao hiem xa hoi, cls -> can lam sang...), trong khi nhiều pattern ý
// định chỉ viết dạng tắt, số khác chỉ viết cụm đầy đủ, số khác trộn cả
// hai. Thử cả câu gốc đã chuẩn hóa, câu thu mọi cụm về viết tắt và từng
// cụm thu riêng, để không dạng nào làm hỏng ý định còn lại.
const ABBREVIATION_PHRASES = [
  ['bao hiem xa hoi', 'bhxh'], ['can lam sang', 'cls'],
  ['kham chua benh', 'kcb'], ['ho so benh an', 'hsba'],
  ['benh an dien tu', 'emr'], ['kham suc khoe', 'ksk'],
  ['chan doan hinh anh', 'cdha'], ['tham do chuc nang', 'tdcn'],
  ['hoa don dien tu', 'hddt'], ['huong dan su dung', 'hdsd'],
  ['xet nghiem', 'xn'], ['sieu am', 'sa'], ['cat lop vi tinh', 'ct'],
  ['cong huong tu', 'mri'], ['dich vu', 'dv'], ['danh sach', 'ds'],
  ['vien phi', 'vpi'], ['benh nhan', 'bn'],
];
function questionVariants(question) {
  const q = normalizeQuestion(question);
  const variants = [q];
  let all = q;
  for (const [phrase, abbr] of ABBREVIATION_PHRASES) {
    if (!q.includes(phrase)) continue;
    variants.push(q.split(phrase).join(abbr));
    all = all.split(phrase).join(abbr);
  }
  variants.push(all);
  return [...new Set(variants)];
}
function intentMatches(intent, variants) {
  return intent.patterns.some((pattern) => {
    const re = new RegExp(pattern);
    return variants.some((q) => re.test(q));
  });
}
function matchStepIntent(question, forcedKind) {
  if (typeof STEP_INTENTS === 'undefined') return null;
  const variants = questionVariants(question);
  if (forcedKind === 'error') return null;
  return STEP_INTENTS.find((intent) => intentMatches(intent, variants)) || null;
}
// lockedOnly: true = chỉ ba nhóm khóa, false = chỉ phần đã mở, bỏ trống =
// toàn bộ (phiên Admin).
// Chuẩn trình bày bước (chủ dự án chốt): mỗi bước một dòng
// "Bước 1. ..." (không "- Bước 1:", không đoạn văn đường menu thay
// cho bước). Dùng chung cho ý định, FAQ có bước thật và KB có bước thật.
function numberedSteps(steps) {
  return steps.map((step, i) => `Bước ${i + 1}. ${String(step).replace(/^[.:)\s]+/, '')}`);
}
// Tách từng cấp menu thành một Bước riêng (1.8.9, chủ dự án yêu cầu làm
// hoàn thiện toàn bộ, không chỉ Tiếp nhận). Biến đổi tập trung lúc chạy
// từ đúng menuPath đã xác minh (STEP_NAV/intentNav/bản đồ) cộng phần còn
// lại của bước menu cũ, nên ý định mới có nav cũng tự tách và test toàn
// bộ bắt được bước không khớp mẫu. Không bịa menu/nút: chỉ tách khi bước
// gốc chứa đúng toàn bộ đường menu (đủ cấp, đúng thứ tự, nối bằng
// mũi tên); không khớp thì giữ nguyên bước gốc để test/báo cáo liệt kê.
// Điều kiện/phần form dính trong bước menu cũ (trước đường menu như
// "Đăng nhập tài khoản ở trạm chính", sau đường menu như "chọn hồ sơ đã
// duyệt rồi nhấn Cập nhật XML", "mở tab Danh sách...", "bệnh nhân phải
// đã được tiếp nhận...") được giữ thành bước riêng, kể cả khi đang ở
// đúng màn hình (skipMenuSteps chỉ bỏ đúng các bước cấp menu).
function menuLevelSteps(menuPath, leafNote = '') {
  return menuPath.map((label, i) => {
    if (i > 0 && i < menuPath.length - 1) {
      return `Đưa chuột vào ${label} ▸ (menu cha có mũi tên) để mở menu con bên phải.`;
    }
    const leaf = i === menuPath.length - 1 && i > 0;
    const where = leaf && menuPath.slice(0, i).includes(label) ? ' trong menu con đó' : '';
    const note = leaf && leafNote ? ` (${leafNote})` : '';
    return `Bấm ${label}${where}${note}.`;
  });
}
function cleanStepFragment(text) {
  let value = String(text || '').trim().replace(/^[,;.:\s]+/, '').replace(/[,;\s]+$/, '');
  if (!value) return '';
  value = value[0].toLocaleUpperCase('vi') + value.slice(1);
  return /[.!?…]$/.test(value) ? value : `${value}.`;
}
// Phân tích một bước chứa đúng đường menu: trả phần trước (điều kiện),
// ghi chú lá cần giữ (vd "Danh sách khám bệnh") và phần form phía sau,
// hoặc null khi bước không chứa đúng toàn bộ đường menu đã xác minh.
function parseMenuStep(step, menuPath) {
  if (!menuPath?.length || menuPath.length < 2) return null;
  const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(menuPath.map(esc).join('\\s*(?:▸\\s*)?(?:→|->|>)\\s*')
    + '(?:\\s*\\((menu con|lá trùng tên menu cha|Danh sách khám bệnh|danh sách bệnh nhân)\\))?', 'i');
  const m = String(step).match(re);
  if (!m) return null;
  let before = String(step).slice(0, m.index)
    .replace(/\s*(?:vào chức năng|vào|ở|trong)\s*$/i, '').trim();
  if (/^người d[ùu]ng$/i.test(before)) before = '';
  let after = String(step).slice(m.index + m[0].length).trim()
    .replace(/^[,;.:\s]+/, '');
  after = after.replace(/^(?:rồi|và|để)\s+/i, '');
  const leafNote = m[1] && !/^(menu con|lá trùng tên menu cha)$/i.test(m[1]) ? m[1] : '';
  return { before: cleanStepFragment(before), leafNote, after: cleanStepFragment(after) };
}
// Mở rộng danh sách bước theo nav đã xác minh. strictStart (FAQ/KB trích
// tài liệu): chỉ tách bước mở đầu bằng đường menu (không có điều kiện
// trước) để không xé câu văn tài liệu bị cắt/trộn. Trả null nếu không có
// bước nào khớp chắc chắn.
function expandStepsForMenu(steps, menuPath, strictStart = false) {
  for (let i = 0; i < (steps || []).length; i++) {
    const parsed = parseMenuStep(steps[i], menuPath);
    if (!parsed || (strictStart && parsed.before)) continue;
    const menu = menuLevelSteps(menuPath, parsed.leafNote);
    const head = [...steps.slice(0, i), ...(parsed.before ? [parsed.before] : [])];
    return { steps: [...head, ...menu, ...(parsed.after ? [parsed.after] : []), ...steps.slice(i + 1)],
      menuStart: head.length, menuCount: menu.length };
  }
  return null;
}
// Đường menu ghi ngay trong bước tài liệu FAQ/KB ("Đường dẫn: A/ B",
// "Nhấn menu A/B" trong form) cũng tách từng cấp, không hiện một dòng
// đường dẫn thay bước. Nhãn giữ đúng chữ tài liệu và KHÔNG tự gắn nav:
// nav/Highlight chỉ đến từ menuPath đã xác minh trong bản đồ. Đoạn sau
// đường menu là thao tác form (Chọn BN, Nhấn ...) giữ nguyên văn thành
// bước riêng. Mũi tên kết quả/chuyển trạng thái trong bước form không
// phải đường menu nên không đụng vào ở đây.

// 0.7.5-test: đang ở đúng màn hình (route nhận diện khớp route kịch
// bản) thì bỏ bước bấm menu điều hướng, bắt đầu từ thao tác trên màn
// hình đó. Bước điều hướng dạng "Vào A → B → tab X." rút thành
// "Mở tab X."; bước chỉ gồm đường menu thì bỏ hẳn. Bước điều kiện
// (chọn bệnh nhân...) và thao tác thật giữ nguyên.
function stripNavigationSteps(steps, menuPath) {
  const labels = (menuPath || []).filter(Boolean);
  const out = [];
  for (const step of steps || []) {
    const text = String(step).trim();
    const fragTab = text.match(/^(?:→|->)\s*tab\s+([^.,;]+)\.?$/i);
    if (fragTab) { out.push(`Mở tab ${fragTab[1].trim()}.`); continue; }
    const isNav = /^(Vào|Bấm|Ở sidebar|Nhìn cột menu|Mở menu|Đưa chuột)/i.test(text)
      && labels.some((label) => text.includes(label));
    if (!isNav) { out.push(text); continue; }
    const tab = text.match(/tab\s+([^.,;]+)/i);
    if (tab) out.push(`Mở tab ${tab[1].trim()}.`);
    const after = text.split(/→|->/).pop().trim().replace(/\.$/, '');
    if (!tab && after && !labels.includes(after) && /^(tab|THÊM|SỬA|chọn|bấm)/i.test(after)) {
      out.push(after[0].toLocaleUpperCase('vi') + after.slice(1) + '.');
    }
  }
  return out.length ? out : steps;
}
function sameScreenRoute(current, target) {
  if (!current || !target) return false;
  const clean = (r) => String(r).replace(/\/$/, '');
  if (clean(current) === clean(target)) return true;
  // Route kịch bản không query: khớp pathname, bỏ qua query hiện tại.
  // Route có query (?loai=/?type=) phải khớp cả query như nhận diện.
  if (!String(target).includes('?')) {
    return clean(String(current).split('?')[0]) === clean(target);
  }
  return false;
}
function stepIntentText(intent, skipMenuSteps = 0, nav = null) {
  if (intent.clarify) return intent.text;
  // Ý định đã tách sẵn trong dữ liệu (Tiếp nhận, menuSteps 3) giữ nguyên
  // vẹn từng chữ; còn lại tách tập trung từ nav đã xác minh.
  const expanded = nav?.menuPath && !(intent.menuSteps > 1)
    ? expandStepsForMenu(intent.steps, nav.menuPath) : null;
  const all = expanded ? expanded.steps : intent.steps;
  const steps = !skipMenuSteps ? all
    : expanded ? stripNavigationSteps(
        all.filter((_, i) => i < expanded.menuStart || i >= expanded.menuStart + expanded.menuCount),
        nav?.menuPath)
    : stripNavigationSteps(all, nav?.menuPath);
  const opening = skipMenuSteps
    ? 'Anh/chị đang ở đúng màn hình. Anh/chị làm tiếp như sau:'
    : intentKind(intent) === 'error'
      ? `Dấu hiệu: ${intent.title}. Để ${intent.task}, anh/chị làm như sau:`
      : `Để ${intent.task}, anh/chị làm như sau:`;
  let text = opening + '\n' + numberedSteps(steps).join('\n');
  if (intent.note) text += `\nLưu ý: ${intent.note}`;
  // 1.9.2: kiểm tra kết quả/hoàn thành. Bước cuối/Lưu ý trong kho đã
  // có kiểm tra riêng thì giữ nguyên; chưa có thì thêm MỘT dòng kiểm
  // tra chung an toàn (thông báo + đối chiếu danh sách), không bịa
  // trạng thái hay thông báo cụ thể, và không thêm Bước để không phá
  // số bước đã chốt của kho (vd Tiếp nhận 5 bước).
  const tail = normalizeQuestion(text.slice(text.lastIndexOf('\nBước ')));
  if (!/(kiem tra|doi chieu|thong bao|thanh cong|trang thai|hien thi|da luu|duoc luu|lam moi|xac nhan|tra cuu lai|in phieu|in ket qua|xem lai)/.test(tail)) {
    text += /^(xem|tra|tim|mo va xem|loc)/.test(normalizeQuestion(intent.task || ''))
      ? '\nKiểm tra kết quả: đối chiếu lại điều kiện lọc, khoảng thời gian và dữ liệu đang hiển thị; chưa thấy dữ liệu thì kiểm tra lại bộ lọc trước khi kết luận chưa có.'
      : '\nKiểm tra kết quả: xem thông báo trên màn hình và đối chiếu lại đúng hồ sơ, phiếu hoặc danh sách vừa thao tác; nếu chưa thấy thay đổi hoặc có thông báo lỗi, giữ nguyên màn hình và kiểm tra lại trước khi làm lại để tránh trùng.';
  }
  return text;
}
// Ý định có bước "Vào menu..." rõ ràng nhưng dữ liệu thiếu trường nav:
// chỉ lấy đúng mục đã xác minh trong bản đồ menu theo tên chính xác,
// không suy đường menu từ tiêu đề ý định.
function intentNav(intent) {
  if (Array.isArray(intent.menuPath) && intent.menuPath.length) return { menuPath: intent.menuPath, route: intent.route };
  return null;
}
function stepIntentResult(intent, skipMenuSteps = 0, question = '') {
  const nav = intentNav(intent);
  const text = stepIntentText(intent, skipMenuSteps, nav);
  // Đang ở đúng màn hình vẫn giữ menuPath để luôn có nút Highlight/Tự mở
  // (người dùng có thể đã chuyển tab hoặc muốn chỉ đường lại); tiến trình
  // hoàn thành chỉ là thông tin thêm, không thay nút.
  return { text, html: richText(text), curated: true, intent, kind: intentKind(intent),
    status: /(chua-co-kb|ngoai-tai-lieu|heading-thieu-buoc)$/.test(intent.id || '') ? 'miss'
      : intent.clarify ? 'ambiguous' : 'answered',
    menuPath: nav?.menuPath,
    branches: Array.isArray(intent.branches) ? intent.branches : undefined,
    branchHead: intent.branchHead || undefined,
    completedPath: skipMenuSteps && nav ? nav.menuPath : undefined,
    route: nav?.route, hasSteps: Boolean(intent.steps?.length && !intent.clarify),
    title: intent.title };
}
const LOCKED_TEXT = 'Nội dung này thuộc cấu hình hệ thống, phân quyền hoặc quản trị hệ thống nên chatbot không hướng dẫn cho người dùng thường. Bạn liên hệ quản trị Home&Clinic của phòng khám nhé. Tôi vẫn giúp được danh mục, báo cáo, cấu hình nghiệp vụ ngoài Cấu hình hệ thống và các thao tác nghiệp vụ.';

// Đáp án vị trí menu: từng cấp menu thành Bước riêng + nút điều hướng.
function menuLocationResult(entry, question) {
  const note = 'Anh/chị hỏi cụ thể thao tác cần làm trong form để tôi hướng dẫn tiếp, hoặc bấm nút điều hướng bên dưới để được chỉ đường hoặc tự mở đúng menu.';
  const text = [entry.title, ...numberedSteps(menuLevelSteps(entry.menuPath)), note].join('\n');
  return { text, html: richText(text), status: 'answered', kind: 'guide',
    question: question || '', menuPath: entry.menuPath, route: entry.route,
    title: entry.title, hasSteps: true, menuOnly: true, };
}
let menuGuideLookup = false;
// Bấm gợi ý Smart Menu: ý định tương ứng đã đối chiếu trước, rồi kho
// có bước thật đúng mục, cuối cùng từng cấp menu.
function menuGuideResult(entry, question, location = false) {
  if (!adminUnlocked() && lockedMenuPath(entry?.menuPath)) {
    return { status: 'blocked', kind: 'guide', refused: true, text: LOCKED_TEXT, question: question || '' };
  }
  const intent = menuIntentForSuggestion(entry);
  if (intent) {
    const result = stepIntentResult(intent, 0, question || entry.title);
    return { ...result, question: question || '',
      menuPath: entry.menuPath, route: entry.route, title: entry.title };
  }
  let guide = null;
  if (!menuGuideLookup) {
    menuGuideLookup = true;
    try { guide = chatbotAnswerDetailed(`Hướng dẫn ${entry.title}`, 'guide'); }
    finally { menuGuideLookup = false; }
  }
  const samePath = guide?.menuPath?.join('→') === entry.menuPath.join('→');
  // Thẻ không bước thật không được che các bước mở menu đã biết.
  const usable = guide?.status === 'answered' && guide.hasSteps && !guide.menuOnly
    && (samePath || (!guide.menuPath && guide.title === entry.title));
  if (usable && !location) {
    return { ...guide, question: question || guide.question || '',
      menuPath: entry.menuPath, route: entry.route, title: entry.title };
  }
  return menuLocationResult(entry, question);
}

// Trạng thái nhất quán cho hàng chờ câu chưa trả lời đợt sau:
// answered | blocked | ambiguous | miss. Nguồn nào đã tự ghi status thì
// giữ nguyên; còn lại suy từ cờ/nội dung kết quả, không đổi giao diện.
function withAnswerStatus(result) {
  if (!result || result.status) return result;
  const text = result.text || '';
  let status = 'answered';
  if (result.refused || text === VNPT_SUPPORT_TEXT
      || /^Nội dung này thuộc cấu hình/.test(text)
      || /^Bạn liên hệ quản trị Home&Clinic của phòng khám để được hỗ trợ đăng nhập/.test(text)) {
    status = 'blocked';
  } else if (result.ambiguous || result.clarify?.length) {
    status = 'ambiguous';
  } else if (/^(Tôi chưa có hướng dẫn|Tôi chưa đủ thông tin|Mã MSG này chưa có|Câu hỏi chưa rõ)/.test(text)) {
    status = 'miss';
  }
  return { ...result, status };
}
// Chào hỏi/cảm ơn/tạm biệt đứng một mình: trả lời thân thiện, không thẻ
// "chưa rõ", không nút chuyển lỗi (không có kind), status answered nên
// không vào hàng chờ. Chỉ khớp đúng cả câu sau khi bỏ dấu/dấu câu, nên
// "xin chào, cách tiếp nhận..." vẫn đi tiếp để trả lời câu hỏi thật.
function smalltalkResult(question) {
  const q = noAccent(question).replace(/[^a-z0-9]+/g, ' ').trim();
  const invite = 'Anh/chị cần hướng dẫn thao tác nào trên Home&Clinic, hay đang gặp lỗi gì?';
  if (['ban la ai', 'may la ai', 'bot la ai', 'gioi thieu ban than',
      'xin gioi thieu ban than', 'ban ten gi', 'may ten gi', 'bot ten gi'].includes(q))
    return { status: 'answered', smalltalk: true, identity: true,
      text: 'Mình là Home&Clinic - Chatbot, được phát triển bởi VINHDH - VNPT HCM, hỗ trợ hướng dẫn thao tác và xử lý lỗi. Anh/chị cần hướng dẫn thao tác nào, hay đang gặp lỗi gì?' };
  if (['may lam duoc gi', 'ban lam duoc gi', 'bot lam duoc gi', 'co chuc nang gi',
      'lam duoc gi', 'ban co the lam gi', 'may co the lam gi', 'bot co the lam gi'].includes(q))
    return { status: 'answered', smalltalk: true, capability: true,
      text: 'Mình là Home&Clinic - Chatbot, được phát triển bởi VINHDH - VNPT HCM. Mình có thể hướng dẫn thao tác từng bước, hỗ trợ xử lý lỗi, chỉ/highlight menu cần bấm, đọc lỗi màn hình khi anh/chị bấm chip “Đọc lỗi màn hình”, và nhờ admin hỗ trợ khi chưa có hướng dẫn.' };
  if (['xin chao', 'chao', 'chao ban', 'xin chao ban', 'hello', 'hi', 'alo'].includes(q))
    return { status: 'answered', smalltalk: true, text: `Xin chào anh/chị. ${invite}` };
  if (['cam on', 'cam on ban', 'cam on nhieu', 'thanks', 'thank you', 'ok cam on'].includes(q))
    return { status: 'answered', smalltalk: true, text: `Dạ không có gì ạ. ${invite}` };
  if (['ok', 'oke', 'da', 'vang', 'da vang', 'roi a'].includes(q))
    return { status: 'answered', smalltalk: true, text: `Dạ vâng. ${invite}` };
  if (['tam biet', 'tam biet nhe', 'bye', 'goodbye'].includes(q))
    return { status: 'answered', smalltalk: true, text: 'Tạm biệt anh/chị. Khi cần hướng dẫn thao tác hay gặp lỗi trên Home&Clinic, anh/chị cứ nhắn tôi nhé.' };
  return null;
}

// 1.9.58: câu quá chung chung chưa nêu nghiệp vụ ("hướng dẫn thao
// tác", "hướng dẫn", "chỉ tôi thao tác", "làm sao thao tác" và biến thể
// không dấu/gần nghĩa) chỉ hỏi lại một câu ngắn kèm chip thao tác cụ
// thể. Không trả thẻ kho chung (ghi chú BS1/đường dẫn/trạng thái phát
// triển), không chip Không phải/Nhờ admin/Đọc lỗi, không ghi chú dài,
// không vào hàng chờ/AI (status ambiguous). Câu có nghiệp vụ, câu lỗi
// thật (forcedKind error) và câu cụ thể chưa có hướng dẫn giữ nguyên
// đường cũ. Chip bấm gửi đúng nhãn chip làm câu hỏi; từng nhãn đã có
// ý định/luật nhu cầu trả Bước 1, Bước 2... (test 1.9.58).
const GENERIC_GUIDE_TEXT = 'Anh/chị muốn mình hướng dẫn thao tác gì? Bấm một gợi ý bên dưới hoặc gõ tên thao tác cần làm.';
const GENERIC_GUIDE_CHIPS = ['Đăng ký khám', 'Khám bệnh', 'Kê thuốc',
  'Thu tiền', 'Gói khám', 'Báo cáo'];
const DANH_MUC_DICH_VU_CHIPS = ['Thêm dịch vụ mới', 'Sửa giá dịch vụ',
  'Gán phòng thực hiện', 'Tích DM gửi BH'];
function isGenericGuideQuestion(question) {
  let q = noAccent(question).replace(/[^a-z0-9]+/g, ' ').trim();
  q = q.replace(/\bhd\b/g, 'huong dan')
    .replace(/^(xin vui long|vui long|xin|anh chi|ban oi|oi) /, '')
    .replace(/ (nhe|nha|a|voi|di|duoc khong|khong)$/, '').trim();
  if (!q || /\bloi\b/.test(q)) return false;
  return [
    /^(huong dan|chi dan|chi|day)( giup)?( toi| minh| cho toi| cho minh| giup toi| giup minh)?( cach)?( thao tac| lam| su dung| dung)?( nay| do| tren his| his| phan mem| tren man hinh nay)?$/,
    /^(toi|minh|em|anh|chi)? ?(muon|can|nho|xin)? ?(huong dan|chi dan|chi)( thao tac)?( giup)?$/,
    /^(lam sao|lam the nao|cach nao|nhu the nao|the nao)( de)?( thao tac| lam| su dung| dung)?( nay| do)?$/,
    /^(cach|huong dan cach)( thao tac| lam| su dung)( nay| do)?$/,
    /^(thao tac|lam)( nhu the nao| the nao| sao| ra sao)?$/,
    /^(giup toi|giup minh|chi giup|huong dan giup)( thao tac| lam)?$/,
    /^(can|muon) (huong dan|chi dan)( thao tac)?$/,
    /^huong dan su dung( his| phan mem)?$/,
  ].some((re) => re.test(q));
}
function genericGuideResult(question) {
  if (!isGenericGuideQuestion(question)) return null;
  // Ưu tiên màn hình hiện tại khi nhận diện chắc (entry duy nhất từ
  // route/nhãn allowlist): Danh mục dịch vụ ra chip đúng màn đó.
  const entry = hisCurrentScreen?.entry;
  const onDanhMucDichVu = Boolean(entry) && !hisCurrentScreen?.system
    && (entry.route === '/new/his/danhmuc/dm-chung/dich-vu'
      || (entry.title === 'Danh mục dịch vụ'
        && (entry.menuPath || []).join('→') === 'Danh mục→Danh mục dịch vụ→Danh mục dịch vụ'));
  const labels = onDanhMucDichVu ? DANH_MUC_DICH_VU_CHIPS : GENERIC_GUIDE_CHIPS;
  return { kind: 'guide', status: 'ambiguous', genericGuide: true,
    text: GENERIC_GUIDE_TEXT, branchHead: '',
    branches: labels.map((label) => ({ label, question: label })) };
}


// 1.9.65/1.9.66: đổi/chuyển phòng khám mà chưa nói trạng thái bệnh nhân thì
// hỏi lại trước, chưa trả hướng dẫn. Đúng 2 chip tự chọn dưới câu hỏi;
// genericGuide để không chồng chip Không phải/Nhờ admin/Đọc lỗi và
// status ambiguous để không vào hàng chờ/AI. Câu đã rõ Chờ/Đang khám,
// Khám thêm/Khám chính, lỗi khám thêm phòng, đổi công đã thanh toán,
// chuyển khoa/phòng điều trị nội trú và chuyển đối tượng giữ luồng riêng.


// 1.9.65/1.9.66: xóa/hủy BN tiếp nhận chưa rõ trạng thái cũng hỏi lại trước
// với đúng 2 chip BN Chờ khám/BN Đang khám như đổi/chuyển phòng.
// Câu đã rõ Chờ/Đang khám, BN ra về không khám, lỗi khám thêm phòng,
// phiếu trùng và xoaChoKham giữ luồng riêng, không hỏi lại.

// Chuẩn hóa câu hỏi cho khớp nối tiếp ngữ cảnh hội thoại.
function needText(question) {
  return normalizeQuestion(question)
    .replace(/xet nghien/g, 'xet nghiem').replace(/dashboad|dashbord|dasboard/g, 'dashboard')
    .replace(/nguoi benh/g, 'benh nhan').replace(/\bkhach\b/g, 'benh nhan')
    .replace(/ho so dai ngay/g, 'badn').replace(/bang so lieu/g, 'dashboard')
    .replace(/noi ban|cong ty ban|nha phan phoi/g, 'nha cung cap')
    .replace(/\btoa( thuoc)?\b/g, 'don thuoc').replace(/nghi om/g, 'nghi')
    .replace(/dong tien|nop tien/g, 'thanh toan')
    // 1.9.2 XV: viết tắt ngắn. BN/PK/CK/BHXH/XN/CLS/BADN/KSK/KCB/CĐHA...
    // đã mở ở noAccent/normalizeQuestion. Thêm viết tắt có trong code
    // (KQ, BS, DTNT, TN tiếp nhận) và ĐK chỉ khi đi với khám/bệnh nhân/
    // mới/lịch (ĐK trần nhiều nghĩa nên không mặc định). TT/HS trần
    // chưa xác minh trong code/tài liệu nên không tự mở.
    .replace(/\bxl\b/g, 'xu ly').replace(/\bntn\b/g, 'nhu the nao').replace(/\bdc\b/g, 'duoc')
    .replace(/\bkq\b/g, 'ket qua').replace(/\bbs\b/g, 'bac si')
    .replace(/\bdtnt\b/g, 'dieu tri ngoai tru').replace(/\bstt\b/g, 'so thu tu')
    .replace(/\btn\b(?= (bhyt|benh|kham|moi))|(?<=^)tn (?=bhyt)/g, 'tiep nhan')
    .replace(/\bdk\b(?= (kham|benh|moi|lich|bn))/g, 'dang ky')
    .replace(/\s+/g, ' ').trim();
}
// ---- 1.9.2: ngữ cảnh nhiều lượt trong phiên chat (chỉ bộ nhớ) ----
// Chỉ nhớ ý định/tiêu đề/đường menu của đáp án gần nhất trong phiên
// panel này: không ghi storage, không dữ liệu bệnh nhân, không route
// hay popup, và KHÔNG đưa vào payload AI (askAi chỉ nhận đúng câu hỏi
// hiện tại). Xóa hội thoại là xóa ngữ cảnh; câu mới rõ ý định thoát
// ngữ cảnh cũ; không có ngữ cảnh thì hỏi rõ chứ không đoán.
let chatSessionContext = null;
let chatGeneration = 0;
function clearChatContext() {
  // Xóa hội thoại = hội thoại mới thật: bỏ ngữ cảnh đáp án, luồng đang
  // chờ (Nhờ admin/Admin học), câu đang active, chip đọc lỗi và lượt
  // đang xếp hàng của hội thoại cũ (test thật 1.9.19).
  chatGeneration += 1;
  chatSessionContext = null;
  wrongAnswerFlow = null;
  excludedIntentIds.clear();
  adminLearnFlow = null;
  adminLearnExpiredPending = false;
  activeChatQuestion = '';
  readErrorHintShown = false;
  activePanelNav = null;
}
function recordChatContext(result) {
  if (!result) return;
  // Lời mời hướng dẫn từng chặng chỉ sống ở lượt ngay sau quy trình.
  // Một đáp án khác, kể cả đáp án không có ý định/menu để ghi ngữ cảnh
  // mới, phải đóng lời mời cũ để câu "ok" sau đó không đổ lại 5 chặng.
  if (result.intent?.id !== 'quy-trinh-kham-bhxh' && chatSessionContext) {
    chatSessionContext.workflowConsentPending = false;
  }
  if (result.pendingBranches?.length) {
    chatSessionContext = { ...(chatSessionContext || {}), pendingBranches: result.pendingBranches,
      admin: adminUnlocked() };
    return;
  }
  if (!result.intent && !result.menuPath?.length) {
    // Hỏi nghiệp vụ khác (kể cả câu chung/miss không ý định) thì đóng
    // ngữ cảnh chờ chọn nhánh cũ, không để trả lời ngắn sau đó lạc luồng.
    if (chatSessionContext?.pendingBranches) {
      const { pendingBranches, ...rest } = chatSessionContext;
      chatSessionContext = Object.keys(rest).length ? rest : null;
    }
    return;
  }
  if (!['answered', 'ambiguous'].includes(result.status)) return;
  // Đáp án Admin không được dùng lại khi phiên Admin đã khóa. stage:
  // start/opened/entered/saved để câu tiếp theo đi bước kế, không lặp.
  const same = Boolean(result.intent?.id) && chatSessionContext?.intent?.id === result.intent.id;
  chatSessionContext = { intent: result.intent || null, title: result.title || result.intent?.title || '',
    pendingBranches: result.clarifyCorrection || null,
    menuPath: result.menuPath || null, route: result.route || null, admin: adminUnlocked(),
    stage: result.contextStage || (same ? chatSessionContext.stage || 'start' : 'start'),
    signingProviderPending: Boolean(result.signingProviderPending),
    workflowConsentPending: result.intent?.id === 'quy-trinh-kham-bhxh'
      && !result.workflowConsentResolved };
}
const FOLLOWUP_SIGNALS = /(da mo (man hinh|duoc|roi)|mo man hinh roi|dang o man hinh|^vao roi$|vao duoc roi|vao roi.*bam nut nao|bam nut nao|khong thay nut|khong thay menu|nut do|da luu|luu roi|luu o dau|nut luu|bam luu|da nhap xong|nhap xong|da xong roi|xong roi.*(lam gi|tiep theo|sao nua)|tiep theo|roi sao nua|sao nua|buoc tiep|kiem tra ket qua|khong co quyen|chon nham|muon sua lai|sua lai the nao|muon huy|huy the nao|^(roi|sau do|tiep theo|da roi|xong roi|vao roi|nhap xong)$)/;

// ---- Cổng trả lời CHỈ kho Home&Clinic ----
// Mọi câu hỏi chỉ đi qua cổng này: kịch bản hc-* + menu thật
// Home&Clinic; ngoài kho thì miss/hỏi lại (ghi hàng chờ, AI fallback
// theo cơ chế cũ), không trả lời bằng kho của hệ thống khác.
const HOME_CLINIC_BARE_INTENTS = {
  'tiep nhan': 'hc-dang-ky-kham-lan-dau',
  'tiep nhan kham benh': 'hc-dang-ky-kham-lan-dau',
  'tiep nhan benh nhan': 'hc-dang-ky-kham-lan-dau',
  'tiep nhan benh nhan moi': 'hc-dang-ky-kham-lan-dau',
  'tiep don': 'hc-dang-ky-kham-lan-dau',
  'kham benh': 'hc-danh-sach-kham',
  'vien phi': 'hc-danh-sach-thu-phi',
  'bao cao': 'hc-menu-bao-cao',
  'danh muc': 'hc-menu-danh-muc-dich-vu-ky-thuat',
  'cau hinh': 'hc-cau-hinh-he-thong',
  'don thuoc': 'hc-them-phieu-thuoc',
  'goi kham': 'hc-goi-kham-phan-biet-3-loai',
  // 0.5.2-test: câu trần các chủ đề chính còn thiếu (pattern kịch bản
  // thường đòi động từ, vd "thêm hẹn khám", "nhập kho đơn lẻ").
  'ke thuoc': 'hc-them-phieu-thuoc',
  'thu tien': 'hc-thu-tien-phan-biet',
  'hen kham': 'hc-hen-kham-them',
  'lich hen': 'hc-hen-kham-them',
  'nhap kho': 'hc-nhap-kho-don-le',
  'ban le': 'hc-ban-le-thuoc',
  'dang xuat': 'hc-dang-xuat',
  'doi mat khau': 'hc-doi-mat-khau',
  'danh muc thuoc': 'hc-dm-thuoc-vat-tu',
  // 0.6.0-test: chủ đề màn hình thật mới (sổ tay/gói hộ gia đình/ký số/
  // liên thông) để câu trần + khung hỏi ntn/cách đều trúng kịch bản.
  'so tay thuoc': 'hc-so-tay-thuoc',
  'goi kham ho gia dinh': 'hc-goi-kham-ho-gia-dinh',
  'ky so': 'hc-cau-hinh-ky-so',
  'chu ky so': 'hc-cau-hinh-ky-so',
  'lien thong don thuoc': 'hc-gui-don-thuoc-cong',
  'gui cong': 'hc-gui-don-thuoc-cong',
  'tra khoa cau hinh': 'hc-tra-khoa-cau-hinh',
  // 0.7.0-test: chủ đề màn hình thật đợt 2 (danh mục/báo cáo/hệ thống/tool).
  'don vi tinh': 'hc-dm-don-vi-tinh',
  'benh ly': 'hc-dm-benh-ly',
  'lap bao cao doanh thu': 'hc-lap-bao-cao-doanh-thu',
  'menu nghiep vu': 'hc-menu-nghiep-vu',
  'tool sua du lieu': 'hc-tool-sua-du-lieu',
  'khoa phong': 'hc-dm-khoa-phong',
  'nhan vien': 'hc-dm-nhan-vien',
  // 0.7.2-test (kiểm tra toàn diện): câu trần chủ đề chính còn trượt
  // ambiguous/miss ở audit — giấy nghỉ, HDDT, CLS, kho, liên thông.
  'giay nghi': 'hc-giay-nghi-bhxh',
  'giay nghi om': 'hc-giay-nghi-bhxh',
  'nghi bhxh': 'hc-giay-nghi-bhxh',
  'nghi om': 'hc-giay-nghi-bhxh',
  'hoa don dien tu': 'hc-xuat-hddt',
  'hddt': 'hc-xuat-hddt',
  'xet nghiem': 'hc-thuc-hien-xn',
  'sieu am': 'hc-thuc-hien-cdha',
  'chan doan hinh anh': 'hc-thuc-hien-cdha',
  'can lam sang': 'hc-menu-dich-vu-can-lam-sang',
  'ban thuoc': 'hc-menu-quan-ly-ban-thuoc',
  'ton kho': 'hc-tra-cuu-ton-kho',
  'tam ung': 'hc-thu-tien-tam-ung',
  'mien giam': 'hc-mien-giam-vien-phi',
  'lien thong': 'hc-gui-don-thuoc-cong',
  'chuyen phong': 'hc-kham-lam-sang',
};
// 0.5.2-test: bỏ khung hỏi thông dụng đầu/cuối câu đã chuẩn hóa
// (không dấu) để khớp kịch bản: "tiếp nhận ntn", "cách tiếp nhận",
// "hướng dẫn tiếp nhận", "làm sao để tiếp nhận", "gói khám ở đâu vậy"
// đều về câu lõi. Chỉ dùng làm lượt khớp dự phòng SAU lượt khớp câu
// gốc, nên pattern cụ thể chứa sẵn các từ này (vd "cách dùng") vẫn
// thắng trước; câu ngoài kho bỏ khung xong vẫn không khớp kịch bản.
// Giữ "ở đâu" (hỏi vị trí menu) — chỉ bỏ từ đệm sau nó (vậy/thế...).
const QUESTION_FRAME_PREFIXES = [
  'xin vui long', 'vui long', 'ban oi', 'anh chi oi', 'chi oi', 'anh oi',
  'cho minh hoi', 'cho toi hoi', 'cho em hoi', 'cho hoi', 'xin hoi',
  'muon hoi', 'can hoi', 'hoi',
  'huong dan giup minh', 'huong dan giup toi', 'huong dan cho minh',
  'huong dan cho toi', 'huong dan minh', 'huong dan toi', 'huong dan',
  'chi giup minh', 'chi giup toi', 'chi cho minh', 'chi cho toi',
  'chi minh', 'chi toi', 'chi giup', 'chi dan',
  'lam the nao de', 'lam sao de', 'cach nao de', 'cach de', 'cach',
  'lam the nao', 'lam sao', 'nhu the nao', 'nhu nao', 'the nao',
  'toi muon', 'minh muon', 'em muon', 'toi can', 'minh can', 'em can',
  'giup minh', 'giup toi', 'xin',
];
const QUESTION_FRAME_SUFFIXES = [
  'nhu the nao', 'lam the nao', 'thi lam sao', 'lam sao', 'nhu nao',
  'the nao', 'ra sao', 'thi sao', 'sao vay', 'duoc khong', 'ntn',
  'sao', 'vay', 'the', 'nhe', 'nha', 'nhi', 'ha', 'voi', 'di', 'a',
  'khong',
];
function stripQuestionFraming(normalized) {
  let q = String(normalized || '').trim();
  let changed = true;
  while (changed && q) {
    changed = false;
    for (const prefix of QUESTION_FRAME_PREFIXES) {
      if (q.startsWith(`${prefix} `) && q.length > prefix.length + 1) {
        q = q.slice(prefix.length + 1).trim(); changed = true; break;
      }
    }
    if (changed) continue;
    for (const suffix of QUESTION_FRAME_SUFFIXES) {
      if (q.endsWith(` ${suffix}`) && q.length > suffix.length + 1) {
        q = q.slice(0, -(suffix.length + 1)).trim(); changed = true; break;
      }
    }
  }
  return q;
}
function homeClinicIntents() {
  return (typeof STEP_INTENTS !== 'undefined' ? STEP_INTENTS : [])
    .filter((intent) => String(intent.id || '').startsWith('hc-'));
}
function homeClinicFollowupResult(question) {
  const q = needText(question);
  const ctx = chatSessionContext;
  const intent = ctx?.intent;
  if (!intent || !String(intent.id || '').startsWith('hc-')) return null;
  if (/^(van loi|van bao loi|van khong duoc|chua duoc|van the|loi tiep)( a| nhe)?$/.test(q)) {
    return stepIntentResult(intent, 0, question);
  }
  if (!FOLLOWUP_SIGNALS.test(q)) return null;
  const title = ctx.title || intent.title || 'chức năng đang nói';
  const base = stepIntentResult(intent, 0, question);
  if (/khong co quyen/.test(q)) {
    const text = `Anh/chị đang nói về ${title}. Nếu tài khoản không mở được chức năng này, đó thường là quyền của tài khoản; chatbot không cấp quyền và không hướng dẫn vượt quyền. Anh/chị liên hệ quản trị Home&Clinic của phòng khám, nêu đúng tên chức năng và thông báo đang hiện (che dữ liệu bệnh nhân).`;
    return { ...base, text, html: richText(text), status: 'answered' };
  }
  if (/(khong thay nut|khong thay menu|nut do)/.test(q)) {
    const menu = base.menuPath?.length ? numberedSteps(menuLevelSteps(base.menuPath)).join('\n') + '\n' : '';
    const text = `Anh/chị đang nói về ${title}. Anh/chị kiểm tra lại đúng đường menu trước:\n${menu}Vẫn không thấy nút thì kiểm tra đã chọn đúng bệnh nhân hoặc phiếu và trạng thái của hồ sơ đó chưa; một số nút chỉ hiện khi đủ điều kiện. Vẫn không có thì tài khoản có thể chưa được cấp chức năng này; anh/chị liên hệ quản trị Home&Clinic của phòng khám.`;
    return { ...base, text, html: richText(text), status: 'answered' };
  }
  if (!intent.steps?.length || intent.clarify) return null;
  const form = stepIntentResult(intent, intent.menuSteps || 1, question);
  const lines = form.text.split('\n').filter((l) => /^Bước \d+\./.test(l))
    .map((l) => l.replace(/^Bước \d+\. /, ''));
  if (!lines.length) return null;
  let saveAt = lines.map((l, i) => (/(Lưu|LƯU|ĐĂNG KÝ \(F8\))/.test(l) ? i : -1)).filter((i) => i >= 0).at(-1);
  if (saveAt === undefined) saveAt = lines.length - 1;
  const check = (form.text.split('\n').find((l) => /^Kiểm tra kết quả:/.test(l))
    || 'Kiểm tra kết quả: xem thông báo trên màn hình và đối chiếu lại đúng hồ sơ, phiếu hoặc danh sách vừa thao tác.').replace(/^Kiểm tra kết quả:/, 'Kiểm tra:');
  let stage; let parts;
  if (/(da luu|luu roi|kiem tra ket qua)/.test(q) && !/luu o dau|nut luu/.test(q)) {
    stage = 'saved'; parts = [check];
  } else if (/luu o dau|nut luu|bam luu/.test(q)) {
    stage = 'entered'; parts = [...numberedSteps([lines[saveAt]]), check];
  } else if (/nhap xong/.test(q)) {
    stage = 'entered'; parts = [...numberedSteps(lines.slice(saveAt)), check];
  } else if (/(vao roi|vao duoc|da mo|mo man hinh|dang o man hinh)/.test(q)) {
    stage = 'opened'; parts = numberedSteps(lines.slice(0, saveAt).length ? lines.slice(0, saveAt) : lines);
  } else {
    const cur = ctx.stage || 'start';
    if (cur === 'opened') { stage = 'entered'; parts = [...numberedSteps(lines.slice(saveAt)), check]; }
    else if (cur === 'entered' || cur === 'saved') { stage = 'saved'; parts = [check]; }
    else { stage = 'opened'; parts = numberedSteps(lines.slice(0, saveAt).length ? lines.slice(0, saveAt) : lines); }
  }
  const text = parts.join('\n');
  return { ...form, text, html: richText(text), status: 'answered', contextStage: stage,
    hasSteps: /(^|\n)Bước 1\./.test(text) };
}
function homeClinicAnswerDetailedInner(question, forcedKind) {
  // 0.7.2-test: Home&Clinic không có module nội trú (ĐTNT là điều trị
  // NGOẠI trú). Câu nhắc nội trú không được khớp nhầm kịch bản ĐTNT/
  // kê thuốc tiếp đón — trả miss để ghi hàng chờ, không đoán.
  if (/\bnoi tru\b/.test(normalizeQuestion(question))) {
    return { status: 'miss', kind: 'guide',
      text: 'Home&Clinic không có module nội trú trong kho hướng dẫn hiện tại (điều trị ngoại trú ĐTNT là chức năng khác). Anh/chị cho biết đang ở chức năng nào và muốn thao tác gì, hoặc bấm Nhờ admin để gửi câu hỏi bổ sung kho.' };
  }
  if (!forcedKind) { const small = smalltalkResult(question); if (small) return small; }
  if (!forcedKind) { const generic = genericGuideResult(question); if (generic) return generic; }
  if (clinicalDecision(question)) {
    return { status: 'blocked', kind: 'guide', refused: true,
      text: 'Chatbot chỉ hỗ trợ thao tác phần mềm Home&Clinic, không chẩn đoán, không tư vấn thuốc, liều hay quyết định lâm sàng. Anh/chị hỏi cách nhập hoặc thao tác trên màn hình, tôi hướng dẫn từng bước.' };
  }
  if (!forcedKind) {
    const followup = homeClinicFollowupResult(question);
    if (followup) return followup;
  }
  const intents = homeClinicIntents();
  const bareId = HOME_CLINIC_BARE_INTENTS[normalizeQuestion(question)];
  const variants = questionVariants(question);
  let intent = (bareId && intents.find((item) => item.id === bareId))
    || intents.find((item) => intentMatches(item, variants));
  if (!intent) {
    // 0.5.2-test: câu gốc trượt thì bỏ khung hỏi (ntn/cách/hướng dẫn/
    // làm sao/vậy...) rồi khớp lại câu lõi — "tiếp nhận ntn" phải ra
    // Đăng ký khám như câu trần "tiếp nhận", không miss + Smart Menu.
    const core = stripQuestionFraming(normalizeQuestion(question));
    if (core && core !== normalizeQuestion(question)) {
      const coreBareId = HOME_CLINIC_BARE_INTENTS[core];
      const coreVariants = questionVariants(core);
      intent = (coreBareId && intents.find((item) => item.id === coreBareId))
        || intents.find((item) => intentMatches(item, coreVariants));
    }
  }
  if (intent) {
    const result = stepIntentResult(intent, 0, question);
    return forcedKind === 'error' ? { ...result, kind: 'error' } : result;
  }
  if (forcedKind === 'error') {
    return { kind: 'error', status: 'miss',
      text: 'Tôi chưa có hướng dẫn lỗi này trong kho Home&Clinic. Anh/chị gửi nguyên văn thông báo lỗi, đã che dữ liệu bệnh nhân, tôi kiểm tra tiếp.' };
  }
  const words = normalizeQuestion(question).split(/[^a-z0-9]+/).filter(Boolean);
  if (words.length <= 2) {
    return { kind: 'guide', status: 'ambiguous', ambiguous: true,
      text: 'Câu hỏi còn ngắn nên chưa rõ ý. Anh/chị muốn hướng dẫn phần nào trên Home&Clinic: đăng ký khám, khám bệnh, kê thuốc, thu tiền, gói khám hay báo cáo?' };
  }
  return { kind: 'guide', status: 'miss',
    text: 'Tôi chưa có hướng dẫn cho thao tác này trong kho Home&Clinic nên không kết luận thay. Anh/chị cho biết đang ở chức năng nào và muốn thao tác gì, hoặc bấm Nhờ admin để gửi câu hỏi bổ sung kho.' };
}

function chatbotAnswerDetailed(question, forcedKind) {
  const result = withAnswerStatus(chatbotAnswerDetailedInner(question, forcedKind));
  if (result?.text) {
    result.text = scrubAnswerText(result.text)
      || 'Chưa có hướng dẫn cho thao tác này trong kho Home&Clinic. Anh/chị liên hệ quản trị Home&Clinic của phòng khám để được hỗ trợ.';
    if (result.title) result.title = scrubAnswerTitle(result.title);
    if (result.html && !result.html.includes('ans-title')) result.html = richText(result.text);
  }
  // Chỉ câu người dùng thật (không forcedKind nội bộ/tra cứu menu/lỗi
  // popup) mới cập nhật ngữ cảnh phiên.
  if (!forcedKind) recordChatContext(result);
  return result;
}
function chatbotAnswerDetailedInner(question, forcedKind) {
  return homeClinicAnswerDetailedInner(question, forcedKind);
}
function navMode() {
  const select = document.getElementById('nav-mode');
  return select && select.value === 'auto-open' ? 'auto-open' : 'highlight';
}

// Trạng thái điều hướng hiện ngay trong thẻ trả lời, không thêm
// bong bóng chat mới chỉ để mô tả đang mở/đang chỉ đường.
let activePanelNav = null; // {id, ui, path}
let navSequence = 0;
function navDisplayLabel(path, index) {
  const label = path[index];
  // Tên lặp lại: menu cha có mũi tên, mục lá ghi rõ là menu con.
  if (path.filter((item) => item === label).length < 2) return label;
  return index < path.length - 1 ? `${label} ▸` : `${label} (menu con)`;
}
function renderNavProgress(ui, path, index, status) {
  if (!ui?.progress || !Array.isArray(path) || !path.length) return;
  const total = path.length;
  const done = status === 'done';
  const halted = status === 'error' || status === 'stopped';
  const current = done ? total - 1 : Math.min(Math.max(index || 0, 0), total - 1);
  const shown = done ? total : current + 1;
  ui.lastIndex = current;
  // 1.9.9 chốt cuối: hoàn thành giữ mốc cuối/đèn tắt khoảng 2 giây rồi
  // tự đóng; nút Đóng đóng sớm. Lỗi/dừng có Đóng rõ và tự đóng sau
  // 8 giây đủ đọc, không treo vô hạn. Đóng chỉ ẩn hộp, không xóa đáp án.
  const terminal = done || halted;
  const progressKey = `${path.join('>')}|${current}|${status}`;
  if (!terminal) ui._navProgressClosedKey = '';
  ui.progress.hidden = terminal && ui._navProgressClosedKey === progressKey;
  if (ui._navProgressTimer) { clearTimeout(ui._navProgressTimer); ui._navProgressTimer = null; }
  // Lỗi điều hướng ở phiên Admin: giữ hộp để bấm Chép chẩn đoán menu
  // ngay tại trạng thái lỗi (không tự đóng sau 8 giây như thường).
  const adminError = status === 'error' && adminUnlocked();
  if (done) {
    // Hoan thanh la tat hop tien trinh ngay, khong treo cho.
    ui._navProgressClosedKey = progressKey;
    ui.progress.hidden = true;
  } else if (terminal && !ui.progress.hidden && !adminError) {
    ui._navProgressTimer = setTimeout(() => {
      ui._navProgressTimer = null;
      ui._navProgressClosedKey = progressKey;
      ui.progress.hidden = true;
    }, 8000);
  }
  // Chot 18/12/2026 12:40: bo xe cap cuu/timeline tu chay. Panel chi
  // hien dang o buoc may/tong so va ten muc can bam, kem Dung (dang
  // chay) / Dong (ket thuc). Highlight thu cong cho nguoi dung bam
  // tung cap; Tu mo la che do rieng van bao cung dang chu nay.
  let nodes = ui._navProgressNodes;
  if (!nodes || nodes.progress !== ui.progress) {
    ui.progress.innerHTML = '';
    const headRow = document.createElement('span');
    headRow.className = 'nav-progress-head-row';
    const head = document.createElement('span');
    head.className = 'nav-progress-head';
    const stopBtn = document.createElement('button');
    stopBtn.type = 'button';
    stopBtn.className = 'nav-progress-close';
    stopBtn.textContent = 'Dừng';
    stopBtn.setAttribute('aria-label', 'Dừng chỉ đường Highlight');
    stopBtn.addEventListener('click', async () => {
      try {
        const tab = await findHisTab();
        if (tab?.id) await sendHisMessage(tab, { type: 'his-chatbot-clear-highlight' });
      } catch (error) { /* tab Home&Clinic da dong */ }
      renderNavProgress(ui, path, ui.lastIndex || 0, 'stopped');
      setNavStatus(ui, 'Đã dừng chỉ đường.');
    });
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'nav-progress-close';
    close.textContent = 'Đóng';
    close.setAttribute('aria-label', 'Đóng hộp tiến trình điều hướng');
    close.addEventListener('click', () => {
      if (ui._navProgressTimer) { clearTimeout(ui._navProgressTimer); ui._navProgressTimer = null; }
      ui._navProgressClosedKey = ui._navProgressKey || '';
      ui.progress.hidden = true;
    });
    const diagCopy = document.createElement('button');
    diagCopy.type = 'button';
    diagCopy.className = 'nav-progress-diag-copy';
    diagCopy.textContent = 'Chép chẩn đoán menu';
    diagCopy.setAttribute('aria-label', 'Chép chẩn đoán menu đã lọc để gửi kiểm tra');
    diagCopy.hidden = true;
    diagCopy.addEventListener('click', async () => {
      diagCopy.disabled = true;
      const ok = await copyNavDiagnostic();
      diagCopy.textContent = ok ? 'Đã chép chẩn đoán' : 'Chưa chép được — thử lại';
      diagCopy.disabled = false;
    });
    headRow.append(head, diagCopy, stopBtn, close);
    ui.progress.append(headRow);
    nodes = ui._navProgressNodes = { progress: ui.progress, head, stopBtn, close, diagCopy };
  }
  const { head, stopBtn, close, diagCopy } = nodes;
  if (diagCopy) diagCopy.hidden = !adminError;
  ui._navProgressKey = progressKey;
  if (stopBtn) stopBtn.hidden = terminal;
  if (close) close.hidden = !terminal;
  head.textContent = done ? `Hoàn thành ${total}/${total} · ${navDisplayLabel(path, current)}`
    : `Bước ${shown}/${total}: bấm “${navDisplayLabel(path, current)}” đang sáng`
      + (status === 'stopped' ? ' — đã dừng' : status === 'error' ? ' — chưa thấy chắc chắn, đã dừng' : '');
  ui.progress.setAttribute('role', 'status');
  ui.progress.setAttribute('aria-label', head.textContent);
}
function setNavStatus(ui, text, busy, isError) {
  if (!ui) return;
  if (ui.status) { ui.status.textContent = text || ''; ui.status.className = 'nav-status' + (isError ? ' error' : ''); }
  if (ui.button) ui.button.disabled = Boolean(busy);
}

// Highlight và Tự mở tìm tab Home&Clinic giống nhau: ưu tiên tab Home&Clinic đang active,
// không có thì bất kỳ tab Home&Clinic nào trong cửa sổ này; không bao giờ gửi
// sang tab active không phải Home&Clinic.
async function findHisTab() {
  const tabs = await chrome.tabs.query({ currentWindow: true });
  // Cùng cổng chặt isHisTab (HTTPS + đúng hostname), không khớp chuỗi
  // con trong URL lạ (P2-001).
  return (tabs || []).find((item) => item.active && isHisTab(item))
    || (tabs || []).find((item) => isHisTab(item))
    || null;
}

// Tab Home&Clinic mở trước khi cài/Reload addon chưa có content script và Chrome
// không tự tiêm lại. Trước Highlight/đọc màn hình: ping, không phản hồi
// thì tiêm highlight.js vào đúng tab Home&Clinic (host permission homeclinic.vncare.vn
// sẵn có; từng phần trong highlight.js tự đánh dấu nên không chạy trùng)
// rồi ping lại. Không bao giờ tự reload tab kẻo mất dữ liệu đang nhập.
function isHisTab(tab) {
  try {
    const url = new URL(tab?.url || '');
    return url.protocol === 'https:' && url.hostname === 'homeclinic.vncare.vn';
  } catch (error) { return false; }
}
function cleanRouteSegment(seg) {
  // Che dinh danh, khong che slug chuc nang co so le: luat cu "dai >=12
  // va co so" bien dt-ht-lt-his4/duyet-dt-ht-lt-his4 thanh cung :id nen
  // hai man hinh Duoc that thanh mo ho va khong bao gio nhan dien duoc.
  // Dinh danh: toan so, day >=4 so lien tiep, UUID, hoac chuoi dai tron
  // nhieu so (ma ho so/hex). Slug ban do chi co toi da 2 so (mau09, tt22,
  // his4) nen giu nguyen. Cung luat o highlight.js.
  const digits = (String(seg).match(/\d/g) || []).length;
  return (/^\d+$/.test(seg) || /\d{4,}/.test(seg)
    || /^[0-9a-f]{8}-[0-9a-f-]{13,}$/i.test(seg)
    || (seg.length >= 12 && digits >= 4)) ? ':id' : seg;
}
function cleanHisRouteFromUrl(value) {
  try {
    const url = new URL(value || '');
    if (url.hostname !== 'homeclinic.vncare.vn') return '';
    // SPA hash: '#/route' va '#!/route', ke ca route mot doan
    // ('#/trang-chu' truoc day bi bo vi doi >=2 doan roi lay pathname).
    const hashRoute = /^#!?\//.test(url.hash)
      ? url.hash.replace(/^#!?/, '').split('?')[0] : '';
    const route = hashRoute.split('/').filter(Boolean).length ? hashRoute : url.pathname;
    return route.split('/').map(cleanRouteSegment).join('/');
  } catch (error) { return ''; }
}
// Một nguồn phiên bản duy nhất: manifest.json (P0-004/P3-001).
const HIS_CONTENT_SCRIPT_VERSION = (() => {
  try { const m = chrome.runtime.getManifest(); return m.version_name || m.version || ''; }
  catch (error) { return ''; }
})();
const hisStaleContentTabs = new Set();
async function pingHisContentScript(tab) {
  try {
    const response = await chrome.tabs.sendMessage(tab.id, { type: 'his-chatbot-ping' });
    if (response?.ok !== true) return false;
    if (response.version !== HIS_CONTENT_SCRIPT_VERSION) {
      // Tab còn content script cũ: không tiêm chồng (trùng listener),
      // không tự reload mất dữ liệu; báo người dùng lưu rồi tải lại.
      hisStaleContentTabs.add(tab.id); return false;
    }
    hisStaleContentTabs.delete(tab.id); return true;
  } catch (error) { return false; }
}
const hisInjectionInFlight = new Map();
async function ensureHisContentScript(tab) {
  if (!tab?.id || !isHisTab(tab)) return false;
  if (await pingHisContentScript(tab)) return true;
  // Ping CO phan hoi nhung khac version = content script cu con song:
  // khong tiem chong, bao luu roi tai lai (hisStaleContentTabs). Ping
  // KHONG phan hoi = tab mo truoc khi cai, hoac script cu da bi Chrome
  // cat khi cap nhat/Reload addon: tiem ban hien tai. Dau chong trung
  // trong highlight.js theo dung version manifest nen ban moi cai duoc
  // du tab con dau ban cu, con tiem lai cung version la no-op.
  if (hisStaleContentTabs.has(tab.id)) return false;
  if (!hisInjectionInFlight.has(tab.id)) {
    // Nhieu loi goi dong thoi (poll SPA + doc man hinh + dieu huong) chi
    // tiem mot lan cho moi tab.
    hisInjectionInFlight.set(tab.id, (async () => {
      try {
        await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['sensitive-policy.js', 'highlight.js'] });
      } catch (error) { return false; }
      return pingHisContentScript(tab);
    })().finally(() => hisInjectionInFlight.delete(tab.id)));
  }
  return hisInjectionInFlight.get(tab.id);
}
async function sendHisMessage(tab, message) {
  if (!await ensureHisContentScript(tab)) return null;
  try { return await chrome.tabs.sendMessage(tab.id, message); }
  catch (error) { return null; }
}
// Đầu panel: nhận diện màn hình chỉ dùng route trong URL (nguyên tắc
// 22/12/2026: bot chỉ lấy ngữ cảnh từ câu hỏi/hội thoại trong panel,
// không tự đọc nội dung/dữ liệu trang; ngoại lệ Highlight/chip lỗi).
let lastHeaderIdentity = {};
async function renderHeaderIdentity(screen) {
  const el = document.getElementById('his-identity');
  if (!el) return '';
  if (screen === null) lastHeaderIdentity = {};
  else if (screen?.headerIdentity) lastHeaderIdentity = screen.headerIdentity;
  const login = String(lastHeaderIdentity?.loginName || '').trim();
  try { globalThis.HisUnanswered?.setAccountName?.(login); } catch (error) { /* hàng chờ chưa nạp */ }
  el.textContent = login;
  el.hidden = !login;
  return el.textContent;
}
globalThis.HisPanelIdentity = { refresh: () => renderHeaderIdentity() };
let hisStatusSequence = 0;
async function refreshHisStatus() {
  const sequence = ++hisStatusSequence;
  const statusEl = document.getElementById('his-status');
  let tab = null;
  try { tab = await findHisTab(); } catch (error) { tab = null; }
  const state = !tab?.id ? 'no-tab'
    : await ensureHisContentScript(tab) ? 'connected' : hisStaleContentTabs.has(tab.id) ? 'stale' : 'not-connected';
  const screen = state === 'connected' ? await detectHisScreen() : null;
  // 1.9.8: mở panel KHÔNG quét popup. Chỉ bấm “Đọc lỗi màn hình”
  // dưới câu trả lời đầu tiên (hoặc hỏi lỗi) mới đọc màn hình lúc đó.
  if (sequence !== hisStatusSequence) return state; // luot moi hon da chay: khong ghi de man hinh cu
  await renderHeaderIdentity(state === 'connected' ? screen : null);
  if (sequence !== hisStatusSequence) return state;
  if (statusEl) statusEl.textContent = state === 'connected'
    ? `Đã kết nối Home&Clinic • ${screenDisplayName(screen) || (screen?.system ? 'màn hình hệ thống' : 'Chưa nhận diện màn hình')}`
    : state === 'stale' ? 'Tab Home&Clinic đang dùng bản addon cũ — lưu dữ liệu đang nhập rồi tải lại trang Home&Clinic'
    : state === 'not-connected' ? 'Có tab Home&Clinic nhưng chưa kết nối'
    : 'Chưa thấy tab Home&Clinic trong cửa sổ này';
  return state;
}

async function openFunctionDirectly(action, ui) {
  try {
    const tab = await findHisTab();
    if (!tab || !tab.id) throw new Error('no-tab');
    setNavStatus(ui, 'Đang điều hướng…', true);
    renderNavProgress(ui, action.menuPath, 0, 'current');
    // Vào bằng click menu trong cùng phiên: mở thẳng route bằng URL
    // thường bị Home&Clinic chuyển sang trang không được cấp quyền.
    let opened = false; let stopped = false;
    if (Array.isArray(action.menuPath) && action.menuPath.length) {
      try {
        const response = await sendHisMessage(tab, { type: 'his-chatbot-open-menu', path: action.menuPath, route: action.route, speed: navSpeed(), navId: ui?.navId });
        opened = Boolean(response && response.ok); stopped = Boolean(response && response.stopped);
      } catch (error) { opened = false; }
    }
    if (opened) { renderNavProgress(ui, action.menuPath, action.menuPath.length, 'done'); setNavStatus(ui, 'Đã mở chức năng.'); return; }
    if (stopped) { renderNavProgress(ui, action.menuPath, ui?.lastIndex || 0, 'stopped'); setNavStatus(ui, 'Đã dừng điều hướng.'); return; }
    // Never silently change the tab URL: that can lose data being typed.
    await startMenuHighlight(action.menuPath, ui, true, action.route);
  } catch (error) {
    setNavStatus(ui, 'Chưa mở được — mở tab Home&Clinic đã đăng nhập, tải lại trang rồi bấm lại.', false, true);
  }
}

function runNavAction(action, ui) {
  if (ui) activePanelNav = { id: ui.navId, ui, path: action.menuPath };
  if (navMode() === 'auto-open') openFunctionDirectly(action, ui);
  else startMenuHighlight(action.menuPath, ui, false, action.route);
}

function navSpeed() {
  const value = document.getElementById('nav-speed')?.value;
  return ['slow', 'normal', 'fast'].includes(value) ? value : 'normal';
}
function navButtonText() {
  return navMode() === 'auto-open' ? 'Tự mở từng cấp menu' : 'Chỉ đường Highlight từng cấp menu';
}

async function startMenuHighlight(menuPath, ui, fromAutoOpen, route) {
  setNavStatus(ui, 'Đang điều hướng…', true);
  renderNavProgress(ui, menuPath, 0, 'current');
  let tab = null;
  try { tab = await findHisTab(); } catch (error) { tab = null; }
  if (!tab || !tab.id) {
    renderNavProgress(ui, menuPath, 0, 'error');
    setNavStatus(ui, 'Chưa thấy tab Home&Clinic trong cửa sổ này — mở tab Home&Clinic đã đăng nhập rồi bấm lại.', false, true);
    return;
  }
  let response;
  try {
    response = await sendHisMessage(tab, { type: 'his-chatbot-highlight', path: menuPath, route, navId: ui?.navId });
  } catch (error) {
    response = null;
  }
  if (!response) {
    renderNavProgress(ui, menuPath, ui?.lastIndex || 0, 'error');
    setNavStatus(ui, 'Chưa kết nối được trang Home&Clinic — anh/chị tải lại trang Home&Clinic một lần rồi bấm lại. Chưa có mục menu nào được Highlight.', false, true);
    return;
  }
  if (response.found === false || response.ok === false) {
    renderNavProgress(ui, menuPath, ui?.lastIndex || 0, 'error');
    setNavStatus(ui, `Chưa thấy menu “${response.label || menuPath[0]}” — menu có thể đang thu gọn hoặc chưa có quyền; anh/chị làm theo hướng dẫn ở trên.`
      + (adminUnlocked() ? ' Admin: bấm “Chép chẩn đoán menu” ngay trong hộp tiến trình phía trên để gửi kiểm tra.' : ''), false, true);
    return;
  }
  setNavStatus(ui, fromAutoOpen
    ? 'Chưa tự mở được qua menu — đã chuyển Highlight, anh/chị bấm mục đang sáng.'
    : 'Đang chỉ đường trên Home&Clinic — anh/chị bấm mục đang sáng.');
}

// ---- Trình bày câu trả lời dễ đọc: tiêu đề, đường dẫn, tóm tắt, các bước ----
function richText(text) {
  // 1.9.9: chỉ in đậm nhãn “Bước N.” ở đầu dòng; toàn bộ dòng/phần
  // “Lưu ý:” in nghiêng cả nhãn lẫn nội dung, phần khác giữ thường.
  // Escape toàn bộ trước, rồi mới chèn thẻ
  // của hệ thống nên nội dung kho/AI/Admin không chèn được HTML.
  // Chạy chữ dùng cùng hàm: nhãn đang hiện dở ở cuối đoạn cũng đậm,
  // hiện đủ vẫn đúng một nhãn đậm. Copy/Reply dùng text gốc chữ thường.
  return escapeHtml(String(text || ''))
    .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
    .replace(/\n/g, '<br>')
    .replace(/(^|<br>)(Bước\s+\d+\.?|Bước$)(?=\s|$)/g,
      '$1<strong class="step-label">$2</strong>')
    .replace(/(^|<br>)(Lưu ý:(?:(?!<br>)[^])*|Lưu ý$)/g,
      '$1<em class="answer-note">$2</em>');
}

// 1.9.18: lọc ghi chú nội bộ/kỹ thuật/giới hạn khảo sát khỏi mọi đáp án
// người dùng nhìn thấy (ý định, FAQ, kho tài liệu, kiến thức đã duyệt,
// học liệu và AI). Chỉ giữ bước thao tác cùng cảnh báo an toàn/quyền/
// riêng tư thật sự cần, viết ngắn; không bịa bước thay thế.
const ANSWER_SAFETY_RE = /(chẩn đoán|chọn thuốc|liều|kết luận lâm sàng|giải phẫu bệnh|chẩn đoán hình ảnh|nhạy\/kháng|chọn kháng sinh|điều kiện lái xe|giám định|nguyên nhân tử vong|cấp quyền|vượt quyền|mật khẩu|token|secret|giá trị thật|dữ liệu nhân viên|tài khoản thật)/i;
const ANSWER_INTERNAL_RE = new RegExp([
  'người phụ trách trong nguồn', '\\btrong nguồn\\b', '\\btheo nguồn\\b', '\\btài liệu\\b', '\\bHDSD\\b', 'mô tả này', 'báo Admin', 'nhãn thật', 'màn hình thật', 'máy thật', 'form thật', 'bài học test', 'test thật',
  'bản đồ', 'khảo sát', '\\bselector\\b', '\\broute\\b',
  'DMS\\s+(gọi|chỉ|mới|theo)', 'mới có trong DMS', 'nút[^.]*\\bDMS\\b',
  '(HDSD|tài liệu|file|mục\\s+H\\d+)[^.]{0,90}(chưa|không|chỉ|ghi sai|ghi nhầm|mâu thuẫn|chưa thống nhất|không khớp|không nêu|không mô tả|không ghi|không định nghĩa|không giải thích|chưa đọc)',
  'Knowledge Base', 'kho hiện', 'kho chưa', 'chưa có hướng dẫn[^.]*trong kho',
  'đối chiếu lại kho', 'kho hướng dẫn', 'kho kiến thức sẵn có',
  'addon\\s+(chỉ|không|dừng)', 'chatbot\\s+(chỉ|không)',
  'chỉ chỉ đường', 'chỉ điều hướng', 'dừng ở menu', 'không\\s+[^.]{0,40}\\bthay\\b',
  'không tự\\s+(suy|viết|bịa|khẳng định|liệt kê|gắn|điều hướng|chọn bừa|đoán)',
  'tôi không tự', 'không khẳng định', 'chưa\\s+(được\\s+)?(khảo sát|xác minh|kiểm chứng)',
  'chưa có\\s+(bước|form|quy trình|hướng dẫn)[^.]{0,70}(xác minh|tài liệu|kho|Knowledge Base)',
  'cần\\s+(task|BA)[^.]*xác nhận', 'phần đó cần BA', 'giới hạn[^.]*khảo sát',
  'màn thật\\s+(chỉ|xác nhận)', 'chưa mở khảo sát', 'chưa khảo sát',
  'không bịa', 'không chọn bừa', 'không tự đoán', 'chưa có đủ các bước', 'chưa có hướng dẫn chi tiết trong kho', 'nguồn nội dung', 'đối chiếu trực tiếp với file', 'mã MSG trong tài liệu', 'suy diễn', 'trích được từ heading', 'chỉ nêu những bước trích',
  // 1.9.58: ghi chú phát triển/tệp nguồn của kho hợp nhất (vd thẻ
  // "Đường dẫn menu và thao tác": trạng thái phát triển, mức đáp ứng,
  // tệp nguồn BS1, bản ghi có cung cấp đường dẫn) không hiện cho
  // người dùng; "bản ghi" nghiệp vụ thường vẫn giữ.
  'trạng thái phát triển', 'mức đáp ứng', 'tệp nguồn', 'file nguồn',
  'giữ theo tệp', 'bản ghi có cung cấp', 'chỉ hiển thị đường dẫn tại',
  'theo danh sách chức năng', 'bản hợp nhất', 'nguồn và phạm vi',
  'mô hình màn hình', 'vòng đời component', '\\bcomponent\\b',
  'ghi chú nội bộ', 'ghi chú phát triển', '\\bBS\\d+\\b', 'kiểm chứng thật', 'kiểm tra thật \\d', 'kiểm chứng \\d',
].join('|'), 'i');
function scrubAnswerClause(clause) {
  let value = String(clause || '').trim();
  if (!value) return '';
  if (/^(Nguồn|Người phụ trách trong nguồn)\s*:/i.test(value)) return '';
  value = value
    .replace(/\s*\(bài học test[^)]*\)/gi, '')
    .replace(/\btheo nhãn thật đang hiện\b/gi, 'theo nhãn đang hiện trên form')
    .replace(/\b(nhãn|màn hình|máy|form) thật\b/gi, '$1')
    .replace(/\bmàn thật\b/gi, 'màn hình')
    .replace(/\btrên màn hình thật\b/gi, 'trên màn hình')
    .replace(/\btheo nhãn form thật\b/gi, 'theo nhãn trên form')
    .replace(/\(tài liệu ghi\s+([^)]+)\)/gi, '($1)')
    .replace(/^Ví dụ tài liệu\s*:/i, 'Ví dụ:')
    .replace(/^Phương thức ký tài liệu ghi đáp ứng\s*:/i, 'Phương thức ký được hỗ trợ:')
    .replace(/^(?:Tài liệu|HDSD)(?:\s+[A-Z]\d+)?\s+(?:ghi|nêu|mô tả|có|yêu cầu|đánh dấu)\s+/i, '')
    .replace(/\s+theo tài liệu(?=$|[.;])/gi, '')
    .replace(/\s+trong (?:tài liệu|HDSD)(?=$|[.;])/gi, '')
    .replace(/\bChatbot không\s+/gi, 'Không ')
    .replace(/\bchatbot không\s+/gi, 'không ')
    .replace(/\bAddon không lưu và không hiện giá trị thật/gi, 'Không lưu và không hiện giá trị thật')
    .replace(/\bDMS hỗ trợ cấu hình\b/gi, 'đơn vị triển khai hỗ trợ cấu hình')
    .replace(/\bqua DMS\b/gi, 'qua đơn vị triển khai')
    .replace(/\s+tài liệu ghi đang cập nhật tính năng, chưa có bước thao tác/gi, ' chưa có bước thao tác')
    .replace(/\bchưa thống nhất tên\s+([A-Z0-9]+)\/([A-Z0-9]+)/gi, 'tên mục có thể là $1 hoặc $2')
    .replace(/\bqua chatbot\b/gi, 'qua chat')
    .replace(/\s+hoặc tài liệu(?=$|[.;])/gi, '')
    .replace(/^Bản đồ chỉ xác nhận\s+/i, 'Màn hình có ')
    .replace(/^Tài liệu quản lý mẫu ghi\s+/i, 'Mẫu gồm ')
    .replace(/\bAdmin kiểm tra\s+[A-Za-z][A-Za-z0-9_]*(?:\s+[^.;]*)?$/gi, 'Quản trị kiểm tra cấu hình')
    .replace(/\s*(?:,|;|\bvà\b|\brồi\b)?\s*báo Admin(?:\s+[^,.;]*)?(?=,|;|$)/gi, '')
    .replace(/[,;]?\s*(?:rồi\s+)?liên hệ (?:viện phí\/)?(?:Admin|quản trị(?: hệ thống)?)(?:\s+[^.;]*)?$/gi, '')
    .replace(/^Theo\s+(HDSD|tài liệu[^,]*|học liệu[^:]*)\s*[:,]?\s*/i, '')
    .replace(/^Theo\s+(HDSD|tài liệu)\s+/i, '')
    .replace(/^HDSD\s+(nêu|ghi|mô tả)\s+/i, '')
    .replace(/^HDSD\s+yêu cầu\s+/i, '')
    .replace(/^HDSD\s+đánh dấu\s+/i, '')
    .replace(/\s+theo\s+(HDSD(?:\s+[A-Z]\d+)?|tài liệu[^.;]*)(?=$|[.;])/gi, '')
    .replace(/^Tài liệu ghi mặc định\s+/i, 'Mặc định ')
    .replace(/\s+ở task yêu cầu đã áp dụng/gi, '')
    .replace(/\btask chính thức\b/gi, 'quy định của đơn vị')
    .replace(/báo Admin\s+(?:kiểm tra\s+)?(?:các\s+|nhóm\s+)?tham số\s+[^.;]+/gi,
      'báo Admin kiểm tra cấu hình')
    .replace(/báo Admin\s+tham số\s+[^.;]+/gi, 'báo Admin kiểm tra cấu hình')
    .replace(/phụ thuộc\s+(?:nhóm\s+)?tham số\s+[^.;]+/gi, 'phụ thuộc cấu hình của đơn vị')
    .replace(/tùy\s+(?:nhóm\s+)?tham số\s+[^.;]+/gi, 'tùy cấu hình của đơn vị')
    .replace(/\s+trong tài liệu(?=$|[.;])/gi, '')
    .replace(/Mặc định trong tài liệu\s*:/gi, 'Mặc định:')
    .replace(/Ghi chú\/cách xử lý trong tài liệu\s*:/gi, 'Cách xử lý:')
    .replace(/^(Bản đồ khảo sát|Theo bản đồ menu đã khảo sát)\s*:\s*/i, '')
    .replace(/\s+trên màn hình khảo sát\b/gi, '')
    .replace(/màn hình khảo sát/gi, 'màn hình')
    .replace(/đối chiếu\s+(máy thật|màn hình thật|nhãn thật trên máy|nhãn trên máy)/gi,
      'kiểm tra nhãn trên màn hình')
    .replace(/liên quan các tham số[^.;]*thì báo Admin/gi, 'nếu bị chặn thì báo Admin')
    .replace(/phụ thuộc tham số\s+[A-Za-z0-9_]+/gi, 'phụ thuộc cấu hình của đơn vị')
    .replace(/tùy các tham số[^.;]*/gi, 'tùy cấu hình của đơn vị')
    .replace(/\s*\(tham số\s+[^)]*\)/gi, '')
    .replace(/\s*[-–]\s*[A-Za-z][A-Za-z0-9_]*\s*=\s*[^.;]*/g, '')
    .replace(/((?:password|mật khẩu|token|secret|api[ _-]?key|khóa bí mật|cccd)\s*[:=]\s*)\S+/gi, '$1[đã che]')
    .replace(/\s+/g, ' ').trim();
  if (!value) return '';
  if (/^Danh sách phụ thuộc cấu hình của đơn vị\.?$/i.test(value)) return '';
  if (ANSWER_INTERNAL_RE.test(value) && !ANSWER_SAFETY_RE.test(value)) return '';
  value = value
    .replace(/\b(?:tài liệu|HDSD)\s+(?:ghi|nêu|mô tả|có)\s+/gi, '')
    .replace(/\s*\b(?:tài liệu|HDSD)\b\s*/gi, ' ')
    .replace(/(?<!Home&Clinic - )\bchatbot\b/gi, 'hệ thống') // giữ tên sản phẩm Home&Clinic - Chatbot
    .replace(/\baddon\b/gi, 'hệ thống')
    .replace(/\s+/g, ' ').trim();
  value = value.replace(/^(nên|vì|do đó|tuy nhiên)[,\s]+/i, '').trim();
  return value;
}
function scrubAnswerText(text) {
  const lines = String(text || '').split(/\n+/).map((rawLine) => {
    const line = rawLine.trim();
    if (!line || /^Nguồn\s*:/i.test(line)) return '';
    const prefix = line.match(/^(Bước\s+\d+\.|Lưu ý:)\s*/i)?.[1] || '';
    const body = prefix ? line.slice(prefix.length) : line;
    const sentences = body.split(/(?<=[.!?])\s+(?=[A-ZÀ-Ỹ0-9(])/);
    const kept = [];
    for (const sentence of sentences) {
      const clauses = sentence.split(/\s*;\s*/).map(scrubAnswerClause).filter(Boolean);
      if (clauses.length) kept.push(clauses.join('; '));
    }
    const cleanBody = kept.join(' ').replace(/\s+([,.;])/g, '$1').trim();
    if (!cleanBody) return '';
    return prefix ? `${prefix} ${cleanBody}` : cleanBody[0].toUpperCase() + cleanBody.slice(1);
  }).filter(Boolean);
  let stepNo = 0;
  return lines.map((line) => /^Bước\s+\d+\./i.test(line)
    ? line.replace(/^Bước\s+\d+\./i, `Bước ${++stepNo}.`) : line).join('\n').trim();
}
function scrubAnswerTitle(title) {
  return scrubAnswerText(String(title || '')
    .replace(/\s*[—-]\s*(chưa có quy trình|tài liệu chỉ dẫn tài liệu kèm|chưa có trong Knowledge Base).*$/i, '')
    .replace(/\s+trong Knowledge Base$/i, '')).replace(/\n+/g, ' ').trim();
}



// Nhịp phản hồi chat: chỉ báo "Đang suy nghĩ" hiện ngay khi gửi, câu trả
// lời cục bộ hiện sau khoảng 1,5 giây kể từ tin nhắn hỏi. Xử lý bắt đầu
// ngay (không chờ rồi mới làm), nên việc thật lâu hơn 1,5 giây (đọc lỗi
// màn hình, AI ngoài) hiện ngay khi xong, không cộng thêm thời gian chờ.
// Câu trả lời của một lượt được giữ trong bộ đệm tới khi đủ mốc tối thiểu,
// sau đó đáp án cuối của lượt chạy chữ dần ở panel (1.9.6); các lượt chạy
// nối tiếp nhau nên không trùng chỉ báo, không mất hay đảo thứ tự câu trả
// lời. Luồng che Admin đi qua đúng nhịp
// này như câu thường: timer Authenticator 5 giây được hẹn lúc bắt đầu xử
// lý, câu "Dường như tôi chưa hiểu..." hiện ở mốc 1,5 giây và thẻ xác thực
// vẫn hiện khoảng 5 giây sau tin nhắn.
const CHAT_RESPONSE_MIN_MS = 1500;
let chatOutputBuffer = null;
let chatTypingNode = null;
let chatPendingTurns = 0;
let chatTurnQueue = Promise.resolve();
// 1.9.7: mascot ở đầu panel chỉ là trang trí (aria-hidden).
// Trạng thái chữ vẫn do role=status "Đang suy nghĩ…" hiện có đảm nhiệm;
// mascot không đọc/gửi dữ liệu, không đổi logic chat/AI gate. Màu Admin
// chỉ theo body.admin-mode sau Authenticator, nên 5 giây che không lộ.
const MASCOT_STATES = ['idle', 'thinking', 'typing', 'done', 'error'];
let mascotTimer = null;
function setMascotState(state, transientMs = 0) {
  if (!MASCOT_STATES.includes(state)) return;
  const mascot = $('his-mascot');
  if (mascot) mascot.dataset.state = state;
  if (mascotTimer) clearTimeout(mascotTimer);
  mascotTimer = null;
  if (transientMs > 0) {
    mascotTimer = setTimeout(() => {
      mascotTimer = null;
      if (mascot?.dataset.state === state && chatPendingTurns === 0
          && chatTypewriterStates.size === 0) mascot.dataset.state = 'idle';
    }, transientMs);
  }
}
function mascotOutcomeForAction(action) {
  if (['done', 'error'].includes(action?.mascotState)) return action.mascotState;
  if (action?.aiAnswer) return 'done';
  return ['miss', 'blocked', 'ambiguous', 'error'].includes(action?.status)
    ? 'error' : 'done';
}
function showChatTyping() {
  setMascotState('thinking');
  const log = $('chat-log');
  if (!chatTypingNode) {
    chatTypingNode = document.createElement('p');
    chatTypingNode.className = 'chat-msg chat-typing';
    chatTypingNode.setAttribute('role', 'status');
    chatTypingNode.setAttribute('aria-live', 'polite');
    chatTypingNode.setAttribute('aria-label', 'Đang suy nghĩ…');
    chatTypingNode.innerHTML = '<b>Home&Clinic:</b> Đang suy nghĩ'
      + '<span class="typing-dots" aria-hidden="true"><span>.</span><span>.</span><span>.</span></span>';
  }
  log.appendChild(chatTypingNode); // đã có thì chỉ đưa xuống cuối
  log.scrollTop = log.scrollHeight;
}
function hideChatTyping() {
  chatTypingNode?.remove();
  chatTypingNode = null;
  if (chatPendingTurns === 0 && chatTypewriterStates.size === 0
      && $('his-mascot')?.dataset.state === 'thinking') setMascotState('idle');
}

// 1.9.6 (chủ dự án chốt 17/12/2026): đáp án bot chạy chữ dần sau
// "Đang suy nghĩ…", không hiện nguyên khối ngay. Đây là hiệu ứng ở panel
// sau khi kho/API đã trả nguyên khối — CHƯA phải streaming thật từ
// Gemini/Groq/API Mac. Đáp án thường khoảng 0,8–1,5 giây; đáp án dài
// tăng số ký tự mỗi nhịp theo độ dài (tối đa khoảng 1,8 giây) để không
// lê thê. Nút Highlight/Tự mở, nút lựa chọn và đúng 2 biểu tượng
// Reply/Sao chép chỉ hiện khi chạy xong; bấm vào bong bóng đang chạy
// (hoặc Enter/Space khi bong bóng đang focus) hiện đủ ngay.
// prefers-reduced-motion thì hiện đủ ngay. Trong lúc chạy aria-live tắt
// và phần chữ đang chạy aria-hidden để trình đọc màn hình không đọc
// từng cụm; khi xong mới aria-live=polite với nội dung đầy đủ.
const CHAT_TYPEWRITER_MIN_MS = 800;
const CHAT_TYPEWRITER_MAX_MS = 1800;
const CHAT_TYPEWRITER_FRAME_MS = 24;
let chatTypewriterQueue = Promise.resolve();
const chatTypewriterStates = new Set();
function chatTypewriterDuration(length) {
  const chars = Math.max(0, Number(length) || 0);
  return Math.round(Math.min(CHAT_TYPEWRITER_MAX_MS,
    Math.max(CHAT_TYPEWRITER_MIN_MS,
      CHAT_TYPEWRITER_MIN_MS + Math.max(0, chars - 80) * 1.05)));
}
function chatPrefersReducedMotion() {
  try {
    return Boolean(globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
  } catch (error) { return false; }
}
function htmlToTypewriterText(html) {
  return String(html || '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(li|p|div|ul|ol|details|summary)>/gi, '\n')
    .replace(/<\/(span|b|strong|code)>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&lt;/gi, '<').replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'")
    .replace(/&amp;/gi, '&')
    .split('\n').map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean).join('\n');
}
function typewriterPlainText(text, action) {
  const plain = String(text || '').trim()
    ? String(text).replace(/\*\*/g, '')
    : htmlToTypewriterText(action?.html);
  return plain.trim();
}
function renderChatTypewriter(state, count) {
  state.shown = Math.max(0, Math.min(state.plain.length, count));
  const partial = state.plain.slice(0, state.shown);
  state.p.innerHTML = state.prefixHtml
    + `<span class="chat-body" aria-hidden="true">${richText(partial)}`
    + '<span class="typewriter-cursor" aria-hidden="true">▍</span></span>';
  const log = $('chat-log');
  if (log) log.scrollTop = log.scrollHeight;
}
function finishChatTypewriter(state) {
  if (!state) return Promise.resolve();
  if (state.done) return state.promise;
  state.done = true;
  if (state.timer) clearTimeout(state.timer);
  state.timer = null;
  state.shown = state.plain.length;
  state.p.dataset.typewriter = 'done';
  state.p.classList.remove('chat-typewriting');
  state.p.innerHTML = state.prefixHtml
    + `<span class="chat-body">${state.fullBodyHtml}</span>`;
  state.p.setAttribute('aria-live', 'polite');
  state.p.setAttribute('aria-busy', 'false');
  state.p.removeAttribute?.('aria-label');
  state.p.removeAttribute?.('title');
  delete state.p['aria-label'];
  delete state.p.title;
  state.p.tabIndex = -1;
  if (!state.extrasRendered) {
    state.extrasRendered = true;
    state.renderExtras();
  }
  chatTypewriterStates.delete(state);
  if (chatTypewriterStates.size > 0) setMascotState('typing');
  else setMascotState(state.mascotOutcome || 'done', 950);
  // Bấm hiện đủ ngay xóa timer của nhịp đang chạy; phải báo cho hàng đợi
  // biết lượt này đã xong, nếu không đáp án sau bị kẹt mãi ở queued.
  const runResolve = state._runResolve;
  state._runResolve = null;
  runResolve?.();
  const log = $('chat-log');
  if (log) log.scrollTop = log.scrollHeight;
  state.resolve();
  return state.promise;
}
function prepareChatTypewriter(p, plain, prefixHtml, fullBodyHtml, renderExtras, mascotOutcome = 'done') {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  const state = {
    p, plain, prefixHtml, fullBodyHtml, renderExtras, promise, resolve, mascotOutcome,
    shown: 0, done: false, started: false, extrasRendered: false, timer: null,
  };
  p._typewriter = state;
  p.classList.add('chat-typewriting');
  p.dataset.typewriter = 'queued';
  p.setAttribute('aria-live', 'off');
  p.setAttribute('aria-busy', 'true');
  p.setAttribute('aria-label', 'Câu trả lời đang hiện dần. Bấm để hiện toàn bộ câu trả lời.');
  p.title = 'Bấm để hiện toàn bộ câu trả lời';
  p.tabIndex = 0;
  p.addEventListener('click', () => finishChatTypewriter(state));
  p.addEventListener('keydown', (event) => {
    if (state.done || !['Enter', ' '].includes(event.key)) return;
    event.preventDefault();
    finishChatTypewriter(state);
  });
  chatTypewriterStates.add(state);
  renderChatTypewriter(state, 0);
  return state;
}
function scheduleChatTypewriter(state) {
  if (!state) return Promise.resolve();
  if (state.done || chatPrefersReducedMotion()) return finishChatTypewriter(state);
  const run = () => new Promise((resolveRun) => {
    state._runResolve = resolveRun;
    if (state.done) { resolveRun(); return; }
    if (state.p.isConnected === false) {
      finishChatTypewriter(state).then(resolveRun);
      return;
    }
    state.started = true;
    state.p.dataset.typewriter = 'running';
    setMascotState('typing');
    const duration = chatTypewriterDuration(state.plain.length);
    const startedAt = Date.now();
    const snapToWord = (target) => {
      if (target >= state.plain.length) return state.plain.length;
      const rest = state.plain.slice(target, target + 28);
      const boundary = rest.search(/\s/);
      return boundary >= 0 ? target + boundary + 1 : target;
    };
    renderChatTypewriter(state,
      snapToWord(Math.min(state.plain.length,
        Math.max(8, Math.ceil(state.plain.length * 0.04)))));
    const tick = () => {
      if (state.done) { resolveRun(); return; }
      if (state.p.isConnected === false) {
        finishChatTypewriter(state).then(resolveRun);
        return;
      }
      const elapsed = Date.now() - startedAt;
      if (elapsed >= duration) {
        finishChatTypewriter(state).then(resolveRun);
        return;
      }
      const target = Math.min(state.plain.length,
        Math.max(state.shown + 1,
          Math.floor(state.plain.length * elapsed / duration)));
      renderChatTypewriter(state, snapToWord(target));
      state.timer = setTimeout(tick, CHAT_TYPEWRITER_FRAME_MS);
    };
    state.timer = setTimeout(tick, CHAT_TYPEWRITER_FRAME_MS);
  });
  chatTypewriterQueue = chatTypewriterQueue.then(run, run);
  return state.promise;
}
function finishAllChatTypewriters() {
  [...chatTypewriterStates].forEach((state) => finishChatTypewriter(state));
}

// ---- Thao tác bong bóng chat + gợi ý menu + phản hồi (1.8.7-test) ----
// 1.9.6 (chủ dự án chốt 17/12/2026): bong bóng chỉ có đúng 2 biểu tượng
// nhỏ Reply và Sao chép ở góc trên bên phải — bình thường ẩn, rê
// chuột/focus mới hiện (cảm ứng luôn hiện mờ), bấm trực tiếp. KHÔNG dấu
// …, KHÔNG menu mở thêm, KHÔNG Phản hồi/Gửi AI/nút chữ to trên bong
// bóng; câu kho chưa có vẫn tự chuyển AI đã cấu hình như cũ, giữ
// nguyên mọi cổng. Hàng chờ phản hồi cũ trong storage giữ nguyên.
// Mô hình tin nhắn chỉ ở bộ nhớ phiên panel, không lưu lịch sử lâu dài.
// Popup lỗi, thẻ Authenticator và thông báo hệ thống dùng noActions hoặc
// không có action nên không có biểu tượng nào. Nhiều bong bóng cùng lúc
// để V2; V1 chỉ một tin được chọn.
let chatMessageSequence = 0;
let activeChatQuestion = '';
let replyToMessage = null;
const chatMessages = new Map();
function chatSnippet(text, max = 180) {
  const value = String(text || '').replace(/\s+/g, ' ').trim();
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}
function registerChatMessage(who, text, action) {
  if (!String(text || '').trim() || action?.noActions) return null;
  const msg = {
    id: `msg-${++chatMessageSequence}`,
    role: who === 'Bạn' ? 'user' : 'bot',
    who, text: String(text),
    question: action?.question || (who !== 'Bạn' && action ? activeChatQuestion : ''),
    kind: action?.kind || '', status: action?.status || '',
    menuPath: Array.isArray(action?.menuPath) ? [...action.menuPath] : null,
    route: action?.route || '', title: action?.title || '',
    knowledgeReference: action?.faq || action?.intent?.id || action?.title || '',
    admin: adminUnlocked(), hasPopup: Boolean(action?.hasPopup),
    smalltalk: Boolean(action?.smalltalk), aiAnswer: Boolean(action?.aiAnswer),
    hasAction: Boolean(action), createdAt: Date.now(),
  };
  chatMessages.set(msg.id, msg);
  while (chatMessages.size > 200) chatMessages.delete(chatMessages.keys().next().value);
  return msg;
}
function makeChatButton(label, className, onClick) {
  const button = document.createElement('button');
  button.type = 'button'; button.className = className; button.textContent = label;
  button.addEventListener('click', onClick);
  return button;
}
const MSG_ACTION_ICONS = {
  copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  check: '<polyline points="20 6 9 17 4 12"/>',
  reply: '<polyline points="9 17 4 12 9 7"/><path d="M20 18v-2a4 4 0 0 0-4-4H4"/>',
};
function msgActionIcon(name) {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${MSG_ACTION_ICONS[name]}</svg>`;
}
function setChatPanel(msg, node) {
  if (!msg?._panel) return;
  msg._panel.replaceChildren();
  msg._panel.hidden = !node;
  if (node) msg._panel.appendChild(node);
}
function setChatActionStatus(msg, text) {
  if (msg?._status) msg._status.textContent = text || '';
}
async function copyChatMessage(msg, button) {
  try {
    const clipboard = globalThis.navigator?.clipboard;
    if (!clipboard?.writeText) throw new Error('clipboard-unavailable');
    await clipboard.writeText(msg.text);
    setChatPanel(msg, null);
    setChatActionStatus(msg, 'Đã sao chép toàn bộ tin nhắn.');
    if (button) {
      clearTimeout(msg._copyTimer);
      button.classList.add('copied');
      button.innerHTML = msgActionIcon('check');
      button.title = 'Đã sao chép';
      button.setAttribute('aria-label', 'Đã sao chép tin nhắn');
      msg._copyTimer = setTimeout(() => {
        button.classList.remove('copied');
        button.innerHTML = msgActionIcon('copy');
        button.title = 'Sao chép';
        button.setAttribute('aria-label', 'Sao chép tin nhắn');
      }, 1600);
    }
    return true;
  } catch (error) {
    const box = document.createElement('div');
    const label = document.createElement('label');
    label.htmlFor = `${msg.id}-copy`;
    label.textContent = 'Trình duyệt chưa cho sao chép tự động. Anh/chị chọn nội dung dưới đây rồi sao chép tay:';
    const area = document.createElement('textarea');
    area.id = `${msg.id}-copy`; area.name = area.id; area.rows = 5; area.readOnly = true;
    area.value = msg.text;
    box.append(label, area);
    setChatPanel(msg, box);
    area.focus(); area.select?.();
    setChatActionStatus(msg, 'Chưa sao chép tự động được.');
    return false;
  }
}
function renderReplyQuote() {
  const box = $('reply-quote');
  if (!box) return;
  box.hidden = !replyToMessage;
  if (replyToMessage) {
    $('reply-quote-body').textContent =
      `Đang trả lời ${replyToMessage.role === 'user' ? 'tin của anh/chị' : 'câu trả lời của Home&Clinic'}: “${chatSnippet(replyToMessage.text)}”`;
  }
}
function setReplyTo(msg) {
  replyToMessage = msg || null;
  renderReplyQuote();
  if (msg) $('chat-input')?.focus();
}
function renderChatActions(p, msg) {
  if (!msg) return;
  const actions = document.createElement('div'); actions.className = 'msg-actions';
  const iconButton = (label, className, icon, onClick) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = `msg-action ${className}`;
    b.title = label;
    b.setAttribute('aria-label', `${label} tin nhắn`);
    b.innerHTML = msgActionIcon(icon);
    b.addEventListener('click', onClick);
    return b;
  };
  actions.appendChild(iconButton('Trả lời', 'reply-action', 'reply', () => setReplyTo(msg)));
  const copyButton = iconButton('Sao chép', 'copy-action', 'copy',
    () => copyChatMessage(msg, copyButton));
  actions.appendChild(copyButton);
  const panel = document.createElement('div');
  panel.className = 'chat-panel'; panel.hidden = true;
  const status = document.createElement('span');
  status.className = 'chat-action-status'; status.setAttribute('aria-live', 'polite');
  msg._panel = panel; msg._status = status;
  // Hai biểu tượng ở đầu bong bóng để float góc trên bên phải; panel
  // chép tay/trạng thái vẫn ở cuối bong bóng như cũ.
  p.prepend(actions);
  p.append(panel, status);
}
// Ghi chú màn hình hiện tại cho đáp án điều hướng: chỉ để HIỂN THỊ trong
// bong bóng (action.screenNote), cố ý không ghép vào result.text/tin đã
// đăng ký, để Sao chép/hàng chờ không mang theo màn hình
// hay route. Chỉ nêu tên khi nhận diện chắc chắn (entry duy nhất của
// recognizeHisRoute); màn hình hệ thống không lộ tên; còn lại nói rõ
// chưa nhận diện, không đoán.
function currentScreenNote(screen) {
  const current = screen === undefined ? hisCurrentScreen : screen;
  if (current?.entry?.title) return `Anh/chị đang ở ${screenDisplayName(current)}.`;
  if (current?.system) return 'Anh/chị đang ở một màn hình hệ thống.';
  return 'Tôi chưa nhận diện màn hình hiện tại nên chỉ đường từ đầu.';
}
// Bấm nút nhánh (vd BHYT/viện phí sau bước chung Tiếp nhận): ra đúng ý
// định nhánh đã có trong kho, kèm Highlight/Tự mở; không viết bước mới.
async function showIntentBranch(branch) {
  const intent = (typeof STEP_INTENTS !== 'undefined'
    ? STEP_INTENTS.find((item) => item.id === branch?.intentId) : null);
  if (!intent) { if (branch?.question) askChatbot(branch.question); return; }
  const screen = await detectHisScreen();
  let result = stepIntentResult(intent, 0, branch.question || '');
  const current = (screen?.route || '').replace(/\/$/, '');
  if (result.route && sameScreenRoute(current, result.route)) {
    result = stepIntentResult(intent, true, branch.question || '');
  }
  recordChatContext(result);
  appendChat('Home&Clinic', result.text,
    { ...result, typewriter: true, question: branch.question || intent.title, screenNote: currentScreenNote(screen) });
}
function menuSuggestionsFor(question, result) {
  // Smart Menu chỉ cho miss/ambiguous thật chưa có ý định/menu rõ. Đã có
  // ý định chọn lọc (kể cả clarify XML/BADN/import/xóa lịch với lựa chọn
  // cụ thể trong chữ, hay ý định có nav), đã có menuPath, FAQ tranh chấp
  // chọn phân hệ, nút cách thao tác/lỗi, clarify ambiguous cụ thể (câu
  // ngắn) hoặc nút nhánh thì không chồng "chưa xác định chính xác" lên.
  // Clarify của miss kho yếu không tính là lựa chọn cụ thể: Smart Menu
  // vẫn thay danh sách đó như 1.8.7 (vd "xét nghien").
  if (result?.intent || result?.menuPath?.length || result?.faqDisputed
      || result?.ambiguous || result?.branches?.length
      || (result?.status === 'ambiguous' && result?.clarify?.length)) return [];
  if (!['ambiguous', 'miss'].includes(result?.status) || result.kind === 'error'
      || clinicalTopic(question) || isSystemError(question)
      || (!adminUnlocked() && restrictedTopic(question))
      || assessSensitive(question).blocked) return [];
  // 0.5.0-test Home&Clinic: mục quản trị trong bản đồ menu thật
  // (Hệ Thống, Tool Sửa Dữ Liệu) chỉ gợi ý khi câu hỏi liên quan quản
  // trị/cấu hình hoặc phiên Admin đang mở; người thường không bị lộ
  // menu quản trị thừa trong Smart Menu.
  const adminRelevant = adminUnlocked()
    || /(cau hinh|quan tri|he thong|nhan vien|phan quyen|tool|sua du lieu|menu nghiep vu|danh muc khac|khoa phong)/.test(noAccent(question));
  const entries = visibleMenuEntries()
    .filter((entry) => adminRelevant || !entry.admin);
  try {
    return globalThis.HisMenuSuggestions?.suggest({
      question, entries, limit: 5,
      screenGroup: hisCurrentScreen?.entry?.menuPath?.[0] || '',
    }) || [];
  } catch (error) { return []; }
}
// Ý định hướng dẫn chung đã đối chiếu tay theo đúng đường menu trong
// code (tiêu đề/việc/bước của ý định khớp chức năng của menu). Cố ý
// không suy từ nav dùng chung: một nav có rất nhiều ý định cụ thể
// (Tiếp nhận, Duyệt bảo hiểm, Xét nghiệm...) và có menu chỉ có ý định
// cụ thể hẹp, chọn bừa một ý định cùng nav là chỉ sai thao tác.
const MENU_GENERAL_INTENTS = {};
function menuIntentForSuggestion(suggestion) {
  if (!suggestion?.menuPath?.length || typeof STEP_INTENTS === 'undefined') return null;
  // 1.9.3: người thường nhận ý định Admin cũ ngoài ba nhóm khóa, không
  // bao giờ nhận ý định khóa kể cả khi gợi ý bị dựng tay.
  if (!adminUnlocked() && lockedMenuPath(suggestion.menuPath)) return null;
  const intents = STEP_INTENTS;
  const path = suggestion.menuPath.join('→');
  const usable = (intent) => intent && !intent.clarify && intent.steps?.length
    && intentKind(intent) === 'guide'
    && (!intentNav(intent) || intentNav(intent).menuPath.join('→') === path)
    ? intent : null;
  const curated = usable(intents.find((item) => item.id === MENU_GENERAL_INTENTS[path]));
  if (curated) return curated;
  // Tên ý định trùng đúng tên menu và nav (khi có) đúng đường menu này
  // (vd Thiết lập khung giờ khám, Tra cứu nhập xuất tồn liên thông —
  // câu "Hướng dẫn <tên>" của mục sau từng bị clarify báo cáo che).
  return usable(intents.find((item) =>
    normalizeQuestion(item.title || '') === normalizeQuestion(suggestion.title || '')));
}
function showMenuSuggestion(suggestion, question) {
  // Bấm gợi ý đi qua đúng hàm tập trung của đáp án vị trí menu
  // (menuGuideResult): ý định hướng dẫn tương ứng trước (bảng đường menu
  // đã xác minh / tên trùng đúng), rồi kho có bước thật đúng mục, cuối
  // cùng từng cấp menu + nói rõ chưa có hướng dẫn trong form. Trước đây
  // đường này chỉ hỏi lại "Hướng dẫn <tên>" và đòi status answered, nên
  // ý định Tiếp nhận dạng clarify phân nhánh (1.8.7) bị coi như không có
  // hướng dẫn.
  const result = menuGuideResult(suggestion, question || '');
  appendChat('Home&Clinic', result.text, { ...result, typewriter: true });
}
function renderMenuSuggestions(p, action) {
  const suggestions = Array.isArray(action?.menuSuggestions) ? action.menuSuggestions.slice(0, 5) : [];
  if (!suggestions.length) return false;
  const box = document.createElement('div'); box.className = 'menu-suggestions';
  const head = document.createElement('span'); head.className = 'menu-suggestions-head';
  head.textContent = 'Tôi chưa xác định chính xác chức năng anh/chị cần. Có thể anh/chị đang tìm một trong các mục sau:';
  box.appendChild(head);
  suggestions.forEach((suggestion) => {
    const button = makeChatButton('', 'menu-suggestion',
      () => showMenuSuggestion(suggestion, action.question));
    const title = document.createElement('span');
    title.className = 'menu-suggestion-title'; title.textContent = suggestion.title;
    const meta = document.createElement('span');
    meta.className = 'menu-suggestion-meta';
    meta.textContent = [suggestion.menuPath.join(' → '), suggestion.reason].filter(Boolean).join(' · ');
    button.append(title, meta);
    box.appendChild(button);
  });
  box.appendChild(makeChatButton('Không phải các mục trên', 'kind-switch menu-suggestion-none', () => {
    appendChat('Home&Clinic',
      'Anh/chị hỏi lại giúp tôi kèm tên chức năng gần nhất, thao tác cần làm và màn hình đang ở. Tôi sẽ đối chiếu lại bản đồ đã xác minh, không chọn bừa.',
      { status: 'ambiguous', kind: 'guide', typewriter: true, question: action.question || '' });
    $('chat-input')?.focus();
  }));
  p.appendChild(box);
  return true;
}
function replyContextResult(question, replyTo) {
  if (!replyTo?.menuPath?.length) return null;
  // Tin đã trích trong phiên Admin không mở lại đường menu đó khi phiên
  // đã khóa.
  if (!adminUnlocked() && (replyTo.admin || lockedMenuPath(replyTo.menuPath))) return null;
  if (!/(khong thay|menu nay|chuc nang nay|o dau|chi duong|highlight|mo lai|nam o)/.test(noAccent(question))) return null;
  const title = replyTo.title || replyTo.menuPath.at(-1);
  const text = [`Menu anh/chị đang nói là ${title}.`,
    ...numberedSteps(menuLevelSteps(replyTo.menuPath)),
    'Bấm nút điều hướng bên dưới để xem từng cấp menu. Nếu vẫn không thấy menu, kiểm tra quyền chức năng của tài khoản.'].join('\n');
  return {
    status: 'answered', kind: 'guide', question, title,
    menuPath: replyTo.menuPath, route: replyTo.route, hasSteps: true, text,
  };
}

// ---- Học kiến thức Admin qua chat (1.9.9) ----
// Chỉ phiên Admin đang mở. Câu hỏi được ghi Sheet ngay (hoặc hàng chờ
// trên máy nếu relay chưa sẵn sàng), hướng dẫn chỉ ghi sau khi Admin xem
// bản phân tích bước và bấm Gửi xác nhận. Duyệt học vẫn Chưa duyệt.
let adminLearnFlow = null;
let adminLearnExpiredPending = false;
function parseAdminGuideSteps(input) {
  const rawLines = String(input ?? '').replace(/\r\n?/g, '\n').split('\n')
    .map((line) => line.trim()).filter(Boolean);
  const fragments = [];
  for (const line of rawLines) {
    const withoutMarker = line
      .replace(/^(?:[-*•+]|\d+\s*[.)]|bước\s*\d+\s*[.:)-]?)\s*/i, '')
      .trim();
    if (!withoutMarker) continue;
    // Tách câu và mệnh lệnh nối bằng “rồi/sau đó” trên máy, giữ nguyên
    // ý/nút/menu Admin đã nhập; không dùng AI, không tự thêm thao tác.
    const sentences = withoutMarker.split(/(?<=[.!?])\s+(?=[A-ZÀ-ỸĐ0-9])|;\s*/)
      .flatMap((part) => part.split(/\s+(?:rồi|sau đó)\s+/i));
    for (const sentence of sentences) {
      const cleanSentence = sentence.trim().replace(/^(?:sau đó|rồi)\s+/i, '')
        .replace(/^[.!?;,\s]+|[.!?;,\s]+$/g, '');
      if (cleanSentence) fragments.push(cleanSentence);
    }
  }
  const steps = fragments.slice(0, 30).map((fragment) => {
    const text = fragment.charAt(0).toLocaleUpperCase('vi-VN') + fragment.slice(1);
    return /[.!?]$/.test(text) ? text : `${text}.`;
  });
  return steps.map((step, index) => `Bước ${index + 1}. ${step}`).join('\n');
}
function newKnowledgeRecordId() {
  const random = globalThis.crypto?.randomUUID
    ? globalThis.crypto.randomUUID().replace(/-/g, '').slice(0, 20)
    : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
  return `learn-${random}`;
}
function adminLearnExpired() {
  adminLearnFlow = null;
  appendChat('Home&Clinic',
    'Phiên Admin đã hết hạn nên luồng học đã dừng và chưa gửi thêm dữ liệu. Bạn mở lại Admin rồi gõ “học” để bắt đầu lại.',
    { noActions: true });
}
async function queueAndSendKnowledge(flow, guide, status, stage) {
  const queue = globalThis.HisUnanswered;
  if (!queue?.enqueueKnowledge || !queue?.autoSendKnowledge) {
    return { ok: false, reason: 'queue-unavailable' };
  }
  const queued = await queue.enqueueKnowledge({
    id: flow.id, question: flow.question, guide, status, stage,
    createdAt: flow.createdAt,
    accountName: lastHeaderIdentity?.loginName || '',
  });
  if (!queued.ok) return queued;
  flow.createdAt = queued.record.createdAt;
  const sent = await queue.autoSendKnowledge();
  return { ...sent, queued: true, record: queued.record };
}
async function handleAdminLearnMessage(q, rawQuestion) {
  const qNorm = noAccent(q);
  if (adminLearnExpiredPending && !adminLearnFlow) {
    adminLearnExpiredPending = false;
    if (qNorm !== 'hoc') {
      appendChat('Home&Clinic',
        'Phiên Admin đã hết hạn nên luồng học đã dừng và chưa gửi thêm dữ liệu. Bạn mở lại Admin rồi gõ “học” để bắt đầu lại.',
        { noActions: true });
      return true;
    }
  }
  if (!adminLearnFlow && qNorm !== 'hoc') return false;
  if (!adminUnlocked()) {
    if (adminLearnFlow) adminLearnExpired();
    else appendChat('Home&Clinic',
      'Chức năng dạy kiến thức chỉ dùng ở chế độ Admin. Bạn mở Admin Authenticator trước nhé.',
      { noActions: true });
    return true;
  }
  if (!adminLearnFlow) {
    adminLearnFlow = { stage: 'question', id: newKnowledgeRecordId(), question: '', guide: '' };
    appendChat('Home&Clinic', 'Vui lòng nhập câu hỏi vào kho kiến thức', { noActions: true });
    return true;
  }
  const flow = adminLearnFlow;
  if (flow.stage === 'question') {
    const question = clean(rawQuestion || q);
    if (!question || question.length > 500) {
      appendChat('Home&Clinic',
        'Câu hỏi cần ngắn gọn, tối đa 500 ký tự. Vui lòng nhập lại câu hỏi vào kho kiến thức',
        { noActions: true });
      return true;
    }
    if (assessSensitive(question).blocked) {
      appendChat('Home&Clinic',
        'Câu hỏi có dấu hiệu dữ liệu bệnh nhân hoặc bí mật nên chưa ghi nhận. Bạn sửa lại, bỏ thông tin định danh/bí mật rồi gửi lại.',
        { noActions: true });
      return true;
    }
    flow.question = question;
    const result = await queueAndSendKnowledge(flow, '', 'Đang xử lý', 'question');
    if (!adminUnlocked()) { adminLearnExpired(); return true; }
    if (!result.queued) {
      flow.question = '';
      appendChat('Home&Clinic', result.reason === 'full'
        ? 'Hàng chờ kiến thức trên máy đã đầy nên chưa ghi nhận câu hỏi. Admin xử lý bớt hàng chờ rồi nhập lại.'
        : 'Chưa ghi nhận được câu hỏi trên máy. Vui lòng nhập lại câu hỏi vào kho kiến thức',
      { noActions: true });
      return true;
    }
    flow.stage = 'guide';
    appendChat('Home&Clinic', result.ok
      ? `Đã đưa câu hỏi vào Sheet (mã ${flow.id}). Vui lòng nhập hướng dẫn trả lời vào kho kiến thức`
      : `Đã ghi nhận câu hỏi trên máy (mã ${flow.id}), hệ thống sẽ tự gửi vào Sheet khi relay sẵn sàng. Vui lòng nhập hướng dẫn trả lời vào kho kiến thức`,
    { noActions: true });
    return true;
  }
  if (flow.stage === 'guide') {
    const guide = String(rawQuestion || q).trim();
    if (!guide || guide.length > 5000) {
      appendChat('Home&Clinic',
        'Hướng dẫn cần có nội dung, tối đa 5.000 ký tự. Vui lòng nhập lại hướng dẫn trả lời vào kho kiến thức',
        { noActions: true });
      return true;
    }
    if (assessSensitive(guide).blocked) {
      appendChat('Home&Clinic',
        'Hướng dẫn có dấu hiệu dữ liệu bệnh nhân hoặc bí mật nên chưa ghi nhận. Bạn sửa lại, bỏ thông tin định danh/bí mật rồi gửi lại.',
        { noActions: true });
      return true;
    }
    flow.guide = parseAdminGuideSteps(guide);
    if (!flow.guide) {
      appendChat('Home&Clinic', 'Vui lòng nhập hướng dẫn trả lời vào kho kiến thức', { noActions: true });
      return true;
    }
    flow.stage = 'preview';
    appendChat('Home&Clinic',
      `Câu hỏi: ${flow.question}\nHướng dẫn đã phân tích:\n${flow.guide}\nAdmin kiểm tra rồi bấm Gửi xác nhận để nhập vào Sheet, Sửa lại để nhập hướng dẫn khác, hoặc Hủy.`,
      { learnChoices: true, noTypewriter: true });
    return true;
  }
  appendChat('Home&Clinic',
    'Admin bấm Gửi xác nhận để nhập hướng dẫn vào Sheet, Sửa lại để nhập hướng dẫn khác, hoặc Hủy.',
    { learnChoices: true, noTypewriter: true });
  return true;
}
async function confirmAdminLearnGuide() {
  const flow = adminLearnFlow;
  if (!flow || flow.stage !== 'preview') return;
  if (!adminUnlocked()) { adminLearnExpired(); return; }
  const result = await queueAndSendKnowledge(
    flow, flow.guide, 'Đã bổ sung hướng dẫn', 'guide');
  if (!adminUnlocked()) { adminLearnExpired(); return; }
  if (!result.queued) {
    appendChat('Home&Clinic',
      'Chưa ghi nhận được hướng dẫn trên máy. Admin bấm Gửi xác nhận để thử lại.',
      { learnChoices: true, noTypewriter: true });
    return;
  }
  adminLearnFlow = null;
  appendChat('Home&Clinic', result.ok
    ? `Đã nhập hướng dẫn vào Sheet (mã ${flow.id}), trạng thái Đã bổ sung hướng dẫn và Duyệt học vẫn Chưa duyệt. Admin vào Sheet duyệt kiến thức để bot vận dụng lần sau.`
    : `Đã ghi nhận hướng dẫn trên máy (mã ${flow.id}), hệ thống sẽ tự gửi vào Sheet khi relay sẵn sàng. Sau khi gửi, Admin vào Sheet duyệt kiến thức để bot vận dụng lần sau.`,
  { noActions: true });
}
function editAdminLearnGuide() {
  const flow = adminLearnFlow;
  if (!flow || flow.stage !== 'preview') return;
  if (!adminUnlocked()) { adminLearnExpired(); return; }
  flow.stage = 'guide';
  flow.guide = '';
  appendChat('Home&Clinic', 'Vui lòng nhập hướng dẫn trả lời vào kho kiến thức', { noActions: true });
}
async function cancelAdminLearnFlow() {
  const flow = adminLearnFlow;
  if (!flow) return;
  if (!adminUnlocked()) { adminLearnExpired(); return; }
  adminLearnFlow = null;
  const queue = globalThis.HisUnanswered;
  const removed = queue?.removeKnowledgeIfUnsent
    ? await queue.removeKnowledgeIfUnsent(flow.id) : { ok: false };
  if (removed.ok && removed.removed) {
    appendChat('Home&Clinic', 'Đã hủy luồng học. Câu hỏi chưa gửi nên không tạo dòng trong Sheet.',
      { noActions: true });
    return;
  }
  if (!flow.question) {
    appendChat('Home&Clinic', 'Đã hủy luồng học.', { noActions: true });
    return;
  }
  const result = await queueAndSendKnowledge(flow, '', 'Không xử lý', 'cancel');
  appendChat('Home&Clinic', result.ok
    ? `Đã hủy luồng học và cập nhật dòng ${flow.id} trong Sheet thành Không xử lý; dòng câu hỏi không bị xóa.`
    : `Đã hủy luồng học. Hệ thống sẽ tự cập nhật dòng ${flow.id} thành Không xử lý khi relay sẵn sàng; dòng câu hỏi không bị xóa.`,
  { noActions: true });
}

function appendChat(who, text, action) {
  if (who !== 'Bạn' && text) text = scrubAnswerText(text) || 'Chưa có hướng dẫn cho câu này.';
  const log = $('chat-log');
  const p = document.createElement('p');
  p.className = who === 'Bạn' ? 'chat-msg user' : 'chat-msg';
  // screenNote chỉ hiển thị (xem currentScreenNote): không vào text/tin
  // đã đăng ký nên không lọt ra ngoài. Đáp án lỗi đã có nhãn màn hình
  // riêng trong tiền tố lỗi nên không gắn thêm.
  const screenNote = who !== 'Bạn' && action?.menuPath?.length && action.kind !== 'error'
    ? (action.screenNote ?? currentScreenNote()) : '';
  const screenHtml = screenNote ? `<span class="screen-note">${escapeHtml(screenNote)}</span>` : '';
  const fullBodyHtml = action && action.html && action.html.includes('ans-title') ? action.html
    : (who === 'Bạn' ? escapeHtml(text) : richText(text));
  const plain = who !== 'Bạn' ? typewriterPlainText(text, action) : '';
  // Đáp án trong một lượt hỏi (chatOutputBuffer) và đáp án bấm nhánh/gợi
  // ý menu/popup có typewriter:true mới chạy chữ. Thông báo hệ thống,
  // thẻ Authenticator và noActions hiện ngay như cũ.
  const typewriterEligible = who !== 'Bạn' && Boolean(plain)
    && !action?.noActions && !action?.noTypewriter
    && Boolean(chatOutputBuffer || action?.typewriter);
  const kindLabelHtml = typewriterEligible && action?.kind && !action.genericGuide
    ? `<span class="kind-label">${action.kind === 'error' ? 'Xử lý lỗi' : 'Hướng dẫn thao tác'}</span>` : '';
  const prefixHtml = `${kindLabelHtml}<b>${escapeHtml(who)}:</b> ${screenHtml}`;
  p.innerHTML = typewriterEligible
    ? `${prefixHtml}<span class="chat-body" aria-hidden="true"><span class="typewriter-cursor" aria-hidden="true">▍</span></span>`
    : `${prefixHtml}${fullBodyHtml}`;
  const msg = registerChatMessage(who, text, action);
  if (action?.replyQuote) {
    const quote = document.createElement('span');
    quote.className = 'reply-quote-text';
    quote.textContent = `Trả lời: “${chatSnippet(action.replyQuote)}”`;
    p.prepend(quote);
  }
  if (!typewriterEligible && who !== 'Bạn' && action?.kind && !action.genericGuide) {
    const label = document.createElement('span');
    label.className = 'kind-label';
    label.textContent = action.kind === 'error' ? 'Xử lý lỗi' : 'Hướng dẫn thao tác';
    p.prepend(label);
  }
  // Mọi nút kèm đáp án (Highlight/Tự mở, nhánh/lựa chọn/gợi ý và đúng 2
  // biểu tượng Reply/Sao chép) chỉ dựng khi chạy chữ xong.
  const renderExtras = () => {
  const makeSupportChip = () => {
    const support = document.createElement('button');
    support.type = 'button'; support.className = 'read-error-hint support-admin-hint';
    support.textContent = 'Nhờ admin hỗ trợ';
    support.setAttribute('aria-label', 'Nhờ admin hỗ trợ xử lý lỗi này');
    support.addEventListener('click', async () => {
      support.disabled = true;
      const flow = { question: action.question || activeChatQuestion || '',
        menu: Array.isArray(action.menuPath) ? action.menuPath.join(' > ') : '',
        msgCode: action.msgCode || action.msg?.code || '' };
      await submitSupportRequest(flow);
    });
    return support;
  };
  if (action?.ambiguous) {
    [['Cách thao tác', 'guide'], ['Đang gặp lỗi', 'error']].forEach(([text2, kind]) => {
      const b2 = document.createElement('button');
      b2.type = 'button'; b2.className = 'kind-choice'; b2.textContent = text2;
      b2.addEventListener('click', () => askChatbot(action.question, { forcedKind: kind, skipUser: true }));
      p.appendChild(b2);
    });
  }
  if (action && Array.isArray(action.menuPath) && action.menuPath.length) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'primary nav-action';
    button.style.display = 'block';
    button.style.marginTop = '8px';
    button.textContent = navButtonText();
    const status = document.createElement('span');
    status.className = 'nav-status';
    status.setAttribute('aria-live', 'polite');
    const progress = document.createElement('span');
    progress.className = 'nav-progress';
    progress.hidden = true;
    const ui = { button, status, progress, navId: `nav-${++navSequence}` };
    button.addEventListener('click', () => runNavAction(action, ui));
    p.append(button, progress, status);
  }
  if (action && Array.isArray(action.completedPath) && action.completedPath.length) {
    const progress = document.createElement('span');
    progress.className = 'nav-progress';
    p.appendChild(progress);
    renderNavProgress({ progress }, action.completedPath, action.completedPath.length, 'done');
  }
  if (who !== 'Bạn' && action?.learnChoices) {
    const box = document.createElement('div'); box.className = 'branch-choices learn-choices';
    const choices = [
      ['Gửi xác nhận', confirmAdminLearnGuide],
      ['Sửa lại', editAdminLearnGuide],
      ['Hủy', cancelAdminLearnFlow],
    ];
    const buttons = choices.map(([label, handler]) => makeChatButton(
      label, 'kind-switch branch-choice learn-choice', async () => {
        buttons.forEach((button) => { button.disabled = true; });
        await handler();
      }));
    box.append(...buttons);
    p.appendChild(box);
  }
  if (who !== 'Bạn' && Array.isArray(action?.branches) && action.branches.length) {
    const box = document.createElement('div'); box.className = 'branch-choices';
    if (action.branchHead !== '') {
      const head = document.createElement('span'); head.className = 'branch-choices-head';
      head.textContent = action.branchHead || 'Cần bước riêng theo đối tượng?';
      box.appendChild(head);
    }
    action.branches.forEach((branch) => {
      box.appendChild(makeChatButton(branch.label, 'kind-switch branch-choice',
        () => showIntentBranch(branch)));
    });
    p.appendChild(box);
  }
  // Một danh sách cho một lượt: có gợi ý menu thật thì bỏ clarify tiêu
  // đề kho cũ của cùng lượt để không rối và không trùng.
  const hasMenuSuggestions = who !== 'Bạn' && renderMenuSuggestions(p, action);
  if (!hasMenuSuggestions && who !== 'Bạn' && Array.isArray(action?.clarify) && action.clarify.length) {
    action.clarify.forEach((title) => {
      const b = document.createElement('button'); b.type='button'; b.className='kind-switch'; b.textContent = title;
      b.addEventListener('click', () => askChatbot(`Hướng dẫn ${title}`));
      p.appendChild(b);
    });
  }
  if (who !== 'Bạn' && action?.kind && action.question && !action.wrongAnswerPrompt && !action.genericGuide) {
    const sw = document.createElement('button');
    sw.type = 'button'; sw.className = 'kind-switch';
    sw.textContent = action.kind === 'error' ? 'Không phải, tôi cần cách thao tác' : 'Không phải, tôi đang gặp lỗi';
    sw.addEventListener('click', () => {
      sw.disabled = true;
      void recordFeedback({ type:'wrong-answer', question: action.question, kind: action.kind, menuPath: action.menuPath });
      // 1.9.24: không hỏi lại đúng câu cũ (sẽ khớp lại ý định vừa trả
      // sai thành vòng lặp). Loại trừ ý định đó, chuyển sang hỏi lỗi
      // cụ thể; người dùng mô tả xong mới tìm hướng dẫn xử lý lỗi.
      if (action.intent?.id) excludedIntentIds.add(action.intent.id);
      if (action.kind === 'error') {
        askChatbot(action.question, { forcedKind: 'guide', skipUser: true });
        return;
      }
      wrongAnswerFlow = { question: action.question, menuPath: action.menuPath || [] };
      appendChat('Home&Clinic',
        'Xin lỗi, câu trả lời vừa rồi chưa đúng. Bạn đang gặp lỗi gì? Gõ ngắn gọn nội dung thông báo lỗi (che thông tin bệnh nhân), hoặc bấm “Đọc lỗi màn hình” nếu popup lỗi đang hiện. Tôi đã ghi nhận câu trả lời sai để gửi Admin.',
        { status: 'answered', kind: 'error', question: action.question,
          menuPath: action.menuPath, wrongAnswerPrompt: true, noTypewriter: true });
    });
    // 1.9.24: chip Nhờ admin hỗ trợ hiện luôn cạnh chip báo sai,
    // cùng một hàng, không chờ bấm chip lỗi mới hiện.
    const switchRow = document.createElement('div'); switchRow.className = 'error-chip-row';
    switchRow.append(sw, makeSupportChip());
    p.appendChild(switchRow);
  }
  // 1.9.8: dưới câu trả lời đầu tiên của bot chỉ một gợi ý nhỏ đọc
  // lỗi; chưa bấm thì không đọc màn hình, không bong bóng lỗi.
  // 1.9.10: không xử lý được thì CHỈ chip Nhờ admin hỗ trợ, không kèm
  // Đọc lỗi màn hình; chip đọc lỗi chỉ ở đáp án đầu. Chip nhờ Admin chỉ hiện khi bot không xử lý được (miss/lỗi
  // chưa có hướng dẫn), không hiện ở đáp án thành công.
  const cannotHandle = who !== 'Bạn' && action?.kind
    && (action.status === 'miss' || action.status === 'error');
  if (who !== 'Bạn' && action?.kind && !action.genericGuide && (!readErrorHintShown || cannotHandle || action.wrongAnswerPrompt)) {
    const row = document.createElement('div'); row.className = 'error-chip-row';
    const hint = document.createElement('button');
    hint.type = 'button'; hint.className = 'read-error-hint';
    hint.textContent = 'Đọc lỗi màn hình';
    hint.setAttribute('aria-label', 'Đọc popup lỗi đang hiện trên màn hình Home&Clinic');
    hint.addEventListener('click', () => { void readErrorScreen(); });
    if (!cannotHandle || action.wrongAnswerPrompt) row.appendChild(hint);
    if ((cannotHandle || action.wrongAnswerPrompt)
        && (action.wrongAnswerPrompt || !action.question)) {
      row.appendChild(makeSupportChip());
    }
    p.appendChild(row);
    // 1.9.11: ghi chú popup chỉ đi cùng chip Đọc lỗi màn hình. Đáp án
    // đầu đã miss thì chỉ chip Nhờ admin, không ghi chú thừa và không
    // tiêu mất lượt gợi ý đọc lỗi của đáp án thường sau đó.
    if (!cannotHandle && !action.wrongAnswerPrompt && !readErrorHintShown) {
      readErrorHintShown = true;
      const note = document.createElement('span');
      note.className = 'read-error-note';
      note.textContent = 'Bấm vào nếu màn hình hiện popup thông báo lỗi. Chatbot tự đọc lỗi popup và tìm hướng dẫn xử lý trong kho kiến thức đã có; nếu chưa có sẽ ghi nhận lỗi để gửi Admin.';
      p.appendChild(note);
    }
  }
  renderChatActions(p, msg);
  };
  const typewriterState = typewriterEligible
    ? prepareChatTypewriter(p, plain, prefixHtml, fullBodyHtml, renderExtras,
      mascotOutcomeForAction(action))
    : null;
  if (!typewriterState) renderExtras();
  if (who !== 'Bạn' && chatOutputBuffer) { chatOutputBuffer.push(p); return p; }
  log.appendChild(p);
  log.scrollTop = log.scrollHeight;
  if (typewriterState) scheduleChatTypewriter(typewriterState);
  return p;
}


async function submitSupportRequest(flow) {
  let recorded = null;
  try { recorded = await globalThis.HisUnanswered?.recordSupport?.(
    { question: flow.question, menu: flow.menu, msgCode: flow.msgCode, accountName: lastHeaderIdentity?.loginName || '' }); } catch (error) { recorded = null; }
  if (!recorded?.recorded) {
    appendChat('Home&Clinic', 'Tôi chưa ghi nhận được yêu cầu (nội dung có thể chứa dữ liệu nhạy cảm hoặc hàng chờ đã đầy). Bạn thử lại hoặc liên hệ Admin trực tiếp nhé.',
      { status: 'answered', kind: 'guide' });
    return;
  }
  let sent = false;
  try { sent = (await globalThis.HisUnanswered?.autoSendSupport?.())?.ok === true; } catch (error) { sent = false; }
  appendChat('Home&Clinic', sent
    ? 'Đã gửi yêu cầu hỗ trợ cho Admin. Admin sẽ vào xử lý cho bạn.'
    : 'Đã ghi nhận yêu cầu hỗ trợ. Hệ thống sẽ tự gửi Admin ngay khi kênh gửi sẵn sàng.',
    { status: 'answered', kind: 'guide' });
}

async function recordFeedback(item) {
  try {
    // 1.9.4 P0-007: kho góp ý cũ hisFeedback không còn là đường vòng.
    // Chỉ trường trong allowlist, câu qua cổng nhạy cảm dùng chung trước
    // khi ghi; bí mật không lưu, nghi nhạy cảm chỉ giữ bản đã che + cờ.
    // Dữ liệu cũ trong storage không bị xóa/ghi lại tại đây.
    const assessed = assessSensitive(item?.question || '');
    if (assessed.secret || !assessed.text) return;
    const data = await chrome.storage.local.get('hisFeedback');
    const list = Array.isArray(data.hisFeedback) ? [...data.hisFeedback] : [];
    let version = '';
    try { version = chrome.runtime.getManifest().version || ''; } catch (error) { /* ngoài extension */ }
    list.push({
      type: item?.type === 'wrong-answer' ? 'wrong-answer' : 'other',
      question: assessed.text.slice(0, 500),
      kind: item?.kind === 'error' ? 'error' : 'guide',
      suspect: assessed.suspect,
      at: new Date().toISOString(), version,
    });
    await chrome.storage.local.set({ hisFeedback: list.slice(-500) });
    // 1.9.14: phản hồi thật vào hàng chờ riêng rồi tự gửi relay công khai
    // (💬 Phản hồi), không cần Admin/cấu hình. Nghi nhạy cảm chỉ ở máy.
    const queue = globalThis.HisUnanswered;
    const built = queue?.buildFeedback?.({
      type: 'wrong', question: assessed.text,
      comment: item?.kind === 'error'
        ? 'Người dùng báo đáp án chưa đúng loại: cần hướng dẫn xử lý lỗi.'
        : 'Người dùng báo đáp án chưa đúng loại: cần hướng dẫn thao tác.',
      relatedMenu: Array.isArray(item?.menuPath) ? item.menuPath : '',
      accountName: lastHeaderIdentity?.loginName || '',
    });
    if (built?.ok && queue?.enqueueFeedback) {
      const queued = await queue.enqueueFeedback(built.record);
      if (queued?.ok && built.record.status === 'pending') {
        void queue.autoSendFeedback?.().catch(() => {});
      }
    }
  } catch (error) { /* lưu góp ý là phụ, không chặn chat */ }
}
// Xuất góp ý cũ: che lại từng bản ghi (kể cả bản nguyên văn trước 1.9.4),
// bỏ trường lạ; không sửa/xóa storage gốc. Hòa giải vòng 3: metadata
// cũng qua allowlist chặt (bản ghi chế có thể giấu dữ liệu nhạy cảm
// trong type/at/version), và câu bị cổng nhạy cảm chặn thì ẩn TOÀN BỘ
// trong bản xuất — bản đã che từng phần vẫn có thể còn phần nghi mà
// regex không bắt. Chỉ đổi bản xuất; chính sách lưu góp ý mới giữ nguyên.
function legacyFeedbackAt(value) {
  if (typeof value !== 'string') return '';
  const m = value.match(/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?(Z|[+-]\d{2}:?\d{2}))?$/);
  if (!m) return '';
  const [year, month, day] = [Number(m[1]), Number(m[2]), Number(m[3])];
  // Date.parse tự cuộn 30/02 sang tháng 3 nên kiểm lịch thật tại đây.
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  if (month < 1 || month > 12 || day < 1 || day > daysInMonth) return '';
  if (m[4] !== undefined
    && (Number(m[4]) > 23 || Number(m[5]) > 59 || Number(m[6] || 0) > 59)) return '';
  const offset = m[8] && m[8] !== 'Z' ? m[8].match(/^[+-](\d{2}):?(\d{2})$/) : null;
  if (offset && (Number(offset[1]) > 14 || Number(offset[2]) > 59)) return '';
  const time = Date.parse(m[4] === undefined ? `${value}T00:00:00.000Z` : value);
  // Cùng biên hợp lý với relay: góp ý của addon không thể trước 2020
  // (ISO hợp lệ mang ngày sinh cũng bị loại) hay xa hơn 7 ngày tới.
  if (!Number.isFinite(time) || time < Date.UTC(2020, 0, 1)
    || time > Date.now() + 7 * 24 * 3600 * 1000) return '';
  return m[4] === undefined ? value : new Date(time).toISOString();
}
function scrubLegacyFeedback(list) {
  return (Array.isArray(list) ? list : []).map((item) => {
    const assessed = assessSensitive(typeof item?.question === 'string' ? item.question : '');
    return {
      // Đúng enum recordFeedback từng ghi; loại lạ thành 'unknown'.
      type: ['wrong-answer', 'other'].includes(item?.type) ? item.type : 'unknown',
      question: assessed.blocked
        ? '[đã ẩn toàn bộ: nghi dữ liệu nhạy cảm]'
        : assessed.text.slice(0, 500),
      kind: item?.kind === 'error' ? 'error' : 'guide',
      suspect: item?.suspect === true || assessed.blocked,
      at: legacyFeedbackAt(item?.at),
      // Chỉ semver của addon, có hoặc không hậu tố -test.
      version: typeof item?.version === 'string'
        && /^(?:0|[1-9]\d{0,2})\.(?:0|[1-9]\d{0,2})\.(?:0|[1-9]\d{0,2})(?:-test)?$/.test(item.version)
        ? item.version : '',
    };
  });
}
// Nhận diện màn hình Home&Clinic đang mở theo route + bản đồ menu.
let hisCurrentScreen = null;
function matchMenuByRoute(route) {
  return recognizeHisRoute(route).entry;
}
// 0.5.1-test: nhận diện màn hình theo bản đồ menu thật Home&Clinic
// (docs/BAN-DO-MENU-HOME-CLINIC.md) + Trang chủ /home. Route trùng ở
// BookMark và menu chính thì lấy đường menu chính (không BookMark).
const SCREEN_ONLY_ENTRIES = [
  { title: 'Trang chủ', menuPath: ['Trang chủ'], route: '/home', screenOnly: true },
];
function screenMenuEntries() {
  return [...MENU_MAP_ENTRIES, ...SCREEN_ONLY_ENTRIES];
}
function routeSegments(route) {
  return String(route || '').split(/[?#]/)[0].split('/').filter(Boolean);
}
function routeQueryParams(route) {
  const query = String(route || '').split('?')[1]?.split('#')[0] || '';
  const params = new Map();
  for (const pair of query.split('&')) {
    if (!pair) continue;
    const eq = pair.indexOf('=');
    const key = eq < 0 ? pair : pair.slice(0, eq);
    const value = eq < 0 ? '' : pair.slice(eq + 1);
    try { params.set(decodeURIComponent(key), decodeURIComponent(value)); }
    catch { params.set(key, value); }
  }
  return params;
}
function bestMenuMatches(route, entries) {
  const segments = routeSegments(route);
  if (!segments.length) return { depth: 0, entries: [] };
  const params = routeQueryParams(route);
  let best = { depth: 0, entries: [] };
  for (const entry of entries || []) {
    const leaf = routeSegments(entry.route);
    if (!leaf.length || leaf.length > segments.length) continue;
    // Khớp tiền tố từ đầu route; đoạn sau lá là màn hình con nên vẫn
    // nhận đúng lá. :id (định danh đã che) không khớp đoạn có tên.
    if (!leaf.every((segment, i) => segment === segments[i])) continue;
    // 0.7.0-test: route thật Home&Clinic phân biệt màn hình bằng query
    // (?loai=dichvukham/cls/thukhac/thuocvattu, ?type=1/2 báo cáo/mẫu,
    // ?maNhom=DONVITINH_TVT) nên lá có query chỉ khớp khi query trùng.
    const leafParams = [...routeQueryParams(entry.route).entries()];
    if (!leafParams.every(([key, value]) => params.get(key) === value)) continue;
    const depth = leaf.length * 10 + leafParams.length;
    if (depth > best.depth) best = { depth, entries: [entry] };
    else if (depth === best.depth) best.entries.push(entry);
  }
  return best;
}
function canonicalScreenEntry(entries) {
  if (!entries?.length) return null;
  const sorted = [...entries].sort((a, b) =>
    Number(a.menuPath?.[0] === 'BookMark') - Number(b.menuPath?.[0] === 'BookMark')
    || (b.menuPath?.length || 0) - (a.menuPath?.length || 0));
  return sorted[0];
}
function menuMatchesLabel(matches) {
  const entry = canonicalScreenEntry(matches?.entries);
  return entry ? `Bạn đang ở chức năng ${entry.title}.` : '';
}
function errorMenuLabel(route) {
  if (!routeSegments(route).length) return '';
  return menuMatchesLabel(bestMenuMatches(route, screenMenuEntries()))
    || 'Chưa xác định được menu từ đường dẫn hiện tại.';
}
function errorMenuEntry(route) {
  return canonicalScreenEntry(bestMenuMatches(route, screenMenuEntries()).entries);
}
function recognizeHisRoute(route, navLabels) {
  const clean = '/' + routeSegments(route).join('/');
  if (clean === '/' || clean === '/home') {
    return { entry: SCREEN_ONLY_ENTRIES[0], system: false, matchedBy: 'route', section: '' };
  }
  const entry = errorMenuEntry(route);
  if (entry) return { entry, system: false, matchedBy: 'route', section: '' };
  // Nhãn menu cấp 1 đang chọn (content script lọc theo bản đồ thật)
  // chỉ dùng khi route chưa khớp lá nào, không đoán chức năng con.
  const top = navLabels?.topMenu
    && MENU_MAP_ENTRIES.find((e) => e.menuPath?.length === 1 && e.title === navLabels.topMenu);
  if (top) return { entry: top, system: false, matchedBy: 'labels', section: '' };
  return { entry: null, system: false, matchedBy: '' };
}
function screenDisplayName(screen) {
  return screen?.entry?.title
    ? screen.entry.title + (screen.section ? ` • ${screen.section}` : '') : '';
}
let lastNavDiagnosticCopy = '';
// Chép chẩn đoán menu đã lọc (chỉ phiên Admin): lấy chẩn đoán mới nhất
// từ tab Home&Clinic trước khi chép để đúng lần Highlight/Tự mở vừa fail.
async function copyNavDiagnostic() {
  if (!adminUnlocked()) return false;
  try { await detectHisScreen(); } catch (error) { /* dùng bản đã có */ }
  if (!lastNavDiagnosticCopy) return false;
  try {
    await navigator.clipboard.writeText(lastNavDiagnosticCopy);
    return true;
  } catch (error) { return false; }
}
function renderScreenDiagnostic(screen) {
  const moduleEl = document.getElementById('screen-module');
  const urlEl = document.getElementById('screen-url');
  if (moduleEl) moduleEl.innerHTML = screen?.entry
    ? `<b>Chức năng:</b> ${escapeHtml(screen.entry.title)}<br><b>Menu:</b> ${escapeHtml(screen.entry.menuPath.join(' → '))}`
    : `<b>Chức năng:</b> ${screen?.system ? 'màn hình hệ thống' : 'chưa nhận diện'}`;
  const matched = { route: 'khớp route', tab: 'khớp tab', labels: 'khớp nhãn điều hướng',
    'route-branch': 'khớp nhánh route + nhãn' }[screen?.matchedBy]
    || (screen?.system ? 'màn hình hệ thống' : 'chưa khớp');
  let html = `<b>Route an toàn:</b> ${escapeHtml(screen?.route || '—')} • ${matched} • <b>Menu đang chọn:</b> ${escapeHtml(screen?.navLabels?.topMenu || '—')} • <b>Tab đang chọn:</b> ${escapeHtml(screen?.navLabels?.tab || '—')}`;
  // Chan doan ky thuat chi trong phien Admin (muc nay von an voi nguoi
  // thuong, va khong ghi noi dung ky thuat vao DOM khi chua mo Admin):
  // route da che dinh danh o tren, so ung vien tung cap lan dieu huong
  // gan nhat, nhan menu vung dieu huong content script da loc. Khong
  // than trang/bang/gia tri o/ho so, khong gui AI, khong luu storage.
  if (adminUnlocked() && screen?.diagnostic) {
    const last = screen.diagnostic.lastNav;
    const steps = Array.isArray(last?.steps) ? last.steps.filter(Boolean) : [];
    html += `<br><b>Điều hướng gần nhất:</b> ${last
      ? `${escapeHtml(last.mode || '—')} • ${escapeHtml((last.path || []).join(' → '))} • ${escapeHtml(last.outcome || 'đang chạy')}`
        + (steps.length ? ` • ứng viên: ${steps.map((x) => `cấp ${Number(x.index) + 1} “${escapeHtml(x.label || '')}”=${Number(x.candidates) || 0}${x.container ? '' : ' (không container)'}`).join('; ')}` : '')
        + (last.overflow ? ` • menu ⋮: ${escapeHtml(last.overflow)}` : '')
      : 'chưa có lần điều hướng nào trong tab này'}`;
    const labels = Array.isArray(screen.diagnostic.navMenuLabels)
      ? screen.diagnostic.navMenuLabels.slice(0, 80) : [];
    html += `<br><b>Nhãn menu vùng điều hướng (${labels.length}):</b> ${labels.map(escapeHtml).join(' · ') || '—'}`;
    const top = screen.diagnostic.topMenu;
    if (top) {
      html += `<br><b>Chẩn đoán menu cấp 1:</b> ${escapeHtml(top.wantedLabel || '—')}`
        + ` • ứng viên ${Number(top.candidateCount) || 0}, đạt ${Number(top.acceptedCount) || 0}`
        + ` • nhãn cùng dải trên: ${(top.topLabels || []).map(escapeHtml).join(' · ') || '—'}`;
      // Chỉ dữ liệu chẩn đoán đã lọc từ content script: nhãn cấp 1,
      // tag/class đã lọc, rect, lý do loại, version. Không route/nội dung.
      lastNavDiagnosticCopy = JSON.stringify({
        contentScriptVersion: top.contentScriptVersion || '',
        wantedLabel: top.wantedLabel || '', topLabels: top.topLabels || [],
        candidateCount: top.candidateCount || 0, acceptedCount: top.acceptedCount || 0,
        candidates: top.candidates || [],
        lastNav: last ? { mode: last.mode || '', path: last.path || [],
          outcome: last.outcome || '', steps: steps, overflow: last.overflow || '' } : null,
      }, null, 2);
    } else lastNavDiagnosticCopy = '';
  } else lastNavDiagnosticCopy = '';
  const copyButton = document.getElementById('btn-copy-nav-diagnostic');
  if (copyButton) copyButton.hidden = !(adminUnlocked() && lastNavDiagnosticCopy);
  if (urlEl) urlEl.innerHTML = html;
}
// Mặc định content script chỉ trả route sạch/module. Đếm cấu trúc chỉ
// khi structure:true (nút Phân tích màn hình), đếm trạng thái bệnh nhân
// chỉ khi status:true (câu hỏi trạng thái rõ ràng).
async function detectHisScreen(options = {}) {
  try {
    const tab = await findHisTab();
    if (!tab || !tab.id) return null;
    const response = await sendHisMessage(tab, {
      type: 'his-chatbot-analyze-screen',
      structure: options.structure === true,
      status: options.status === true,
      // Chi phien Admin moi xin chan doan dieu huong/nhan menu.
      diagnostic: adminUnlocked() === true,
    });
    if (response?.ok) {
      hisCurrentScreen = { ...response.data, ...recognizeHisRoute(response.data.route, response.data.navLabels) };
      renderScreenDiagnostic(hisCurrentScreen);
      return hisCurrentScreen;
    }
    // Content script vắng/tiêm lỗi: route sạch từ chính tab.url vẫn nhận
    // diện được màn hình (kể cả Trang chủ), không query/hash/định danh.
    const route = cleanHisRouteFromUrl(tab.url);
    if (!route) return null;
    hisCurrentScreen = { route, module: '', title: '', url: '', forms: null, inputs: null,
      buttons: null, tables: null, patientStatuses: null, routeOnly: true,
      ...recognizeHisRoute(route) };
    renderScreenDiagnostic(hisCurrentScreen);
    return hisCurrentScreen;
  } catch (error) { return null; }
}

// On-demand error context: only for an error-classified user message.
// Local only, never stored, never sent to AI.
async function readErrorContext() {
  try {
    const tab = await findHisTab();
    if (!tab || !tab.id) return null;
    const response = await sendHisMessage(tab, { type: 'his-chatbot-read-error-context' });
    return response && response.ok ? response.data : null;
  } catch (error) { return null; }
}

// ---- Giao diện xác thực Admin trong khung chat ----
let adminWasUnlocked = false;
let adminCardSequence = 0;
function renderAdminBadge() {
  if (typeof document === 'undefined') return;
  const bar = $('admin-bar');
  if (!bar) return;
  const unlocked = adminUnlocked();
  // Theme Admin chỉ bật khi Authenticator đã đúng và phiên còn mở;
  // trước xác thực / trong 5 giây che / hết hạn / Khóa đều màu thường.
  // Phiên chỉ ở bộ nhớ nên đóng panel mở lại cũng màu thường.
  document.body?.classList.toggle('admin-mode', unlocked);
  bar.hidden = !unlocked;
  const attach = $('chat-attach'); if (attach) attach.hidden = !unlocked;
  // Mục quản trị/kỹ thuật trong Cài đặt (Screen Intelligence, cấu hình
  // AI/API, Câu chưa trả lời, Phản hồi câu trả lời) chỉ hiện trong phiên
  // Admin đang mở; người thường không thấy thẻ/nút gợi ý Admin nào. Đây
  // chỉ che giao diện, không phải bảo mật; hàng chờ/AI phía sau giữ nguyên.
  for (const id of ['sync-code-section', 'screen-section', 'ai-section', 'unanswered-section', 'feedback-section']) {
    const section = $(id); if (section) section.hidden = !unlocked;
  }
  if (unlocked) {
    const seconds = Math.max(0, Math.ceil((adminGate.unlockedUntil - Date.now()) / 1000));
    const mm = String(Math.floor(seconds / 60)).padStart(2, '0');
    const ss = String(seconds % 60).padStart(2, '0');
    $('admin-badge-text').textContent = `ADMIN — phiên còn ${mm}:${ss}`;
  } else if (adminWasUnlocked) {
    if (adminLearnFlow) adminLearnExpiredPending = true;
    adminLearnFlow = null;
    appendChat('Home&Clinic', 'Phiên Admin đã hết hạn và tự khóa. Chatbot trở lại phạm vi người dùng cuối.');
  }
  adminWasUnlocked = unlocked;
}
if (typeof document !== 'undefined' && $('admin-bar')) {
  renderAdminBadge();
  setInterval(renderAdminBadge, 1000);
  $('admin-lock').addEventListener('click', () => {
    adminGate?.lock();
    if (adminLearnFlow) adminLearnExpiredPending = true;
    adminLearnFlow = null;
    adminWasUnlocked = false;
    renderAdminBadge();
    appendChat('Home&Clinic', 'Đã khóa chế độ Admin. Chatbot trở lại phạm vi người dùng cuối.');
  });
}
function adminLockoutText(lockedUntil) {
  const minutes = Math.max(1, Math.ceil((lockedUntil - Date.now()) / 60000));
  return `Nhập sai quá nhiều lần nên xác thực Admin tạm khóa khoảng ${minutes} phút.`;
}
function showAdminAuth(flow) {
  const enroll = flow.type === 'enroll';
  const card = appendChat('Home&Clinic', enroll
    ? 'Lần đầu trên máy này: mở Google Authenticator hoặc Microsoft Authenticator, quét mã QR dưới đây, rồi nhập mã 6 số trong ứng dụng. Người cài đầu tiên trên máy này là người giữ mã Admin của máy.'
    : 'Nhập mã 6 số trong ứng dụng Authenticator để mở chế độ Admin.', { noActions: true });
  const box = document.createElement('div');
  box.className = 'admin-auth';
  if (enroll) {
    const qr = document.createElement('div');
    qr.className = 'admin-qr';
    qr.setAttribute('role', 'img');
    qr.setAttribute('aria-label', 'Mã QR cài Authenticator cho Home&Clinic - Chatbot');
    qr.innerHTML = globalThis.HisQrSvg(flow.otpauth); // SVG tự tạo cục bộ
    const manual = document.createElement('p');
    manual.className = 'muted';
    manual.textContent = 'Không quét được thì nhập khóa này trong ứng dụng Authenticator: ';
    const key = document.createElement('code');
    key.textContent = flow.secret.replace(/(.{4})/g, '$1 ').trim();
    manual.appendChild(key);
    box.append(qr, manual);
  }
  const id = `admin-code-${++adminCardSequence}`;
  const label = document.createElement('label');
  label.htmlFor = id;
  label.textContent = 'Mã Authenticator 6 số';
  const input = document.createElement('input');
  input.type = 'text'; input.id = id; input.name = id;
  input.inputMode = 'numeric'; input.autocomplete = 'one-time-code';
  input.maxLength = 6; input.pattern = '[0-9]{6}'; input.placeholder = '123456';
  const status = document.createElement('p');
  status.className = 'muted'; status.setAttribute('aria-live', 'polite');
  const submit = document.createElement('button');
  submit.type = 'button'; submit.textContent = 'Xác thực';
  const cancel = document.createElement('button');
  cancel.type = 'button'; cancel.className = 'kind-switch'; cancel.textContent = 'Hủy';
  const finish = (message) => { box.replaceChildren(); status.textContent = message; box.appendChild(status); };
  const verify = async () => {
    submit.disabled = true;
    const result = await adminGate.submitCode(input.value);
    if (result.type === 'unlocked') {
      finish(result.enrolled ? 'Đã cài Authenticator trên máy này.' : 'Xác thực đúng.');
      adminWasUnlocked = true;
      renderAdminBadge();
      appendChat('Home&Clinic', 'Đã mở chế độ Admin trong 15 phút. Bạn hỏi được cấu hình, tham số, hệ thống và quản trị từ dữ liệu hiện có. Addon vẫn không hiện mật khẩu/token thật và không tự thao tác nghiệp vụ.');
      return;
    }
    if (result.type === 'locked-out') { finish(adminLockoutText(result.lockedUntil)); return; }
    submit.disabled = false;
    status.textContent = result.type === 'wrong-code'
      ? `Mã chưa đúng. Còn ${result.failsLeft} lần thử trước khi tạm khóa.`
      : 'Lượt xác thực này đã hết. Bạn nhắn lại để bắt đầu.';
    input.select();
  };
  submit.addEventListener('click', verify);
  input.addEventListener('keydown', (event) => { if (event.key === 'Enter') verify(); });
  cancel.addEventListener('click', () => { adminGate.cancelAuth(); finish('Đã hủy xác thực Admin.'); });
  box.append(label, input, submit, cancel, status);
  card.appendChild(box);
  input.focus();
}
function handleDelayedAdminFlow(flow) {
  if (flow.type === 'locked-out') appendChat('Home&Clinic', adminLockoutText(flow.lockedUntil));
  else showAdminAuth(flow);
}
function handleAdminFlow(flow) {
  if (flow.type === 'not-understood') appendChat('Home&Clinic', flow.text);
}
// Xoa highlight/badge/icon cu tren trang khi doi cau hoi/xoa chat:
// chi Highlight theo buoc dang huong dan hoac nguoi dung bam yeu cau.
async function clearHisHighlight() {
  try {
    const tab = await findHisTab();
    if (tab?.id) await sendHisMessage(tab, { type: 'his-chatbot-clear-highlight' });
  } catch (error) { /* tab Home&Clinic vang: khong co highlight de xoa */ }
}
async function askChatbot(question, options = {}) {
  void clearHisHighlight();
  const q = clean(question);
  if (!q) return;
  const sentAt = Date.now();
  if (!options.skipUser) appendChat('Bạn', q,
    options.replyTo ? { replyQuote: options.replyTo.text } : undefined);
  $('chat-input').value = '';
  chatPendingTurns += 1;
  showChatTyping();
  const generation = chatGeneration;
  const turn = async () => {
    if (generation !== chatGeneration) { chatPendingTurns -= 1; return; }
    const outputs = [];
    chatOutputBuffer = outputs;
    try {
      await processChatbotQuestion(q, { ...options, rawQuestion: question });
    } catch (error) {
      appendChat('Home&Clinic', 'Tôi chưa xử lý được câu này. Bạn thử hỏi lại sau ít phút nhé.',
        { mascotState: 'error' });
    }
    if (generation !== chatGeneration) {
      chatOutputBuffer = null; chatPendingTurns -= 1; hideChatTyping(); return;
    }
    const remaining = CHAT_RESPONSE_MIN_MS - (Date.now() - sentAt);
    if (remaining > 0) await new Promise((resolve) => setTimeout(resolve, remaining));
    chatOutputBuffer = null;
    const log = $('chat-log');
    outputs.forEach((node) => log.appendChild(node));
    // Chỉ đáp án cuối của lượt chạy chữ; thông báo phụ trước đó (vd AI
    // chưa trả được rồi đáp án kho) hiện đủ ngay để không kéo dài lượt.
    const typewriterStates = outputs.map((node) => node._typewriter).filter(Boolean);
    const lastTypewriter = typewriterStates.at(-1) || null;
    typewriterStates.slice(0, -1).forEach((state) => finishChatTypewriter(state));
    if (chatPendingTurns > 1) showChatTyping(); else hideChatTyping();
    log.scrollTop = log.scrollHeight;
    // Lượt sau chỉ xử lý khi đáp án này chạy xong (hoặc người dùng bấm
    // bong bóng hiện đủ ngay): gửi câu mới giữa chừng không mất/đảo
    // thứ tự đáp án.
    if (lastTypewriter) await scheduleChatTypewriter(lastTypewriter);
    chatPendingTurns -= 1;
    if (chatPendingTurns > 0) showChatTyping(); else hideChatTyping();
    log.scrollTop = log.scrollHeight;
  };
  chatTurnQueue = chatTurnQueue.then(turn, turn);
  return chatTurnQueue;
}
async function processChatbotQuestion(q, options = {}) {
  activeChatQuestion = q;
  const qNorm = noAccent(q);
  if (!options.forcedKind && adminGate) {
    const adminFlow = await adminGate.handleMessage(q);
    if (adminFlow) { handleAdminFlow(adminFlow); return; }
  }



  if (!options.forcedKind && wrongAnswerFlow) {
    const flow = wrongAnswerFlow; wrongAnswerFlow = null;
    if (/^(huy|bo qua|thoi|khong can)$/.test(qNorm.trim())) {
      appendChat('Home&Clinic', 'Đã hủy. Bạn hỏi lại câu khác nhé.', { status: 'answered', kind: 'guide' });
      return;
    }
    // Người dùng đã mô tả lỗi: tìm hướng dẫn xử lý lỗi, loại trừ ý
    // định vừa trả sai; chưa có thì ghi nhận gửi Admin + thông báo.
    let fix = chatbotAnswerDetailed(q, 'error');
    if (fix.intent?.id && excludedIntentIds.has(fix.intent.id)) fix = { status: 'miss', kind: 'error' };
    excludedIntentIds.clear();
    if (fix.status === 'answered') {
      appendChat('Home&Clinic', fix.text, { ...fix, question: q });
      return;
    }
    let recorded = false;
    try {
      recorded = (await globalThis.HisUnanswered?.recordIfMiss?.({
        result: { status: 'miss', kind: 'error' }, question: q, admin: adminUnlocked(),
        restricted: Boolean(restrictedTopic(q)), system: isSystemError(q),
        menu: flow.menuPath?.join(' → ') || '', field: '',
        accountName: lastHeaderIdentity?.loginName || '',
      }))?.recorded === true;
      if (recorded) { void globalThis.HisUnanswered?.autoSendPending?.({ attempts: 1 }).catch(() => {}); }
    } catch (error) { /* hàng chờ lỗi không chặn chat */ }
    appendChat('Home&Clinic',
      recorded
        ? 'Tôi chưa có hướng dẫn xử lý lỗi này trong kho. Tôi đã ghi nhận và gửi Admin để bổ sung; bạn bấm “Nhờ admin hỗ trợ” nếu cần Admin vào xử lý ngay cho bạn.'
        : 'Tôi chưa có hướng dẫn xử lý lỗi này trong kho và chưa ghi nhận được (nội dung có thể chứa dữ liệu nhạy cảm). Bạn bấm “Nhờ admin hỗ trợ” để Admin vào xử lý cho bạn.',
      { status: 'miss', kind: 'error', question: q, menuPath: flow.menuPath });
    return;
  }
  if (!options.forcedKind && await handleAdminLearnMessage(q, options.rawQuestion)) return;
  if (!options.forcedKind) {
    const small = smalltalkResult(q);
    if (small) { appendChat('Home&Clinic', small.text, small); return; }
  }
  if (!options.forcedKind && /^hoc\s*:/i.test(qNorm)) {
    if (!adminUnlocked()) { appendChat('Home&Clinic', 'Chức năng dạy kiến thức chỉ dùng ở chế độ Admin. Bạn mở Admin Authenticator trước nhé.'); return; }
    const body = q.replace(/^[^:]+:/, '').trim();
    const parts = body.split(/=>|->/);
    if (parts.length < 2 || !parts[0].trim() || !parts.slice(1).join(' ').trim()) {
      appendChat('Home&Clinic', 'Bạn dạy theo mẫu: Học: [câu hỏi] => [câu trả lời]'); return;
    }
    const item = { question: parts[0].trim(), answer: parts.slice(1).join('=>').trim(), at: new Date().toISOString() };
    // P2-004: quota rõ, không cắt âm thầm/không báo đã lưu khi lưu hỏng.
    if (item.question.length > 500 || item.answer.length > 5000) {
      appendChat('Home&Clinic', 'Học liệu dạy tay tối đa câu hỏi 500 ký tự và đáp án 5.000 ký tự. Anh/chị rút ngắn rồi dạy lại; chưa lưu gì.');
      return;
    }
    try {
      const data = await chrome.storage.local.get('hisLearned');
      const list = Array.isArray(data.hisLearned) ? data.hisLearned : [];
      list.push(item); await chrome.storage.local.set({ hisLearned: list.slice(-1000) });
    } catch (error) {
      appendChat('Home&Clinic', 'Chưa lưu được học liệu (bộ nhớ addon có thể đã đầy). Dữ liệu cũ giữ nguyên.');
      return;
    }
    appendChat('Home&Clinic', `Đã học kiến thức mới: “${item.question}”. Chatbot sẽ dùng ngay trên máy này; vào Cài đặt xuất file kiến thức đã học để đồng bộ Git.`);
    return;
  }
  // Audience trước học liệu/lối tắt/màn hình: câu Admin/cấu hình của
  // người thường dừng ở đây, không đọc học liệu hay màn hình.
  // 0.5.1-test: cổng chỉ kho Home&Clinic trong chatbotAnswerDetailed.
  await detectHisScreen(); // chỉ route sạch tại máy, không gửi AI
  const replyResult = options.replyTo ? replyContextResult(q, options.replyTo) : null;
  if (replyResult) { appendChat('Home&Clinic', replyResult.text, replyResult); return; }
  // Kiến thức dạy tay và file học liệu chưa có trường phân loại audience
  // nên chỉ dùng trong phiên Admin. Dữ liệu đã lưu giữ nguyên, không xóa
  // hay ghi lại; khi Admin hỏi, học liệu thừa hưởng nav đã xác minh của
  // ý định khớp thay vì nuốt nút điều hướng.
  if (adminUnlocked()) {
    const learnedAction = () => {
      const intent = matchStepIntent(q);
      const nav = intent ? intentNav(intent) : null;
      return { status: 'answered', kind: 'guide', question: q,
        ...(nav ? { menuPath: nav.menuPath, route: nav.route } : {}) };
    };
    try {
      const learnedData = await chrome.storage.local.get('hisLearned');
      const learned = Array.isArray(learnedData.hisLearned) ? learnedData.hisLearned : [];
      const hit = learned.find((item) => noAccent(item.question) === qNorm || qNorm.includes(noAccent(item.question)) || noAccent(item.question).includes(qNorm));
      if (hit && qNorm.length >= 4) {
        appendChat('Home&Clinic', hit.answer, learnedAction());
        return;
      }
    } catch (error) {}
    try {
      const filesData = await chrome.storage.local.get('hisLearnedFiles');
      const files = Array.isArray(filesData.hisLearnedFiles) ? filesData.hisLearnedFiles : [];
      const words = qNorm.split(/\s+/).filter((w)=>w.length>2);
      let bestFile=null,bestScore=0;
      for(const f of files){ const body=noAccent(f.content||''); const score=words.filter((w)=>body.includes(w)).length; if(score>bestScore){bestScore=score;bestFile=f;} }
      if(bestFile && words.length && bestScore>=Math.ceil(words.length*0.6)){
        const lines=(bestFile.content||'').split(/\n+/).filter((line)=>words.some((w)=>noAccent(line).includes(w))).slice(0,8);
        appendChat('Home&Clinic',`Theo học liệu “${bestFile.name}”:\n${lines.join('\n')}`,
          learnedAction());
        return;
      }
    } catch (error) {}
  }
  // Chỉ câu nối tiếp trơ trọi ("rồi", "tiếp theo") và kho không trả lời
  // được mới hỏi lại phần tiếp theo. Trước đây "làm sao..." ngắn bị
  // fallback nuốt dù có ý định; một câu đã trả lời được không bao giờ
  // kèm bong bóng "chưa rõ" (mỗi nhánh dưới đây đều return sau một thẻ).
  if (!options.forcedKind && /^(roi|sau do|tiep theo)( roi| sao| the nao| ntn)?$/.test(qNorm.trim())
      && !chatSessionContext && !matchStepIntent(q)) {
    appendChat('Home&Clinic', 'Câu hỏi chưa rõ, bạn muốn tôi hướng dẫn tiếp phần nào? Bạn chọn: tiếp nhận bệnh nhân, khám bệnh của bác sĩ, chỉ định CLS, kê thuốc, thu viện phí/BHYT, hay xử trí ra viện/hẹn khám?');
    return;
  }
  // "Chỗ này bị sai, chỉ tôi cách sửa": đọc trực tiếp màn hình Home&Clinic đang
  // mở (chức năng, popup lỗi, trường bị đánh dấu, ô đang nhập), không
  // xin ảnh chụp.
  if (!options.forcedKind && /(cho nay bi sai|chi toi cach sua|cho nay sai|sai roi sua sao)/.test(qNorm)) {
    const screen = await detectHisScreen();
    const ctx = await readErrorContext();
    const entry = screen?.entry || (ctx?.route ? matchMenuByRoute(ctx.route) : null);
    const seen = [...(ctx?.popups || []), ...(ctx?.validation || [])];
    let text = entry
      ? `Tôi đọc trực tiếp màn hình của anh/chị: đang ở chức năng ${entry.title}.`
      : 'Tôi chưa nhận diện được chức năng trên tab Home&Clinic đang mở.';
    if (seen.length) text += `\nThông báo/lỗi đang hiện: “${seen[0]}”`;
    if (ctx?.invalidLabels?.length) text += `\nTrường bị đánh dấu lỗi: ${ctx.invalidLabels.join(', ')}.`;
    if (ctx?.focusedField?.label) text += `\nÔ đang nhập: ${ctx.focusedField.label}.`;
    if (seen.length) {
      const fix = chatbotAnswerDetailed(`${seen.join('. ')} ${entry?.title || ''}`, 'error');
      if (fix && !fix.text.startsWith('Tôi chưa')) text += `\n${fix.text}`;
      else text += '\nAnh/chị sửa đúng trường bị đánh dấu, kiểm tra các ô bắt buộc dấu * rồi thử lưu lại một lần; vẫn lỗi thì chụp popup gửi VNPT hỗ trợ kèm thao tác vừa làm.';
    } else if (entry) {
      text += '\nHiện tôi chưa thấy popup lỗi hay trường bị đánh dấu sai trên màn hình này. Anh/chị cho tôi biết chỗ nào đang sai (tên trường hoặc nút bấm không được), tôi chỉ cách sửa ngay tại chức năng này.';
    } else {
      text += ' Anh/chị mở tab Home&Clinic đã đăng nhập ở cửa sổ này, tải lại trang một lần rồi hỏi lại, tôi đọc màn hình và chỉ cách sửa.';
    }
    appendChat('Home&Clinic', text, entry ? { menuPath: entry.menuPath, route: entry.route } : {});
    return;
  }
  if (!options.forcedKind && /(man hinh nay|chuc nang nay|dang o dau|day la man hinh|man hinh gi|toi dang o)/.test(qNorm)) {
    const screen = await detectHisScreen();
    if (screen && screen.entry) {
      appendChat('Home&Clinic', `Bạn đang ở chức năng ${screen.entry.title}. Bạn hỏi cụ thể thao tác cần làm trên màn hình này, tôi hướng dẫn từng bước nhé.`, { menuPath: screen.entry.menuPath, route: screen.entry.route });
    } else if (screen) {
      appendChat('Home&Clinic', screen.system ? 'Bạn đang ở một màn hình hệ thống.' : `Tôi đã kết nối Home&Clinic nhưng chưa nhận diện màn hình. Route an toàn: ${screen.route || '—'}.`);
    } else {
      appendChat('Home&Clinic', 'Tôi chưa đọc được màn hình Home&Clinic. Bạn mở tab Home&Clinic đã đăng nhập ở cửa sổ này, tải lại trang một lần rồi hỏi lại nhé.');
    }
    return;
  }
  // Form-guide chỉ khi hỏi rõ điền trường/form nào. Câu nghiệp vụ cụ thể
  // (nhập kho, chuyển kho, báo cáo, xuất trả, nhà thuốc) không bao giờ
  // vào đây: "hướng dẫn nhập kho" là kịch bản nhập kho, không phải
  // liệt kê nhãn trường của form đang mở.
  const formGuideAsk = /(nhap lieu|dien form|nhap form|form nay (dien|nhap)|dien (truong|o) nao|truong nao|o nao.*(dien|nhap)|dien thong tin (form|nay)|nhap thong tin (form|nay)|huong dan dien|dien vao (form|o|truong))/.test(qNorm)
    && !/(nhap kho|chuyen kho|bao cao|xuat tra|nha thuoc)/.test(qNorm);
  if (!options.forcedKind && !matchStepIntent(q) && formGuideAsk) {
    const screen = await detectHisScreen();
    let form = null;
    try {
      const tab = await findHisTab();
      if (tab && tab.id) {
        const response = await sendHisMessage(tab, { type: 'his-chatbot-scan-form' });
        if (response && response.ok) form = response.data;
      }
    } catch (error) { /* fall through to KB answer */ }
    // Lọc lần nữa ở panel: placeholder/giá trị mẫu không phải nhãn
    // trường, kể cả khi tab Home&Clinic còn content script cũ trả về.
    const junkFieldLabel = (label) => {
      const n = noAccent(label).replace(/[^a-z0-9/]+/g, ' ').trim();
      return !n || /^(tim chuc nang.*|tim kiem|tim|nhap|chon|dd\/mm\/yyyy|mm\/yyyy|yyyy|0+)$/.test(n)
        || /^\d+$/.test(n) || /^(dd|mm|yyyy)(\/(dd|mm|yyyy))+$/.test(n);
    };
    if (form) form = { ...form, fields: (form.fields || []).filter((f) => !junkFieldLabel(f.label)) };
    if (form && form.fields.length) {
      const entry = (screen && screen.entry) || matchMenuByRoute(form.route);
      const required = form.fields.filter((f) => f.required);
      let html = `<span class="ans-title">Hướng dẫn nhập liệu${entry ? ': ' + escapeHtml(entry.title) : ''}</span>`;
      html += `<span class="ans-block">Bạn đang ở đúng form. Nhập lần lượt ${form.fields.length} trường sau${required.length ? ` (trường có dấu * là bắt buộc: ${required.length} trường)` : ''}:</span>`;
      html += '<ol class="ans-steps">' + form.fields.map((f) => `<li>${escapeHtml(f.label)}${f.required ? ' *' : ''}</li>`).join('') + '</ol>';
      html += '<span class="ans-block">Nhập xong kiểm tra lại các trường bắt buộc rồi mới lưu.</span>';
      const kb = entry ? chatbotAnswerDetailed(`hướng dẫn ${entry.title}`, 'guide') : null;
      if (kb && kb.html && !kb.text.startsWith('Tôi chưa có hướng dẫn')) {
        html += `<details class="ans-more"><summary>Hướng dẫn thao tác chi tiết của chức năng</summary>${kb.html}</details>`;
      }
      appendChat('Home&Clinic', '', { html, menuPath: entry?.menuPath, route: entry?.route });
      return;
    }
  }
  if (!options.forcedKind && /^(huong dan )?don thuoc( o dau)?$/.test(normalizeQuestion(q))) await detectHisScreen();
  let result = chatbotAnswerDetailed(q, options.forcedKind);
  if (result.intent?.id && excludedIntentIds.has(result.intent.id)) {
    result = { status: 'miss', kind: options.forcedKind || 'guide',
      text: 'Tôi chưa có hướng dẫn khác cho câu này ngoài nội dung bạn vừa báo chưa đúng. Tôi đã ghi nhận để gửi Admin bổ sung.' };
  }
  excludedIntentIds.clear();
  result.question = q;
  let errorPrefix = '';
  // Ngữ cảnh chắc chắn đã có cho hàng chờ câu chưa trả lời: chỉ đường
  // menu khớp duy nhất và nhãn ô, không route/popup nguyên văn/giá trị.
  const unansweredContext = { menu: '', field: '' };
  if (result.kind === 'error' && result.status !== 'ambiguous' && !result.ambiguous) {
    const ctx = await readErrorContext();
    const seen = [...(ctx?.popups || []), ...(ctx?.validation || [])];
    if (seen.length) {
      let matched = chatbotAnswerDetailed(seen.join('. '), 'error');
      if (matched.status === 'miss') {
        // Popup chưa khớp mới thử lại với chức năng + nhãn ô đang nhập,
        // và chỉ nhận ý định chọn lọc để nhãn chung chung không kéo sai.
        const fieldLabel = ctx.focusedField?.label || '';
        const generic = /^(tim kiem|tim|nhap|chon|ghi chu|noi dung|tu khoa)$/.test(noAccent(fieldLabel));
        if (fieldLabel.length >= 4 && !generic) {
          const entry = errorMenuEntry(ctx.route);
          const retry = chatbotAnswerDetailed(
            `${seen.join('. ')} ${entry?.title || ''} ${fieldLabel}`, 'error');
          if (retry.status === 'answered') matched = retry;
        }
      }
      if (matched.status === 'answered') result = { ...matched, question: q };
      else if (result.status === 'miss') result = { ...result, missReason: 'popup-unmatched' };
      result = { ...result, hasPopup: true };
      errorPrefix = `Lỗi đã thấy: “${seen[0]}”`;
      if (ctx.invalidLabels?.length) errorPrefix += `\nTrường bị đánh dấu lỗi: ${ctx.invalidLabels.join(', ')}.`;
    } else {
      errorPrefix = 'Chưa thấy popup/thông báo lỗi đang hiện.';
      if (result.status === 'miss') {
        // Câu chung chung không popup là thiếu thông tin (ambiguous,
        // không vào hàng chờ); câu lỗi cụ thể vẫn là miss thật.
        const specific = globalThis.HisUnanswered?.isSpecificQuestion
          ? globalThis.HisUnanswered.isSpecificQuestion(q) : q.length >= 25;
        result = { ...result, status: specific ? 'miss' : 'ambiguous',
          text: 'Tôi chưa đủ thông tin để kết luận. Anh/chị giữ nguyên popup lỗi rồi nhắn “lỗi” lại, hoặc gõ nội dung thông báo đã che thông tin bệnh nhân.' };
      }
    }
    const menuLabel = ctx ? errorMenuLabel(ctx.route) : '';
    if (menuLabel) errorPrefix += `\n${menuLabel}`;
    if (ctx?.focusedField?.label) {
      const field = ctx.focusedField;
      errorPrefix += `\n${field.current ? 'Ô đang nhập' : 'Ô đang nhập gần nhất'}: ${field.label}`
        + `${field.required ? ' (bắt buộc)' : ''}.`;
    }
    unansweredContext.menu = errorMenuEntry(ctx?.route)?.menuPath.join(' → ') || '';
    unansweredContext.field = ctx?.focusedField?.label || '';
    if (seen.length && result.missReason === 'popup-unmatched') {
      result = { ...result, text: 'Tôi chưa có hướng dẫn khớp lỗi này trong kho nên không kết luận nguyên nhân. Anh/chị giữ nguyên popup, chụp lại phần thông báo đã che thông tin bệnh nhân và báo bộ phận hỗ trợ.' };
    }
  }
  if (result.menuPath?.length && result.kind !== 'error') {
    // Đọc lại trạng thái nhận diện sẵn có cho đáp án điều hướng (route
    // sạch/nhãn allowlist tại máy); ghi chú chỉ hiển thị, không vào
    // text nên không gửi màn hình/route lên AI hay hàng chờ.
    const screen = await detectHisScreen();
    const current = (screen?.route || '').replace(/\/$/, '');
    if (result.curated && result.route && sameScreenRoute(current, result.route)) {
      result = { ...stepIntentResult(result.intent, true, q), question: q };
    }
    result = { ...result, screenNote: currentScreenNote(screen) };
  }
  if (errorPrefix) {
    result = { ...result, text: `${errorPrefix}\n${result.text}` };
    result.html = richText(result.text);
  }
  const kbMiss = result.status === 'miss';
  // Hàng chờ câu chưa có dữ liệu (unanswered.js): mọi miss thật của kho
  // đều ghi một lần trước AI, kể cả AI sau đó trả được, lỗi hay chưa cấu
  // hình; blocked/ambiguous/answered và câu mẫu không ghi. Relay kho riêng
  // chưa triển khai nên hiện chỉ nằm trên máy này.
  let missRecorded = false;
  if (!options.preset) {
    try {
      missRecorded = (await globalThis.HisUnanswered?.recordIfMiss?.({
        result, question: q, admin: adminUnlocked(),
        restricted: Boolean(restrictedTopic(q)), system: isSystemError(q),
        menu: unansweredContext.menu || result.menuPath?.join(' → ') || '',
        field: unansweredContext.field, accountName: lastHeaderIdentity?.loginName || '',
      }))?.recorded === true;
      if (missRecorded) { void globalThis.HisUnanswered?.autoSendPending?.({ attempts: 1 }).catch(() => {}); }
    } catch (error) { /* hàng chờ lỗi không được làm hỏng khung chat */ }
  }
  // Quyết định chủ dự án 2026-12-15: miss thường an toàn tự chuyển AI
  // đã cấu hình, không hộp xác nhận. Hàng rào vẫn chặn preset/error/
  // Admin/blocked/restricted/hệ thống/lâm sàng/nhạy cảm cho mọi provider.
  // Gợi ý menu cục bộ là phần kèm trong cùng bong bóng: miss vẫn ghi
  // hàng chờ ở trên và vẫn tự chuyển AI; AI trả được thì gợi ý nằm dưới
  // đáp án AI, không thêm thẻ riêng.
  result = { ...result, menuSuggestions: menuSuggestionsFor(q, result) };
  await aiSettingsReady; // không bỏ qua AI chỉ vì cài đặt nạp chưa kịp
  const aiAllowed = kbMiss && result.kind !== 'error' && result.status !== 'blocked'
    && !options.preset && !adminUnlocked()
    && aiSettings.provider && aiSettings.key && !restrictedTopic(q) && !isSystemError(q)
    && !clinicalTopic(q) && !assessSensitive(q).blocked;
  if (aiAllowed) {
    try {
      const aiText = await askAi(q);
      if (!String(aiText).trim() || String(aiText).trim() === 'AI không trả nội dung.') {
        appendChat('Home&Clinic', 'AI không trả nội dung. Tôi trả lời theo kho kiến thức sẵn có:');
      } else {
        appendChat('Home&Clinic (AI hỗ trợ)', aiText,
          { status: 'miss', kind: 'guide', aiAnswer: true, question: q,
            menuSuggestions: result.menuSuggestions });
        return;
      }
    } catch (error) {
      appendChat('Home&Clinic', 'AI chưa trả lời được (kiểm tra API key/model/kết nối mạng). Tôi trả lời theo kho kiến thức sẵn có:');
    }
  }
  if (!aiAllowed && kbMiss && result.kind !== 'error' && !options.preset && !adminUnlocked()
      && !restrictedTopic(q) && !isSystemError(q) && !clinicalTopic(q)
      && !assessSensitive(q).blocked && !(aiSettings.provider && aiSettings.key)) {
    // Miss đủ điều kiện nhưng bản cài này chưa có cấu hình AI (ví dụ cài
    // thư mục mới nên cài đặt cũ không đi theo): nói rõ thay vì im lặng.
    appendChat('Home&Clinic', `Chưa có hướng dẫn cho câu này${missRecorded ? ', đã ghi vào hàng chờ trên máy' : ''}. AI chưa được cấu hình trên bản cài này. Mở Cài đặt để nhập khóa truy cập AI nếu muốn dùng AI trả lời bổ sung.`);
  }
  appendChat('Home&Clinic', result.text, result);
  for (const extra of result.extraMessages || []) appendChat('Home&Clinic', extra.text, { ...(extra.result || {}), typewriter: true, question: q });
}


(function initAdminFile(){
  const btn=document.getElementById('chat-attach'), input=document.getElementById('chat-file');
  if(!btn||!input)return;
  btn.addEventListener('click',()=>{ if(!adminUnlocked()){appendChat('Home&Clinic','Thêm file học liệu chỉ dùng ở chế độ Admin.');return;} input.click(); });
  input.addEventListener('change', async ()=>{
    // Handler tự kiểm phiên Admin, không chỉ dựa nút đã ẩn (P1-006).
    if (!adminUnlocked()) { input.value=''; return; }
    const file=input.files?.[0]; if(!file)return;
    const raw=await file.text();
    // P2-004 quota rõ: tối đa 50 file, 500.000 ký tự/file, tổng
    // 2.000.000 ký tự; vượt tổng thì không lưu và không xóa âm thầm file
    // cũ. Học liệu là tài liệu Admin tự nạp nên không tự redact nội dung
    // nghiệp vụ; vẫn chỉ ở máy này, không gửi AI, chưa phải KB đã duyệt.
    const content=raw.slice(0,500000);
    const data=await chrome.storage.local.get('hisLearnedFiles');
    const list=Array.isArray(data.hisLearnedFiles)?data.hisLearnedFiles:[];
    const total=list.reduce((n,f)=>n+String(f.content||'').length,0);
    if (list.length>=50 || total+content.length>2000000) {
      appendChat('Home&Clinic','Học liệu đã tới giới hạn trên máy này (50 file / tổng 2.000.000 ký tự). File mới chưa được lưu và file cũ giữ nguyên; hãy xuất file góp ý/học liệu để đội phát triển nạp chính thức.');
      input.value=''; return;
    }
    list.push({name:file.name,content,at:new Date().toISOString()});
    try { await chrome.storage.local.set({hisLearnedFiles:list}); }
    catch (error) {
      appendChat('Home&Clinic','Chưa lưu được file học liệu (bộ nhớ addon có thể đã đầy). Dữ liệu cũ giữ nguyên.');
      input.value=''; return;
    }
    appendChat('Home&Clinic',`Đã nhận file học liệu “${file.name}” (${Math.round(file.size/1024)} KB)${raw.length>content.length?' — file dài hơn 500.000 ký tự nên chỉ giữ phần đầu':''}. File đã lưu trên máy này; vào Cài đặt xuất file góp ý/học liệu để gửi đội phát triển nạp lên Git. Addon không tự đẩy GitHub vì không chứa token.`);
    input.value='';
  });
})();
// Gửi từ ô nhập đi qua một cửa duy nhất. Trước đây Enter không
// preventDefault và không xét bộ gõ: đang gõ tiếng Việt (composition)
// mà bấm Enter thì câu được gửi, ô bị xóa, rồi bộ gõ chốt chữ trở lại
// vào ô — bấm Enter nữa là lặp bong bóng người dùng. Nay Enter trong
// composition chỉ chốt bộ gõ; Enter thường chặn xuống dòng; cùng một
// câu bị kích hoạt hai lần trong 600ms (Enter + click, phím lặp) chỉ
// gửi một lần. Hai câu khác nhau gửi nhanh vẫn đủ hai.
let lastChatSubmit = { text: '', at: 0 };
function submitChatInput() {
  const input = $('chat-input');
  const q = clean(input.value);
  if (!q) return;
  const now = Date.now();
  input.value = '';
  if (q === lastChatSubmit.text && now - lastChatSubmit.at < 600) return;
  lastChatSubmit = { text: q, at: now };
  const replyTo = replyToMessage;
  setReplyTo(null);
  return askChatbot(q, replyTo ? { replyTo } : {});
}
$('chat-send').addEventListener('click', () => submitChatInput());
$('reply-quote-close')?.addEventListener('click', () => { setReplyTo(null); $('chat-input')?.focus(); });
$('chat-input').addEventListener('keydown', (event) => {
  if (event.key !== 'Enter' || event.shiftKey || event.isComposing
      || event.keyCode === 229 || event.repeat) return;
  event.preventDefault();
  return submitChatInput();
});


// Navigation mode combobox: Highlight step-by-step or auto-open.
(function initNavMode() {
  const select = document.getElementById('nav-mode');
  if (!select) return;
  try {
    const saved = typeof localStorage !== 'undefined' ? localStorage.getItem('his-chatbot-nav-mode') : null;
    // 'open' was the v1.1.4 value that never restored correctly.
    if (saved === 'open') select.value = 'auto-open';
    else if (saved === 'auto-open' || saved === 'highlight') select.value = saved;
  } catch (error) { /* keep default */ }
  select.addEventListener('change', () => {
    try { localStorage.setItem('his-chatbot-nav-mode', select.value); } catch (error) { /* ignore */ }
    document.querySelectorAll('.nav-action').forEach((button) => { button.textContent = navButtonText(); });
  });
})();

// Popup Lỗi/Thông báo trên trang Home&Clinic: explain and guide the user.
(function initNavSpeed() {
  const select = document.getElementById('nav-speed');
  if (!select) return;
  const saved = typeof localStorage !== 'undefined' ? localStorage.getItem('his-chatbot-nav-speed') : null;
  select.value = ['slow', 'normal', 'fast'].includes(saved) ? saved : 'normal';
  select.addEventListener('change', () => {
    try { localStorage.setItem('his-chatbot-nav-speed', select.value); } catch (error) {}
  });
})();

const POPUP_KIND_LABEL = { error: 'popup Lỗi', warning: 'popup Cảnh báo' };
let readErrorHintShown = false;
// 1.9.24: bấm chip báo đáp án sai -> chờ mô tả lỗi, loại trừ ý định
// vừa trả sai khỏi lượt kế tiếp trong phiên (chỉ bộ nhớ panel).
let wrongAnswerFlow = null;
const excludedIntentIds = new Set();
// Bấm “Đọc lỗi màn hình” mới đọc popup/màn hình lúc đó (menu điều
// hướng đã bị loại ở content script). Không thấy lỗi thật thì báo
// ngắn, không đoán; kết quả xử lý tại máy, không gửi AI/storage.
async function readErrorScreen() {
  const ctx = await readErrorContext();
  const popups = Array.isArray(ctx?.popups) ? ctx.popups.filter(Boolean) : [];
  const validation = Array.isArray(ctx?.validation) ? ctx.validation.filter(Boolean) : [];
  if (!popups.length && !validation.length) {
    appendChat('Home&Clinic', 'Chưa thấy popup lỗi đang hiện trên màn hình.', { noActions: true });
    return;
  }
  await handleHisPopup({ kind: 'error', text: popups[0] || validation.join('; ') });
}
const hisPopupSeen = new Map();
async function handleHisPopup(message) {
  // Chỉ lỗi/cảnh báo, chỉ khi người dùng bấm đọc/hỏi lỗi; không ghi
  // hàng chờ/storage và không bao giờ gửi AI/API Mac.
  if (!['error', 'warning'].includes(message?.kind)) return;
  const text = scrubSensitiveStrict(message.text || '').text.slice(0, 600);
  if (text.length < 8) return;
  const now = Date.now(), key = `${message.kind}:${noAccent(text)}`;
  if (now - (hisPopupSeen.get(key) || 0) < 30000) return;
  hisPopupSeen.set(key, now);
  for (const [k, at] of hisPopupSeen) if (now - at > 120000) hisPopupSeen.delete(k);
  const label = POPUP_KIND_LABEL[message.kind];
  setMascotState('thinking');
  appendChat('Home&Clinic', `Tôi đã đọc ${label} trên màn hình: “${text}”`, { noActions: true, hasPopup: true });
  if (isSystemError(text)) {
    appendChat('Home&Clinic', VNPT_SUPPORT_TEXT, { noActions: true, hasPopup: true });
    setMascotState('error', 950);
    return;
  }
  const result = chatbotAnswerDetailed(text, 'error');
  if (result.status !== 'answered') {
    // Chưa có trong kho: tự ghi nhận (đã lọc nhạy cảm) + tự gửi Admin,
    // không bắt người dùng bấm gửi. Relay chưa cấu hình/lỗi gửi thì
    // giữ hàng chờ trên máy và nói trung thực là sẽ tự gửi.
    let recorded = false, sent = false;
    try {
      recorded = (await globalThis.HisUnanswered?.recordIfMiss?.({
        result: { status: 'miss', kind: 'error' }, question: text,
        admin: adminUnlocked(), restricted: Boolean(restrictedTopic(text)),
        system: false, menu: '', field: '', accountName: lastHeaderIdentity?.loginName || '',
      }))?.recorded === true;
      if (recorded) { sent = (await globalThis.HisUnanswered?.autoSendPending?.())?.ok === true; }
    } catch (error) { /* hàng chờ lỗi không làm hỏng khung chat */ }
    appendChat('Home&Clinic', 'Tôi đã đọc được lỗi nhưng chưa có hướng dẫn khớp trong kho nên không kết luận nguyên nhân. '
      + (sent ? 'Đã ghi nhận lỗi và gửi Admin để bổ sung hướng dẫn.'
        : recorded ? 'Đã ghi nhận lỗi, hệ thống sẽ tự gửi Admin để bổ sung hướng dẫn.'
        : 'Anh/chị giữ nguyên popup, kiểm tra các trường bắt buộc dấu * và dữ liệu vừa nhập.'),
      { noActions: true, hasPopup: true });
    setMascotState('error', 950);
  } else {
    const { question, ...safeResult } = result;
    appendChat('Home&Clinic', result.text, { ...safeResult, hasPopup: true, typewriter: true });
  }
}
try {
  chrome.runtime.onMessage.addListener((message) => {
    if (message && message.type === 'his-chatbot-nav-progress' && activePanelNav
        && message.navId === activePanelNav.id) {
      renderNavProgress(activePanelNav.ui, message.path || activePanelNav.path, message.index, message.status);
      if (message.status === 'stopped') setNavStatus(activePanelNav.ui, 'Đã dừng điều hướng.');
      if (message.status === 'done') {
        // Chỉ tuyên bố đã Highlight ô bắt buộc khi content script trả
        // enabled:true; công tắc mặc định tắt thì nói rõ là đang tắt.
        const ui = activePanelNav.ui;
        setNavStatus(ui, 'Đã tới chức năng cần mở.');
        (async () => {
          let response = null;
          try {
            const tab = await findHisTab();
            if (tab?.id) response = await sendHisMessage(tab, { type: 'his-chatbot-highlight-form', explicit: true });
          } catch (error) { response = null; }
          if (response?.enabled === true) {
            setNavStatus(ui, 'Đã tới chức năng cần mở. Các ô bắt buộc cần nhập đã được Highlight; nhập xong ô nào Highlight ô đó tự mất.');
          } else if (response?.enabled === false) {
            setNavStatus(ui, 'Đã tới chức năng cần mở. Highlight ô bắt buộc đang tắt trong Cài đặt nên chưa ô nào được Highlight.');
          } else {
            setNavStatus(ui, 'Đã tới chức năng cần mở. Chưa xác minh được Highlight ô bắt buộc vì tab Home&Clinic không phản hồi.');
          }
        })();
      }
    }
  });
} catch (error) { /* not in extension context */ }

// 1.9.8: bỏ tùy chọn tự đọc popup; không mặc định cũ nào tự hiện bong
// bóng lỗi. Đọc lỗi chỉ khi bấm gợi ý dưới câu trả lời đầu tiên.

// Công tắc Highlight ô bắt buộc trên form Home&Clinic: mặc định tắt, content
// script chỉ bật khi hisFormHighlightEnabled === true.
(function initFormHighlightToggle() {
  const checkbox = document.getElementById('form-highlight');
  if (!checkbox) return;
  checkbox.checked = false;
  // Chỉ báo trạng thái khi người dùng vừa đổi cài đặt thật: nạp trạng
  // thái đã lưu lúc mở panel/chat mới không hiện tin, sự kiện change
  // lặp cùng giá trị cũng không hiện lại (lỗi thật 1.9.18).
  let lastKnownFormHighlight = false;
  try {
    chrome.storage?.local.get('hisFormHighlightEnabled', (items) => {
      lastKnownFormHighlight = Boolean(items && items.hisFormHighlightEnabled === true);
      checkbox.checked = lastKnownFormHighlight;
    });
  } catch (error) { /* giữ mặc định tắt */ }
  checkbox.addEventListener('change', () => {
    const enabled = checkbox.checked === true;
    if (enabled === lastKnownFormHighlight) return;
    lastKnownFormHighlight = enabled;
    try { chrome.storage?.local.set({ hisFormHighlightEnabled: enabled }); } catch (error) { /* ignore */ }
    appendChat('Home&Clinic', enabled
      ? 'Đã bật Highlight ô bắt buộc trên form Home&Clinic trên máy này.'
      : 'Đã tắt Highlight ô bắt buộc trên form Home&Clinic.');
  });
})();

// Opening the panel does not scan the page. Screen/popup reads
// happen only on explicit user request (button or error question).

// Header version/status reflect reality, not static text.
(function initHeader() {
  const versionEl = document.getElementById('app-version');
  try { if (versionEl) versionEl.textContent = 'v' + (chrome.runtime.getManifest().version_name || chrome.runtime.getManifest().version); } catch (error) { /* keep fallback */ }
  if (!document.getElementById('his-status')) return;
  const refresh = () => refreshHisStatus().catch(() => {
    document.getElementById('his-status').textContent = 'Chưa kiểm tra được tab Home&Clinic';
  });
  refresh();
  try {
    chrome.tabs?.onActivated?.addListener(refresh);
    chrome.tabs?.onUpdated?.addListener((_id, change) => { if (change.url || change.status === 'complete') refresh(); });
  } catch (error) {}
  let lastUrlKey = '';
  let unrecognizedRetries = 0;
  setInterval(async () => {
    try {
      const tab = await findHisTab();
      // Khoa theo URL trong bo nho panel (khong ghi/gui di dau): SPA co
      // the doi tab bang query/hash ma route sach khong doi. onUpdated
      // thuong bat pushState, vong nay la du phong; man hinh chua nhan
      // dien duoc thu lai toi da 3 lan vi DOM SPA co the ve xong sau URL.
      const key = tab?.url || '';
      if (key !== lastUrlKey) { lastUrlKey = key; unrecognizedRetries = 0; refresh(); }
      else if (key && !hisCurrentScreen?.entry && !hisCurrentScreen?.system
          && unrecognizedRetries < 3) { unrecognizedRetries += 1; refresh(); }
    } catch (error) {}
  }, 2000);
})();

// ---- Optional AI API assist (user-configured) ----
// KB answers stay primary; AI only assists within the same scope:
// end-user operations only, no configuration/account/system guidance.
let aiSettings = { provider: '', key: '', model: '', endpoint: '', mode: 'fallback' };
let aiSettingsReady = Promise.resolve();
const AI_DEFAULT_MODELS = { openai: 'gpt-4o-mini', gemini: 'gemini-2.0-flash', claude: 'claude-3-5-haiku-latest', custom: '', 'his-mac': '' };
const HIS_MAC_DEFAULT_ENDPOINT = 'http://127.0.0.1:8787/v1/chat';
// Phải khớp SYSTEM_PROMPT trong mac-api/server.js; addon không gửi
// prompt này trong payload.
const AI_SYSTEM_PROMPT = 'Bạn là trợ lý hướng dẫn sử dụng VNPT Home&Clinic (homeclinic.vncare.vn) cho người dùng cuối tại phòng khám Việt Nam. Chỉ hướng dẫn thao tác nghiệp vụ (đăng ký khám/tiếp đón, khám bệnh, kê thuốc, viện phí, bán thuốc, gói khám, danh mục, báo cáo...). Không bịa menu của hệ thống khác; menu thật gồm Quản Lý Tiếp Đón, Quản Lý Khám Bệnh, Quản Lý Viện Phí, Quản Lý Bán Thuốc, Chăm Sóc Khách Hàng, Báo Cáo, Danh Mục Dịch Vụ Kỹ Thuật, Hệ Thống. Nội dung cấu hình/phân quyền/quản trị chỉ hướng dẫn khi chắc chắn, không chắc thì nhắn liên hệ quản trị Home&Clinic của phòng khám. Lỗi thuộc về hệ thống (máy chủ, kết nối, timeout, lỗi 500...) hãy nhắn liên hệ VNPT hỗ trợ kèm ảnh chụp màn hình. Trả lời tiếng Việt, ngắn gọn, theo từng bước. Không bịa đường dẫn menu hay tên chức năng nếu không chắc chắn; khi không chắc, nói rõ và gợi ý hỏi quản trị viên/VNPT hỗ trợ. Không yêu cầu người dùng cung cấp mật khẩu hay thông tin bệnh nhân.';

// ---- AI send gate ----
// Miss thường an toàn tự chuyển theo quyết định chủ dự án. Regex không
// bảo đảm bắt mọi tên riêng không nhãn, nên giao diện phải cảnh báo không
// nhập dữ liệu bệnh nhân; câu có dấu hiệu nhạy cảm bị chặn trước fetch.

// scrubSensitiveText/assessSensitive lấy từ sensitive-policy.js (cổng
// dùng chung ở đầu file); không định nghĩa bộ lọc riêng tại đây nữa.
// API key chỉ thuộc đúng một provider, và với API tùy chỉnh là đúng một
// endpoint. Đổi provider/endpoint mà không nhập key mới thì key cũ bị
// bỏ, không bao giờ được gửi sang nơi khác.
function aiKeyScope(provider, endpoint) {
  if (!provider) return '';
  return ['custom', 'his-mac'].includes(provider) ? `${provider}:${String(endpoint || '').trim().replace(/\/+$/, '')}` : provider;
}
function aiKeyMatchesScope(settings) {
  if (!settings?.key) return false;
  const scope = aiKeyScope(settings.provider, settings.endpoint);
  // Cấu hình cũ chưa có keyScope: coi key thuộc provider/endpoint đang lưu.
  return !settings.keyScope || settings.keyScope === scope;
}

// Bản thử Mac chỉ localhost HTTP; địa chỉ ngoài máy bắt buộc HTTPS để
// đợt tunnel sau không vô tình gửi khóa truy cập qua HTTP thường.
function validHisMacEndpoint(endpoint) {
  let parsed = null;
  try { parsed = new URL(endpoint); } catch (error) { return null; }
  const loopback = ['127.0.0.1', 'localhost', '[::1]'].includes(parsed.hostname);
  if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && loopback)) return null;
  if (parsed.username || parsed.password || parsed.search || parsed.hash) return null;
  return parsed;
}
// P2-001: optional_host_permissions https://*/* chỉ để Admin tự nhập
// endpoint AI tùy chỉnh/relay chưa biết trước; quyền thật được xin đúng
// một origin lúc lưu (hostPermissionPattern), không cấp sẵn mọi trang.
// Mẫu quyền Chrome khai trong manifest không có cổng (ví dụ
// http://127.0.0.1/*); xin đúng mẫu đó, không gắn :8787, để Chrome
// nhận là tập con của optional_host_permissions. Cổng vẫn giữ trong URL gọi.
function hostPermissionPattern(parsed) {
  return `${parsed.protocol}//${parsed.hostname}/*`;
}

async function askAiRaw(question) {
  const { provider, key, endpoint } = aiSettings;
  if (!aiKeyMatchesScope(aiSettings)) throw new Error('api-key-scope-mismatch');
  const model = aiSettings.model || AI_DEFAULT_MODELS[provider];
  // Chỉ đúng câu hỏi đã qua cổng an toàn: không route, popup, tiêu đề,
  // nhãn/giá trị ô hay ngữ cảnh màn hình.
  const confirmedText = question;
  let response;
  if (provider === 'his-mac') {
    // Payload chỉ có version + câu hỏi: không route, popup, nhãn/giá trị
    // ô, menu hay hồ sơ.
    if (restrictedTopic(confirmedText) || isSystemError(confirmedText) || clinicalTopic(confirmedText)) {
      throw new Error('his-mac-topic-blocked');
    }
    const parsed = validHisMacEndpoint(endpoint || HIS_MAC_DEFAULT_ENDPOINT);
    if (!parsed) throw new Error('his-mac-endpoint-invalid');
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), 50000) : null;
    try {
      response = await fetch(parsed.href, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
        body: JSON.stringify({ version: 1, question: confirmedText }),
        ...(controller ? { signal: controller.signal } : {}),
      });
    } finally { if (timer) clearTimeout(timer); }
    const data = await response.json().catch(() => null);
    if (!response.ok || !data?.ok || typeof data.answer !== 'string') throw new Error('his-mac-unavailable');
    // Server bản thử luôn menuPath=null vì chưa có ánh xạ menu đã xác minh
    // cho đáp án AI; không nhận/gắn Highlight từ chữ AI tự sinh.
    return data.answer.trim() || 'AI không trả nội dung.';
  }
  if (provider === 'gemini') {
    response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({ systemInstruction: { parts: [{ text: AI_SYSTEM_PROMPT }] }, contents: [{ parts: [{ text: confirmedText }] }] }),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data?.error?.message || response.status);
    return data.candidates?.[0]?.content?.parts?.map((part) => part.text).join('') || 'AI không trả nội dung.';
  }
  if (provider === 'claude') {
    response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
      body: JSON.stringify({ model, max_tokens: 1024, system: AI_SYSTEM_PROMPT, messages: [{ role: 'user', content: confirmedText }] }),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data?.error?.message || response.status);
    return data.content?.map((part) => part.text || '').join('') || 'AI không trả nội dung.';
  }
  const url = provider === 'custom' ? endpoint : 'https://api.openai.com/v1/chat/completions';
  if (!url) throw new Error('missing-endpoint');
  if (provider === 'custom' && new URL(url).protocol !== 'https:') throw new Error('endpoint-must-be-https');
  response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify({ model, messages: [{ role: 'system', content: AI_SYSTEM_PROMPT }, { role: 'user', content: confirmedText }] }),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data?.error?.message || response.status);
  return data.choices?.[0]?.message?.content || 'AI không trả nội dung.';
}

const AI_UNVERIFIED_LABEL = 'Đáp án AI chưa xác minh — kho Home&Clinic chưa có dữ liệu đã kiểm chứng cho nội dung này, anh/chị đối chiếu lại trên màn hình thật trước khi làm theo.';
async function askAi(question) {
  // Cổng cuối trước mọi fetch, mọi nhà cung cấp (kể cả gọi trực tiếp):
  // nghi nhạy cảm/bí mật là dừng, không gửi bản đã che thay câu gốc.
  if (assessSensitive(question).blocked) throw new Error('sensitive-blocked');
  const text = await askAiRaw(question);
  if (!String(text || '').trim() || String(text).trim() === 'AI không trả nội dung.') {
    return 'AI không trả nội dung.';
  }
  // P1-008: server trả verified:false và AI trực tiếp cũng không có kho
  // đã kiểm chứng kèm theo; nhãn nằm trong chính đáp án người dùng thấy.
  return String(text).startsWith(AI_UNVERIFIED_LABEL) ? text : `${AI_UNVERIFIED_LABEL}\n\n${text}`;
}

(function initAiSettings() {
  const providerEl = document.getElementById('ai-provider');
  if (!providerEl) return;
  const keyEl = document.getElementById('ai-key');
  const modelEl = document.getElementById('ai-model');
  const endpointEl = document.getElementById('ai-endpoint');
  const endpointRow = document.getElementById('ai-endpoint-row');
  const modeEl = document.getElementById('ai-mode');
  const aiStatusEl = document.getElementById('ai-config-status');
  // Trang thai cau hinh AI cho Admin: chi nha cung cap + da luu key
  // hay chua, khong bao gio hien key dang ro. Cau hinh da luu trong
  // storage duoc giu nguyen khi mo lai panel (1.9.19 khoi phuc muc
  // Cau hinh AI ro rang, bo details long nhau lam Admin khong thay).
  const renderAiConfigStatus = () => {
    if (!aiStatusEl) return;
    aiStatusEl.textContent = aiSettings.provider
      ? `Đã lưu cấu hình AI: ${aiSettings.provider}${aiSettings.key ? ' (đã lưu key trên máy này, không hiện lại)' : ' (chưa có key)'}.`
      : 'Chưa lưu cấu hình AI.';
  };
  const syncEndpoint = () => {
    endpointRow.style.display = ['custom', 'his-mac'].includes(providerEl.value) ? 'flex' : 'none';
    if (providerEl.value === 'his-mac' && !endpointEl.value.trim()) endpointEl.value = HIS_MAC_DEFAULT_ENDPOINT;
    modelEl.disabled = providerEl.value === 'his-mac';
    modeEl.disabled = providerEl.value === 'his-mac';
    if (providerEl.value === 'his-mac') modeEl.value = 'fallback';
  };
  providerEl.addEventListener('change', () => {
    syncEndpoint();
    // Không để key vừa gõ/key đã lưu của provider cũ trông như dùng tiếp.
    keyEl.value = '';
    keyEl.placeholder = providerEl.value && aiSettings.key
      && aiKeyScope(providerEl.value, endpointEl.value.trim()) === (aiSettings.keyScope || aiKeyScope(aiSettings.provider, aiSettings.endpoint))
      ? 'Đã lưu trên máy này — nhập mới nếu muốn thay'
      : 'Nhập API key của nhà cung cấp này';
  });
  try {
    aiSettingsReady = new Promise((resolve) => chrome.storage?.local.get('hisChatbotAiSettings', (items) => {
      if (items && items.hisChatbotAiSettings) {
        aiSettings = { ...aiSettings, ...items.hisChatbotAiSettings };
        providerEl.value = aiSettings.provider || '';
        keyEl.value = '';
        if (aiSettings.key) keyEl.placeholder = 'Đã lưu trên máy này — nhập mới nếu muốn thay';
        modelEl.value = aiSettings.model || '';
        endpointEl.value = aiSettings.endpoint || '';
        modeEl.value = aiSettings.mode || 'fallback';
        syncEndpoint();
      }
      renderAiConfigStatus();
      resolve();
    }));
  } catch (error) { /* keep defaults */ }
  document.getElementById('ai-save').addEventListener('click', async () => {
    // P1-006: handler tự kiểm phiên Admin (Authenticator chỉ che giao
    // diện, không phải authorization máy chủ; nhưng gọi trực tiếp handler
    // khi chưa mở phiên cũng không lưu được cấu hình).
    if (!adminUnlocked()) {
      appendChat('Home&Clinic', 'Cấu hình AI/API chỉ dùng ở chế độ Admin. Chưa lưu gì.');
      return;
    }
    const provider = providerEl.value;
    const endpoint = endpointEl.value.trim() || (provider === 'his-mac' ? HIS_MAC_DEFAULT_ENDPOINT : '');
    if (['custom', 'his-mac'].includes(provider)) {
      let parsed = null;
      if (provider === 'his-mac') parsed = validHisMacEndpoint(endpoint || HIS_MAC_DEFAULT_ENDPOINT);
      else { try { parsed = new URL(endpoint); } catch (error) { parsed = null; } }
      if (!parsed || (provider === 'custom' && parsed.protocol !== 'https:')) {
        appendChat('Home&Clinic', provider === 'his-mac'
          ? 'Địa chỉ API trên máy phải là HTTP localhost hoặc HTTPS hợp lệ, không kèm tài khoản/query. Chưa lưu cấu hình.'
          : 'Endpoint tùy chỉnh phải là địa chỉ HTTPS hợp lệ. Chưa lưu cấu hình AI.');
        return;
      }
      let granted = false;
      try { granted = await chrome.permissions.request({ origins: [hostPermissionPattern(parsed)] }); } catch (error) { granted = false; }
      if (!granted) {
        appendChat('Home&Clinic', 'Bạn chưa cấp quyền cho endpoint tùy chỉnh nên chưa lưu cấu hình AI.');
        return;
      }
    }
    const scope = aiKeyScope(provider, endpoint);
    const previousScope = aiSettings.keyScope || aiKeyScope(aiSettings.provider, aiSettings.endpoint);
    const enteredKey = keyEl.value.trim();
    // Ô trống chỉ giữ key cũ khi provider/endpoint không đổi; đổi phạm vi
    // mà không nhập key mới thì key cũ bị xóa khỏi cấu hình.
    const key = !provider ? '' : enteredKey
      || (scope && scope === previousScope ? aiSettings.key || '' : '');
    aiSettings = {
      provider, key, keyScope: key ? scope : '',
      model: provider === 'his-mac' ? '' : modelEl.value.trim(),
      endpoint, mode: provider === 'his-mac' ? 'fallback' : modeEl.value,
    };
    keyEl.value = '';
    keyEl.placeholder = aiSettings.key
      ? 'Đã lưu trên máy này — nhập mới nếu muốn thay'
      : 'Nhập API key của nhà cung cấp này';
    try { chrome.storage?.local.set({ hisChatbotAiSettings: aiSettings }); } catch (error) { /* ignore */ }
    renderAiConfigStatus();
    appendChat('Home&Clinic', aiSettings.provider && aiSettings.key
      ? 'Đã lưu cấu hình AI. Câu chưa có trong kho sẽ tự chuyển AI; không nhập dữ liệu bệnh nhân, popup không tự gửi.'
      : aiSettings.provider
        ? 'Đã đổi nhà cung cấp hoặc endpoint nên API key cũ không được dùng lại và đã bị xóa khỏi cấu hình. Bạn nhập API key của nhà cung cấp này rồi lưu lại nhé.'
        : 'Đã tắt AI hỗ trợ và xóa API key đã lưu. Chatbot chỉ trả lời theo kho kiến thức nội bộ.');
  });
})();

// ---- Home&Clinic - Chatbot UI: Screen Intelligence, clear chat, settings ----
(function initScreenIntelligence() {
  const button = document.getElementById('btn-analyze');
  if (!button) return;
  const status = document.getElementById('screen-status');
  const setStatus = (text, cls) => { status.textContent = text; status.className = 'badge ' + cls; };
  button.addEventListener('click', async () => {
    if (!adminUnlocked()) { setStatus('Chỉ dùng ở chế độ Admin', 'err'); return; }
    button.disabled = true;
    button.textContent = 'Đang phân tích...';
    setStatus('Đang phân tích', 'warn');
    try {
      const tab = await findHisTab();
      if (!tab || !tab.id) throw new Error('no-his-tab');
      // Chỉ nút này mới xin đếm cấu trúc; title luôn rỗng theo thiết kế
      // content script nên phần không nhận diện được dùng module.
      const response = await sendHisMessage(tab, { type: 'his-chatbot-analyze-screen', structure: true, diagnostic: true });
      if (!response || !response.ok) throw new Error('no-response');
      const d = response.data;
      const recognized = recognizeHisRoute(d.route, d.navLabels); const entry = recognized.entry; // truoc day bo navLabels nen nut Phan tich mat du phong nhan
      hisCurrentScreen = { ...d, ...recognized }; renderScreenDiagnostic(hisCurrentScreen);
      document.getElementById('screen-module').innerHTML = entry
        ? `<b>Chức năng:</b> ${escapeHtml(entry.title)}<br><b>Menu:</b> ${escapeHtml(entry.menuPath.join(' → '))}`
        : `<b>Module:</b> ${escapeHtml(d.module || 'chưa rõ')}`;
      document.getElementById('stat-forms').textContent = d.forms ?? '—';
      document.getElementById('stat-inputs').textContent = d.inputs ?? '—';
      document.getElementById('stat-buttons').textContent = d.buttons ?? '—';
      document.getElementById('stat-tables').textContent = d.tables ?? '—';
      document.getElementById('screen-time').textContent =
        `Phân tích lúc ${d.at} (${d.elapsedMs} ms). Chỉ đếm cấu trúc giao diện, không đọc dữ liệu bệnh nhân.`;
      setStatus(entry ? 'Đã nhận diện chức năng' : 'Đã nhận diện màn hình', 'ok');
    } catch (error) {
      setStatus('Chưa nhận diện được', 'err');
      document.getElementById('screen-time').textContent =
        'Chưa đọc được màn hình Home&Clinic. Bạn mở tab Home&Clinic (đã đăng nhập), tải lại trang một lần rồi phân tích lại nhé.';
    } finally {
      button.disabled = false;
      button.textContent = 'Phân tích màn hình';
    }
  });
  const copyDiagnosticButton = document.getElementById('btn-copy-nav-diagnostic');
  if (copyDiagnosticButton) copyDiagnosticButton.addEventListener('click', async () => {
    if (!adminUnlocked()) return;
    const ok = await copyNavDiagnostic();
    document.getElementById('screen-time').textContent = ok
      ? 'Đã chép chẩn đoán menu đã lọc. Gửi bản chép này để kiểm selector; không có nội dung trang/bệnh nhân/route.'
      : 'Chưa chép được tự động. Bấm Phân tích màn hình lại rồi thử Chép chẩn đoán menu.';
  });
  const feedbackButton = document.getElementById('btn-feedback-export');
  if (feedbackButton) feedbackButton.addEventListener('click', async () => {
    // File xuất chứa cả học liệu chưa phân loại nên chỉ phiên Admin;
    // dữ liệu đã lưu giữ nguyên khi người thường bấm nút.
    if (!adminUnlocked()) {
      appendChat('Home&Clinic', 'Xuất góp ý và học liệu chỉ dùng ở chế độ Admin. Dữ liệu đã lưu vẫn giữ nguyên trên máy này.');
      return;
    }
    const data = await chrome.storage.local.get(['hisFeedback','hisLearned','hisLearnedFiles']);
    const list = { feedback: scrubLegacyFeedback(data.hisFeedback), learned: data.hisLearned || [], learnedFiles: data.hisLearnedFiles || [] };
    const blob = new Blob([JSON.stringify(list, null, 2)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
    a.download = 'his-chatbot-gop-y.json'; a.click();
  });
  const clearButton = document.getElementById('btn-clear-chat');
  if (clearButton) {
    clearButton.addEventListener('click', () => {
      const log = $('chat-log');
      finishAllChatTypewriters();
      chatMessages.clear(); setReplyTo(null); clearChatContext();
      void clearHisHighlight();
      log.innerHTML = `<p class="chat-msg" id="chat-greeting"><b>Home&Clinic:</b> Xin chào, bạn cần hướng dẫn thao tác nào?</p>`;
    });
  }
  const settingsButton = document.getElementById('btn-settings');
  const dropdown = document.getElementById('settings-dropdown');
  if (settingsButton && dropdown) {
    const setOpen = (open) => {
      dropdown.classList.toggle('open', open);
      settingsButton.setAttribute('aria-expanded', String(open));
    };
    settingsButton.addEventListener('click', (event) => {
      event.stopPropagation();
      setOpen(!dropdown.classList.contains('open'));
    });
    document.addEventListener('click', (event) => {
      if (dropdown.classList.contains('open') && !dropdown.contains(event.target)) setOpen(false);
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') setOpen(false);
    });
  }
})();

// Hàng chờ phản hồi: unanswered.js nạp sau file này nên chỉ truy cập
// HisUnanswered lúc người dùng bấm. Tự gửi công khai khi phát sinh;
// gửi thủ công chỉ trong Admin sau xem trước đúng nội dung.
let feedbackPreviewIds = [];
let feedbackPreviewPayload = null;
async function refreshFeedbackQueue() {
  const summary = $('feedback-summary');
  if (!summary) return;
  if (!adminUnlocked()) {
    // Không dựng/hiện payload phản hồi ngoài phiên Admin (P1-006).
    feedbackPreviewIds = []; feedbackPreviewPayload = null;
    summary.textContent = '';
    const payload = $('feedback-payload'); if (payload) { payload.hidden = true; payload.textContent = ''; }
    return;
  }
  const queue = globalThis.HisUnanswered;
  if (!queue?.listFeedback) { summary.textContent = 'Chưa gửi được phản hồi lúc này.'; return; }
  const items = await queue.listFeedback();
  const pending = items.filter((item) => item.status !== 'suspect');
  const suspect = items.length - pending.length;
  summary.textContent = items.length
    ? `${pending.length} phản hồi chờ gửi · ${suspect} nghi nhạy cảm chỉ trên máy · ${items.length} mục`

    : 'Chưa có phản hồi nào trong hàng chờ.';
  const payload = $('feedback-payload');
  feedbackPreviewPayload = queue.previewFeedback ? await queue.previewFeedback()
    : { version: 1, feedback: pending.slice(0, 20) };
  feedbackPreviewIds = (feedbackPreviewPayload.feedback || []).map((item) => item.feedback_id);
  payload.hidden = !feedbackPreviewIds.length;
  payload.textContent = feedbackPreviewIds.length
    ? JSON.stringify(feedbackPreviewPayload, null, 2) : '';
  const send = $('feedback-send');
  send.disabled = !adminUnlocked() || !pending.length;
  send.textContent = !adminUnlocked() ? 'Gửi phản hồi (cần mở Admin)'
      : !pending.length ? 'Gửi phản hồi (không có mục gửi được)'
        : `Gửi ${feedbackPreviewIds.length} phản hồi đã xem`;
}
(function initFeedbackQueueUi() {
  const refresh = $('feedback-refresh');
  const send = $('feedback-send');
  if (!refresh || !send) return;
  refresh.addEventListener('click', () => refreshFeedbackQueue());
  $('btn-settings')?.addEventListener('click', () => refreshFeedbackQueue());
  send.addEventListener('click', async () => {
    const queue = globalThis.HisUnanswered;
    if (!queue?.sendFeedback || !feedbackPreviewIds.length) return;
    send.disabled = true;
    const result = await queue.sendFeedback({ confirmed: true, payload: feedbackPreviewPayload });
    $('feedback-status').textContent = result?.ok
      ? 'Đã gửi lô phản hồi tới trung gian đã cấu hình; mục trung gian nhận hoặc đã có đã rời hàng chờ.'
      : result?.reason === 'not-configured'
        ? 'Chưa cấu hình relay nên phản hồi vẫn chỉ trên máy này.'
        : 'Chưa gửi được, hàng chờ giữ nguyên để thử lại với cùng mã phản hồi, không tạo bản trùng.';
    await refreshFeedbackQueue();
  });
})();
