// Hàng chờ câu chưa trả lời (ghép từ v1.4.2 local lên 1.8.0-test).
//
// Chỉ ghi câu của người dùng khi kết quả kho là miss thật (status đặt tại
// nhánh sinh kết quả trong chatbot.js). Không ghi câu đã trả lời, hỏi lại/
// mơ hồ, cấu hình/tài khoản/hệ thống (blocked), phiên Admin, bí mật/xác thực, câu
// quá ngắn/chung chung, popup nguyên văn, hay popup tự thấy không có câu
// hỏi. Ngoại lệ 1.9.8: popup lỗi người dùng bấm đọc mà kho chưa có hướng
// dẫn thì tự ghi (đã lọc) + tự gửi Admin qua autoSendPending, không bắt
// người dùng bấm gửi; relay chưa cấu hình thì nằm hàng chờ trên máy.
//
// Câu được che dữ liệu nhạy cảm trước khi lưu trên máy này. Câu nghi nhạy
// cảm không bao giờ được gửi đồng bộ: chỉ xuất file hoặc xóa để Admin xử
// lý tay. Không tự xóa theo thời hạn; tối đa 200 mục, đầy thì không thêm
// mục mới và giao diện báo đầy, không xóa âm thầm mục chưa gửi.
//
// Phản hồi người dùng (feedback, 1.8.7-test) nằm ở hàng chờ RIÊNG trên máy
// này (tối đa 50), qua đúng bộ che/cổng nhạy cảm ở trên. Từ 1.9.14 lỗi,
// câu chưa có và phản hồi tự gửi qua endpoint công khai của relay mặc
// định, không cần Admin/cấu hình/mã đồng bộ; relay validate + lọc lại +
// rate-limit + khử trùng Sheet. Phản hồi nghi nhạy cảm chỉ ở lại trên máy
// và không bao giờ tự thành tri thức.
//
// 1.9.9: kiến thức Admin dạy qua luồng chat “học” nằm hàng chờ RIÊNG,
// cùng mã ghi nhận cho câu hỏi → hướng dẫn → hủy để relay/Apps Script
// upsert đúng một dòng Sheet. Chỉ phiên Admin mới gửi; relay chưa cấu
// hình/lỗi thì giữ bản mới nhất trên máy và tự thử lại, không báo khống.
// Dòng Sheet vẫn Duyệt học=Chưa duyệt cho tới khi Admin duyệt trên Sheet.
(function () {
  'use strict';

  const QUEUE_KEY = 'hisUnansweredQueueV1';
  const RELAY_KEY = 'hisUnansweredRelayV1';
  const FEEDBACK_KEY = 'hisFeedbackQueueV1';
  const KNOWLEDGE_KEY = 'hisKnowledgeQueueV1';
  // Home&Clinic một link dùng chung homeclinic.vncare.vn; chỉ đính
  // tên user hiển thị trên web (accountName) vào thông báo.
  // Tên tài khoản chỉ đính kèm thông báo hỗ trợ/lỗi/phản hồi
  // gửi Admin (Telegram/Sheet), không gửi AI. Lọc chặt: nhãn hiển thị ngắn,
  // không email/mã số dài/bí mật/dữ liệu định danh theo nhãn.
  const cleanAccountName = (value) => {
    const text = String(value ?? '').replace(/\s+/g, ' ').trim();
    if (!text || text.length > 80 || /[\u0000-\u001f\u007f@]/.test(text)) return '';
    if (!/^[\p{L}\p{M}0-9][\p{L}\p{M}0-9 ._-]*$/u.test(text)) return '';
    if (!/[\p{L}]/u.test(text) || /\d{6,}/.test(text)) return '';
    return POLICY.assessSensitive(text).blocked ? '' : text;
  };
  // URL relay mac dinh dong goi san (khong phai secret): may nguoi dung
  // gui Nho admin ngay, khong mo Admin/nhap cau hinh. Token chi o Cloudflare.
  const DEFAULT_RELAY_URL = 'https://his-ai-support-relay.vinhdh-bdg.workers.dev/';
  const MAX_ITEMS = 200;
  const MAX_QUESTION = 500;
  const MAX_BATCH = 20;
  const MAX_FEEDBACK = 50;
  const MAX_FEEDBACK_BATCH = 20;
  const MAX_FEEDBACK_ANSWER = 2000;
  const MAX_FEEDBACK_COMMENT = 1000;
  const MAX_KNOWLEDGE = 200;
  const MAX_KNOWLEDGE_GUIDE = 5000;
  // Relay chặn body 64 KB; lô phản hồi dừng sớm hơn để 20 mục dài không
  // kẹt hàng chờ vì lỗi 413 (mục còn lại đi lô sau).
  const MAX_FEEDBACK_BODY_BYTES = 60 * 1024;
  const FEEDBACK_TYPES = [
    { id: 'useful', label: 'Hữu ích' },
    { id: 'wrong', label: 'Sai' },
    { id: 'incomplete', label: 'Chưa đầy đủ' },
    { id: 'not-found', label: 'Không tìm thấy nội dung' },
    { id: 'wrong-menu', label: 'Gợi ý menu không đúng' },
    { id: 'other', label: 'Khác' },
  ];

  const cleanText = (value) => String(value ?? '').replace(/\s+/g, ' ').trim();
  const noAccentText = (value) => cleanText(value).toLocaleLowerCase('vi-VN')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
  const normalizeForDedup = (value) => noAccentText(value)
    .replace(/[^a-z0-9]+/g, ' ').replace(/\s+/g, ' ').trim();
  const msgCodeOfText = (value) => {
    const match = String(value || '').toUpperCase().match(/MSG\s?(\d+)/);
    return match ? `MSG${match[1]}` : '';
  };

  // ---- Che dữ liệu nhạy cảm: cổng dùng chung 1.9.4 (P0-008) ----
  // sensitive-policy.js nạp trước file này (sidepanel + test); không còn
  // bộ lọc riêng của hàng chờ. Thiếu policy là lỗi đóng gói, dừng rõ ràng
  // thay vì chạy với bộ lọc yếu hơn.
  const POLICY = globalThis.HisSensitivePolicy;
  if (!POLICY) throw new Error('Thiếu sensitive-policy.js: không mở hàng chờ với bộ lọc riêng.');
  const { scrubQuestion, suspectSignals, hasSecret, assessSensitive } = POLICY;

  const GENERIC_WORDS = new Set(('toi minh ban anh chi em dang gap bi loi hong khong duoc nay do roi ro chua biet giup hoi cach lam sao nhu the nao gi khi o dau a oi can muon xin vui long cho thang').split(' '));
  const contentWords = (question) => normalizeForDedup(question).split(' ')
    .filter((word) => word.length > 1 && !GENERIC_WORDS.has(word));
  const isSpecificQuestion = (question) => Boolean(msgCodeOfText(question))
    || contentWords(question).length >= 3;
  const isRecordableQuestion = (question) => Boolean(msgCodeOfText(question))
    || (normalizeForDedup(question).length >= 8 && contentWords(question).length >= 2);

  // Hash ổn định của câu đã che + loại câu, không chứa nội dung thô.
  function cyrb53(text, seed) {
    let h1 = 0xdeadbeef ^ seed;
    let h2 = 0x41c6ce57 ^ seed;
    for (let i = 0; i < text.length; i++) {
      const ch = text.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return [h2 >>> 0, h1 >>> 0];
  }
  function stableHash(input) {
    return [...cyrb53(input, 0), ...cyrb53(input, 0x9e3779b9)]
      .map((n) => n.toString(16).padStart(8, '0')).join('');
  }
  function stableId(kind, scrubbedQuestion) {
    return stableHash(`${kind}\n${normalizeForDedup(scrubbedQuestion)}`);
  }

  function buildItem({ question, kind, menu, field, msgCode, appVersion, now, accountName, support }) {
    const scrubbed = scrubQuestion(question);
    const suspect = [question, menu || '', field || '']
      .some((value) => assessSensitive(value).suspect);
    const at = new Date(now ?? Date.now()).toISOString();
    const safeKind = kind === 'error' ? 'error' : 'guide';
    const text = scrubbed.text.slice(0, MAX_QUESTION);
    return {
      id: stableId(support ? 'support' : safeKind, text),
      question: text,
      kind: safeKind,
      menu: scrubQuestion(menu || '').text.slice(0, 160),
      field: scrubQuestion(field || '').text.slice(0, 120),
      msgCode: msgCodeOfText(msgCode) || msgCodeOfText(text),
      appVersion: String(appVersion || ''),
      firstAt: at,
      lastAt: at,
      count: 1, accountName: cleanAccountName(accountName), support: !!support, notifyRetry: false,
      status: suspect ? 'suspect' : 'pending',
    };
  }

  // Khử trùng theo câu đã che không dấu + loại (chính là id). Đầy 200 thì
  // không thêm mục mới, không xóa âm thầm mục chưa gửi; câu trùng vẫn
  // tăng số lần. Nghi nhạy cảm chỉ nâng lên, không bao giờ hạ xuống.
  function enqueue(items, item) {
    const list = [...items];
    const at = list.findIndex((entry) => entry.id === item.id);
    if (at >= 0) {
      const old = list[at];
      list[at] = {
        ...old,
        menu: old.menu || item.menu,
        field: old.field || item.field,
        msgCode: old.msgCode || item.msgCode,
        appVersion: item.appVersion || old.appVersion,
        accountName: item.accountName || old.accountName || '',
        lastAt: item.lastAt,
        count: (old.count || 1) + 1,
        status: old.status === 'suspect' || item.status === 'suspect' ? 'suspect' : 'pending',
      };
      return { items: list, item: list[at], duplicate: true, full: false };
    }
    if (list.length >= MAX_ITEMS) return { items: list, item: null, duplicate: false, full: true };
    list.push(item);
    return { items: list, item, duplicate: false, full: false };
  }

  // Hợp đồng với trung gian: câu nghi nhạy cảm luôn bị loại khỏi lô.
  function buildPayload(items, { includeSupport = false } = {}) {
    return {
      version: 1,
      items: items.filter((item) => item.status === 'pending'
          && (includeSupport ? item.support : !item.support)).slice(0, MAX_BATCH)
        .map((item) => ({
          id: item.id, question: item.question, kind: item.kind,
          menu: item.menu || '', field: item.field || '', msgCode: item.msgCode || '',
          appVersion: item.appVersion || '', accountName: cleanAccountName(item.accountName), support: !!item.support,
          notifyRetry: item.notifyRetry === true, firstAt: item.firstAt,
          lastAt: item.lastAt, count: item.count || 1,
        })),
    };
  }

  // ---- Phản hồi người dùng ----
  // Câu/đáp án/mô tả (và menu/tham chiếu) đều qua scrubQuestion trước khi
  // lưu; bản chưa che không bao giờ vào hàng chờ. Bí mật/xác thực bị chặn
  // hẳn (kể cả chỉ nhắc "mật khẩu" — cùng cổng hasSecret của hàng chờ câu
  // chưa trả lời). Nghi nhạy cảm ở bất cứ trường nào thì bản ghi là
  // 'suspect' và không vào payload gửi ngoài. feedback_id ổn định từ loại +
  // câu/đáp án/mô tả ĐÃ CHE (không dấu, có ranh giới trường) nên bấm lại
  // cùng phản hồi hoặc gửi lại sau lỗi mạng không sinh dòng trùng;
  // request_id chính là feedback_id.
  function buildFeedbackRecord({
    type, question, answer, comment, relatedMenu, knowledgeReference, appVersion, now, accountName,
  } = {}) {
    if (!FEEDBACK_TYPES.some((entry) => entry.id === type)) {
      return { ok: false, reason: 'invalid-type' };
    }
    const raw = {
      question: String(question ?? ''),
      answer: String(answer ?? ''),
      comment: String(comment ?? ''),
      menu: Array.isArray(relatedMenu)
        ? relatedMenu.filter(Boolean).join(' > ')
        : String(relatedMenu ?? ''),
      reference: String(knowledgeReference ?? ''),
    };
    if (Object.values(raw).some((value) => hasSecret(value))) {
      return { ok: false, reason: 'secret' };
    }
    const scrubbed = Object.fromEntries(
      Object.entries(raw).map(([key, value]) => [key, scrubQuestion(value)]));
    const userQuestion = scrubbed.question.text.slice(0, MAX_QUESTION);
    if (!userQuestion) return { ok: false, reason: 'empty-question' };
    const aiAnswer = scrubbed.answer.text.slice(0, MAX_FEEDBACK_ANSWER);
    const userComment = scrubbed.comment.text.slice(0, MAX_FEEDBACK_COMMENT);
    const suspect = Object.values(raw).some((value) => assessSensitive(value).suspect);
    const feedbackId = stableHash(['feedback', type,
      normalizeForDedup(userQuestion), normalizeForDedup(aiAnswer),
      normalizeForDedup(userComment)].join('\n'));
    return {
      ok: true,
      record: {
        feedback_id: feedbackId,
        request_id: feedbackId,
        created_at: new Date(now ?? Date.now()).toISOString(),
        addon_version: String(appVersion || ''),
        feedback_type: type,
        user_question: userQuestion,
        ai_answer: aiAnswer,
        user_comment: userComment,
        related_menu: scrubbed.menu.text.slice(0, 200),
        knowledge_reference: scrubbed.reference.text.slice(0, 120),
        processing_status: 'NEW',
        admin_note: '', accountName: cleanAccountName(accountName),
        resolution: '', notifyRetry: false,
        status: suspect ? 'suspect' : 'pending',
      },
    };
  }

  // Chỉ giữ đúng trường của hợp đồng khi đọc lại từ storage; trạng thái xử
  // lý của hàng chờ trên máy luôn là NEW, ghi chú/kết quả Admin không nằm ở
  // addon. Nghi nhạy cảm chỉ giữ nguyên, không tự hạ xuống.
  function sanitizeFeedback(value) {
    if (!Array.isArray(value)) return [];
    return value.filter((record) => record
      && typeof record.feedback_id === 'string' && record.feedback_id
      && typeof record.user_question === 'string' && record.user_question.trim()
      && FEEDBACK_TYPES.some((entry) => entry.id === record.feedback_type))
      .slice(0, MAX_FEEDBACK).map((record) => {
        // 1.9.4: che lại khi ĐỌC (dữ liệu cũ trước cổng chung không được
        // đi tiếp nguyên văn ra payload/export); chỉ nâng suspect, không
        // hạ, không xóa bản ghi cũ khỏi storage.
        const fields = {
          user_question: [record.user_question, MAX_QUESTION],
          ai_answer: [String(record.ai_answer || ''), MAX_FEEDBACK_ANSWER],
          user_comment: [String(record.user_comment || ''), MAX_FEEDBACK_COMMENT],
          related_menu: [String(record.related_menu || ''), 200],
          knowledge_reference: [String(record.knowledge_reference || ''), 120],
        };
        const suspect = record.status === 'suspect'
          || Object.values(fields).some(([text]) => assessSensitive(text).blocked);
        const scrubbed = Object.fromEntries(Object.entries(fields)
          .map(([key, [text, max]]) => [key, scrubQuestion(text).text.slice(0, max)]));
        return {
          feedback_id: record.feedback_id,
          request_id: record.feedback_id,
          created_at: String(record.created_at || ''),
          addon_version: String(record.addon_version || ''),
          feedback_type: record.feedback_type,
          ...scrubbed,
          processing_status: 'NEW',
          admin_note: '', accountName: cleanAccountName(record.accountName),
          resolution: '', notifyRetry: record.notifyRetry === true,
          status: suspect ? 'suspect' : 'pending',
        };
      });
  }
  // Hợp đồng với relay: phản hồi nghi nhạy cảm luôn bị loại, trường status
  // nội bộ không gửi, tối đa 20 mục và dừng trước giới hạn body của relay
  // (luôn gửi được ít nhất mục đầu tiên).
  function buildFeedbackPayload(records) {
    const byteLength = (text) => (typeof TextEncoder !== 'undefined'
      ? new TextEncoder().encode(text).length : text.length);
    const feedback = [];
    for (const record of records.filter((entry) => entry.status === 'pending')) {
      if (feedback.length >= MAX_FEEDBACK_BATCH) break;
      const { status, ...item } = record;
      if (feedback.length
        && byteLength(JSON.stringify({ version: 1, feedback: [...feedback, item] }))
          > MAX_FEEDBACK_BODY_BYTES) break;
      feedback.push(item);
    }
    return { version: 1, feedback };
  }

  // ---- Kiến thức Admin dạy (1.9.9) ----
  const KNOWLEDGE_STATUSES = new Set(['Đang xử lý', 'Đã bổ sung hướng dẫn', 'Không xử lý']);
  const KNOWLEDGE_STAGES = new Set(['question', 'guide', 'cancel']);
  function buildKnowledgeRecord({ id, question, guide = '', status, stage,
    appVersion, now, revision = 1, createdAt, accountName } = {}) {
    const rawQuestion = String(question ?? '');
    const rawGuide = String(guide ?? '');
    if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(String(id || ''))) {
      return { ok: false, reason: 'invalid-id' };
    }
    if (assessSensitive(rawQuestion).blocked || assessSensitive(rawGuide).blocked) {
      return { ok: false, reason: 'sensitive' };
    }
    const cleanQuestion = cleanText(rawQuestion);
    const cleanGuide = rawGuide.replace(/\r\n?/g, '\n').trim();
    if (!cleanQuestion || cleanQuestion.length > MAX_QUESTION) {
      return { ok: false, reason: 'invalid-question' };
    }
    if (cleanGuide.length > MAX_KNOWLEDGE_GUIDE) return { ok: false, reason: 'guide-too-long' };
    if (!KNOWLEDGE_STATUSES.has(status) || !KNOWLEDGE_STAGES.has(stage)) {
      return { ok: false, reason: 'invalid-state' };
    }
    if (stage === 'guide' && !cleanGuide) return { ok: false, reason: 'empty-guide' };
    const at = new Date(now ?? Date.now()).toISOString();
    return { ok: true, record: {
      id: String(id), question: cleanQuestion, guide: cleanGuide, status, stage,
      accountName: cleanAccountName(accountName),
      appVersion: String(appVersion || ''), createdAt: createdAt || at, updatedAt: at,
      revision: Math.max(1, Number(revision) || 1), sentRevision: 0, attemptUnknown: false,
    } };
  }
  function sanitizeKnowledge(value) {
    if (!Array.isArray(value)) return [];
    return value.slice(0, MAX_KNOWLEDGE).flatMap((record) => {
      if (!record || assessSensitive(record.question || '').blocked
          || assessSensitive(record.guide || '').blocked) return [];
      const built = buildKnowledgeRecord({ ...record, now: Date.parse(record.updatedAt) || Date.now() });
      if (!built.ok) return [];
      return [{ ...built.record,
        createdAt: String(record.createdAt || built.record.createdAt),
        sentRevision: Math.max(0, Number(record.sentRevision) || 0),
        attemptUnknown: Boolean(record.attemptUnknown) }];
    });
  }
  function buildKnowledgePayload(records) {
    return { version: 1, knowledge: records
      .filter((record) => record.revision > record.sentRevision)
      .slice(0, MAX_BATCH)
      .map((record) => ({
        id: record.id, question: record.question, guide: record.guide,
        status: record.status, stage: record.stage, appVersion: record.appVersion,
        accountName: cleanAccountName(record.accountName),
        createdAt: record.createdAt, updatedAt: record.updatedAt,
        revision: record.revision, notify: record.stage === 'guide',
      })) };
  }

  function toMarkdown(items) {
    const lines = ['# Câu chưa trả lời — Home&Clinic - Chatbot', '',
      'Nội dung đã che dữ liệu nhạy cảm trước khi lưu. Câu ghi "nghi nhạy cảm" không được gửi đồng bộ.', ''];
    for (const item of items) {
      lines.push(`## ${item.question}`, '',
        `- Loại: ${item.kind === 'error' ? 'lỗi' : 'hướng dẫn'}${item.status === 'suspect' ? ' · nghi nhạy cảm' : ''}`,
        ...(item.menu ? [`- Menu: ${item.menu}`] : []),
        ...(item.field ? [`- Ô đang nhập: ${item.field}`] : []),
        ...(item.msgCode ? [`- Mã MSG: ${item.msgCode}`] : []),
        `- Số lần hỏi: ${item.count || 1} · lần đầu ${item.firstAt} · lần cuối ${item.lastAt} · bản ${item.appVersion || 'không rõ'}`,
        `- ID: ${item.id}`, '');
    }
    return lines.join('\n');
  }
  const toJson = (items) => JSON.stringify({ version: 1, items }, null, 2);

  function sanitizeItems(value) {
    if (!Array.isArray(value)) return [];
    return value.filter((item) => item && typeof item.id === 'string' && typeof item.question === 'string')
      .slice(0, MAX_ITEMS).map((item) => {
        // Che lại khi đọc như sanitizeFeedback: mục cũ nguyên văn thành
        // bản đã che + suspect ở mọi đường đọc/payload/export, storage
        // gốc không bị xóa hay ghi đè tại đây.
        const raw = [item.question, String(item.menu || ''), String(item.field || '')];
        return {
          id: item.id, question: scrubQuestion(item.question).text.slice(0, MAX_QUESTION),
          kind: item.kind === 'error' ? 'error' : 'guide',
          menu: scrubQuestion(raw[1]).text.slice(0, 160),
          field: scrubQuestion(raw[2]).text.slice(0, 120),
          msgCode: msgCodeOfText(item.msgCode), appVersion: String(item.appVersion || ''),
          firstAt: String(item.firstAt || ''), lastAt: String(item.lastAt || ''),
          count: Number(item.count) || 1, notifyRetry: item.notifyRetry === true, accountName: cleanAccountName(item.accountName), support: !!item.support,
          status: item.status === 'suspect' || raw.some((t) => assessSensitive(t).blocked)
            ? 'suspect' : 'pending',
        };
      });
  }

  // P2-002: xem trước payload kiểm cả NỘI DUNG, không chỉ ID. Hash ổn
  // định của JSON chuẩn (khóa sắp xếp) lúc gửi phải khớp payload dựng
  // lại từ hàng chờ hiện tại; lệch bất cứ trường nào là xem trước lại.
  function payloadHash(value) {
    const canon = (v) => Array.isArray(v) ? v.map(canon)
      : v && typeof v === 'object'
        ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canon(v[k])]))
        : v;
    return stableHash(JSON.stringify(canon(value)));
  }
  // Lưu chrome.storage.local (hỗ trợ cả promise lẫn callback của bản
  // web), không có thì bộ nhớ tạm của phiên này.
  function defaultStorage() {
    const memory = {};
    const area = () => (typeof chrome !== 'undefined' ? chrome.storage?.local : null);
    return {
      async get(key) {
        const local = area();
        if (!local) return memory[key];
        const items = await new Promise((resolve) => {
          let done = false;
          const finish = (value) => { if (!done) { done = true; resolve(value || {}); } };
          try {
            const returned = local.get(key, finish);
            if (returned && typeof returned.then === 'function') returned.then(finish, () => finish({}));
          } catch (error) { finish({}); }
        });
        return items[key];
      },
      async set(key, value) {
        memory[key] = value;
        const local = area();
        if (local) await local.set({ [key]: value });
      },
      async remove(key) {
        delete memory[key];
        const local = area();
        if (local) await local.remove(key);
      },
    };
  }

  function create(deps = {}) {
    const storage = deps.storage || defaultStorage();
    const fetchFn = deps.fetch || ((...args) => globalThis.fetch(...args));
    const now = deps.now || (() => Date.now());
    const isAdmin = deps.isAdmin
      || (() => typeof adminUnlocked === 'function' && adminUnlocked());
    const appVersion = () => {
      if (deps.appVersion !== undefined) {
        return typeof deps.appVersion === 'function' ? deps.appVersion() : deps.appVersion;
      }
      try { return chrome.runtime.getManifest().version || ''; } catch (error) { return ''; }
    };
    const requestPermission = deps.requestPermission || (async (origin) => {
      if (typeof chrome === 'undefined' || !chrome.permissions?.request) return true;
      try { return Boolean(await chrome.permissions.request({ origins: [`${origin}/*`] })); }
      catch (error) { return false; }
    });
    let chain = Promise.resolve();
    const locked = (work) => {
      const run = chain.then(work, work);
      chain = run.catch(() => {});
      return run;
    };
    const list = async () => sanitizeItems(await storage.get(QUEUE_KEY));
    const saveItems = (items) => storage.set(QUEUE_KEY, items);
    const listFeedback = async () => sanitizeFeedback(await storage.get(FEEDBACK_KEY));
    const saveFeedback = (records) => storage.set(FEEDBACK_KEY, records);
    const listKnowledge = async () => sanitizeKnowledge(await storage.get(KNOWLEDGE_KEY));
    const saveKnowledge = (records) => storage.set(KNOWLEDGE_KEY, records);
    // Tên tài khoản hiện tại chỉ giữ trong bộ nhớ phiên panel (chatbot
    // cập nhật từ panel), không lưu storage.
    let currentAccountName = cleanAccountName(deps.accountName);
    const setAccountName = (value) => { currentAccountName = cleanAccountName(value); return currentAccountName; };
    // Mục cũ trong hàng chờ chưa có tên: đính tên user hiện tại lúc
    // gửi/preview.
    const withAccountItems = async (items) => items.map((item) => ({ ...item,
      accountName: cleanAccountName(item.accountName) || currentAccountName }));
    const withAccountFeedback = async (records) => records.map((r) => ({ ...r,
      accountName: cleanAccountName(r.accountName) || currentAccountName }));
    // Không bao giờ trả mã đồng bộ ra ngoài.
    const configStatus = async () => {
      const config = await readConfig();
      return config ? { configured: true, url: config.url } : { configured: false, url: '' };
    };
    const readConfig = async () => {
      const config = await storage.get(RELAY_KEY);
      return config && config.url && config.syncCode ? config : null;
    };

    async function recordIfMiss({ result, question, admin, restricted, system, menu, field, accountName } = {}) {
      if (result?.status !== 'miss') return { recorded: false, reason: result?.status || 'no-result' };
      if (admin) return { recorded: false, reason: 'admin' };
      if (restricted) return { recorded: false, reason: 'restricted' };
      if (system) return { recorded: false, reason: 'system' };
      if (hasSecret(question)) return { recorded: false, reason: 'secret' };
      if (!isRecordableQuestion(question)) return { recorded: false, reason: 'too-short' };
      const item = buildItem({
        question, kind: result.kind, menu, field,
        msgCode: result.msgCode || result.msg?.code, appVersion: appVersion(), now: now(),
        accountName: cleanAccountName(accountName) || currentAccountName,
      });
      return locked(async () => {
        const outcome = enqueue(await list(), item);
        if (outcome.full) return { recorded: false, reason: 'full' };
        await saveItems(outcome.items);
        if (deps.onChange) deps.onChange();
        return { recorded: true, duplicate: outcome.duplicate, item: outcome.item };
      });
    }

    // Nhờ Admin hỗ trợ: ghi yêu cầu vào hàng chờ chung (Sheet/Telegram
    // qua relay), lọc nhạy cảm, khử trùng theo nội dung đã che. Không
    // chỉ kèm tên user hiển thị trên web nếu đọc được.
    async function recordSupport({ question, menu, msgCode, accountName } = {}) {
      if (hasSecret(question)) return { recorded: false, reason: 'secret' };
      const item = buildItem({ question: question || 'Nhờ admin hỗ trợ xử lý lỗi', kind: 'error',
        menu, msgCode, appVersion: appVersion(), now: now(), accountName: cleanAccountName(accountName) || currentAccountName, support: true });
      return locked(async () => {
        const outcome = enqueue(await list(), item);
        if (outcome.full) return { recorded: false, reason: 'full' };
        await saveItems(outcome.items);
        if (deps.onChange) deps.onChange();
        return { recorded: true, duplicate: outcome.duplicate, item: outcome.item };
      });
    }

    async function saveConfig({ url, syncCode } = {}) {
      if (!isAdmin()) return { ok: false, reason: 'admin-locked' };
      let parsed = null;
      try { parsed = new URL(cleanText(url)); } catch (error) { parsed = null; }
      if (!parsed || parsed.protocol !== 'https:' || parsed.username || parsed.password) {
        return { ok: false, reason: 'bad-url' };
      }
      parsed.hash = '';
      const old = await readConfig();
      const code = cleanText(syncCode)
        || (old && old.url === parsed.href ? old.syncCode : '');
      if (!code) return { ok: false, reason: 'missing-code' };
      if (!await requestPermission(parsed.origin)) return { ok: false, reason: 'permission-denied' };
      await storage.set(RELAY_KEY, { url: parsed.href, syncCode: code });
      return { ok: true, url: parsed.href };
    }

    const publicRelayUrl = async () => (await readConfig())?.url || DEFAULT_RELAY_URL;
    // Ma dong bo Admin (SYNC_CODE) rieng cho luong Admin day: chi
    // phien Admin luu/xoa, trang thai chi tra da luu/chua luu, khong
    // bao gio tra ma da luu ra giao dien/log.
    const syncCodeStatus = async () => ({ configured: Boolean(await readConfig()) });
    async function saveSyncCode(code) {
      if (!isAdmin()) return { ok: false, reason: 'admin-locked' };
      const text = cleanText(code);
      if (!text) return { ok: false, reason: 'missing-code' };
      const old = await readConfig();
      return saveConfig({ url: old?.url || DEFAULT_RELAY_URL, syncCode: text });
    }
    async function deleteSyncCode() {
      if (!isAdmin()) return { ok: false, reason: 'admin-locked' };
      await storage.remove(RELAY_KEY);
      return { ok: true };
    }
    const channelsOk = (data) => data?.channels?.sheet === 'ok'
      && data?.channels?.telegram === 'ok';
    const markItemsNotifyRetry = async (ids) => locked(async () => {
      const wanted = new Set(ids);
      await saveItems((await list()).map((item) => wanted.has(item.id)
        ? { ...item, notifyRetry: true } : item));
    });
    const markFeedbackNotifyRetry = async (ids) => locked(async () => {
      const wanted = new Set(ids);
      await saveFeedback((await listFeedback()).map((record) => wanted.has(record.feedback_id)
        ? { ...record, notifyRetry: true } : record));
    });

    async function sendBatch({ confirmed, payload } = {}) {
      if (!isAdmin()) return { ok: false, reason: 'admin-locked' };
      const url = await publicRelayUrl();
      const items = await withAccountItems(await list());
      const body = payload || buildPayload(items);
      if (!body.items.length) return { ok: false, reason: 'nothing-to-send' };
      if (!confirmed) return { ok: false, reason: 'not-confirmed' };
      // Lô đã xem trước phải còn nguyên trong hàng chờ; đổi rồi thì xem
      // trước lại, không gửi khác với bản Admin đã đọc.
      if (payload && payloadHash(body) !== payloadHash(buildPayload(items))) {
        return { ok: false, reason: 'queue-changed' };
      }
      let response;
      try {
        response = await fetchFn(url, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        });
      } catch (error) { return { ok: false, reason: 'network' }; }
      if (response.status !== 200) return { ok: false, reason: 'http', status: response.status };
      let data = null;
      try { data = await response.json(); } catch (error) { data = null; }
      if (!data || !Array.isArray(data.accepted) || !Array.isArray(data.existing)) {
        return { ok: false, reason: 'bad-response' };
      }
      if (!channelsOk(data)) {
        if (data.channels?.sheet === 'ok') await markItemsNotifyRetry(Array.isArray(data.telegramFailed) && data.telegramFailed.length ? data.telegramFailed : body.items.map((item) => item.id));
        return { ok: false, reason: 'channel-error', channels: data.channels || null };
      }
      const sent = new Set(body.items.map((item) => item.id));
      const remove = new Set([...data.accepted, ...data.existing].filter((id) => sent.has(id)));
      const rejected = Array.isArray(data.rejected) ? data.rejected : [];
      await locked(async () => saveItems((await list()).filter((item) => !remove.has(item.id))));
      if (deps.onChange) deps.onChange();
      return { ok: true, removed: [...remove], accepted: data.accepted, existing: data.existing, rejected };
    }

    // Hàng chờ phản hồi: trùng feedback_id không thêm dòng (kể cả khi đã
    // đầy), đầy 50 thì báo đầy, không xóa âm thầm mục chưa gửi.
    async function enqueueFeedback(record) {
      const clean = sanitizeFeedback([{ ...record, accountName: cleanAccountName(record?.accountName) || currentAccountName }])[0];
      if (!clean) return { ok: false, reason: 'invalid', duplicate: false, full: false };
      return locked(async () => {
        const records = await listFeedback();
        const existing = records.find((entry) => entry.feedback_id === clean.feedback_id);
        if (existing) return { ok: true, duplicate: true, full: false, record: existing };
        if (records.length >= MAX_FEEDBACK) {
          return { ok: false, reason: 'full', duplicate: false, full: true, record: null };
        }
        await saveFeedback([...records, clean]);
        if (deps.onChange) deps.onChange();
        return { ok: true, duplicate: false, full: false, record: clean };
      });
    }

    // Gửi thủ công trong Admin sau xem trước; đường tự động của người dùng
    // là autoSendFeedback qua endpoint công khai, không mã đồng bộ. Chỉ mục pending, payload đã xem
    // trước được truyền lại nguyên vẹn nếu giao diện có. Lỗi mạng/HTTP/phản
    // hồi hỏng giữ nguyên hàng chờ; thành công chỉ xóa accepted/existing,
    // mục bị từ chối ở lại. Gửi lại cùng feedback_id: relay trả existing.
    async function sendFeedback({ confirmed, payload } = {}) {
      if (!isAdmin()) return { ok: false, reason: 'admin-locked' };
      const url = await publicRelayUrl();
      const records = await withAccountFeedback(await listFeedback());
      const body = payload || buildFeedbackPayload(records);
      if (!Array.isArray(body.feedback) || !body.feedback.length) {
        return { ok: false, reason: 'nothing-to-send' };
      }
      if (!confirmed) return { ok: false, reason: 'not-confirmed' };
      if (payload && payloadHash(body) !== payloadHash(buildFeedbackPayload(records))) {
        return { ok: false, reason: 'queue-changed' };
      }
      let response;
      try {
        response = await fetchFn(url, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        });
      } catch (error) { return { ok: false, reason: 'network' }; }
      if (response.status !== 200) return { ok: false, reason: 'http', status: response.status };
      let data = null;
      try { data = await response.json(); } catch (error) { data = null; }
      if (!data || !Array.isArray(data.accepted) || !Array.isArray(data.existing)) {
        return { ok: false, reason: 'bad-response' };
      }
      if (!channelsOk(data)) {
        if (data.channels?.sheet === 'ok') await markFeedbackNotifyRetry(Array.isArray(data.telegramFailed) && data.telegramFailed.length ? data.telegramFailed : body.feedback.map((item) => item.feedback_id));
        return { ok: false, reason: 'channel-error', channels: data.channels || null };
      }
      const sent = new Set(body.feedback.map((item) => item.feedback_id));
      const remove = new Set([...data.accepted, ...data.existing].filter((id) => sent.has(id)));
      const rejected = Array.isArray(data.rejected) ? data.rejected : [];
      await locked(async () => saveFeedback(
        (await listFeedback()).filter((record) => !remove.has(record.feedback_id))));
      if (deps.onChange) deps.onChange();
      return { ok: true, removed: [...remove], accepted: data.accepted, existing: data.existing, rejected };
    }

    // 1.9.14: lỗi/câu chưa có/phản hồi/nhờ admin tự gửi qua endpoint
    // công khai của relay mặc định, người dùng không cần Admin/cấu hình.
    // Chỉ mục pending đã lọc nhạy cảm; Sheet + Telegram đều ok mới rời
    // hàng chờ. Telegram lỗi sau khi Sheet đã ghi thì đánh dấu notifyRetry
    // để lần sau relay báo lại đúng dòng cũ, không mất tin/không trùng dòng.
    async function autoSendPublic({ kind, attempts = 3, delays = [1000, 4000], sleep } = {}) {
      // Web giả lập không gọi relay thật; chỉ panel addon thật tự gửi.
      // Test tiêm fetch giả qua deps.fetch vẫn chạy được.
      const config = await readConfig();
      if (!deps.fetch && globalThis.location?.protocol !== 'chrome-extension:' && !config) {
        return { ok: false, reason: 'web-simulated', attempts: 0 };
      }
      const url = config?.url || DEFAULT_RELAY_URL;
      const wait = sleep || ((ms) => new Promise((r) => setTimeout(r, ms)));
      let last = { ok: false, reason: 'nothing-to-send' };
      for (let i = 0; i < Math.max(1, attempts); i++) {
        let body; let sentIds;
        if (kind === 'feedback') {
          body = buildFeedbackPayload(await withAccountFeedback(await listFeedback()));
          sentIds = body.feedback.map((item) => item.feedback_id);
          if (!body.feedback.length) return { ok: false, reason: 'nothing-to-send', attempts: i };
        } else if (kind === 'support') {
          const items = await withAccountItems((await list()).filter((x) => x.support && x.status === 'pending'));
          body = { version: 1, support: buildPayload(items, { includeSupport: true }).items };
          sentIds = body.support.map((item) => item.id);
          if (!body.support.length) return { ok: false, reason: 'nothing-to-send', attempts: i };
        } else {
          body = buildPayload(await withAccountItems(await list()));
          sentIds = body.items.map((item) => item.id);
          if (!body.items.length) return { ok: false, reason: 'nothing-to-send', attempts: i };
        }
        try {
          const response = await fetchFn(url, { method: 'POST',
            headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
          if (response.status !== 200) last = { ok: false, reason: 'http', status: response.status };
          else {
            let data = null;
            try { data = await response.json(); } catch (error) { data = null; }
            if (!data || !Array.isArray(data.accepted) || !Array.isArray(data.existing)) {
              last = { ok: false, reason: 'bad-response' };
            } else if (!channelsOk(data)) {
              if (data.channels?.sheet === 'ok') {
                // 1.9.16: chỉ mục tin Telegram lỗi mới retry, mục đã
                // gửi tin riêng thành công không báo trùng.
                const failedIds = Array.isArray(data.telegramFailed) && data.telegramFailed.length
                  ? data.telegramFailed.filter((id) => sentIds.includes(id)) : sentIds;
                if (kind === 'feedback') await markFeedbackNotifyRetry(failedIds);
                else await markItemsNotifyRetry(failedIds);
              }
              last = { ok: false, reason: 'channel-error', channels: data.channels || null };
            } else {
              const sent = new Set(sentIds);
              const remove = new Set([...data.accepted, ...data.existing].filter((id) => sent.has(id)));
              await locked(async () => {
                if (kind === 'feedback') {
                  await saveFeedback((await listFeedback()).filter((record) => !remove.has(record.feedback_id)));
                } else {
                  await saveItems((await list()).filter((item) => !remove.has(item.id)));
                }
              });
              if (deps.onChange) deps.onChange();
              return { ok: remove.size > 0, reason: remove.size ? 'sent' : 'rejected',
                removed: [...remove], channels: data.channels || null, attempts: i + 1 };
            }
          }
        } catch (error) { last = { ok: false, reason: 'network' }; }
        if (i < attempts - 1) await wait(delays[Math.min(i, delays.length - 1)] || 1000);
      }
      return { ...last, attempts };
    }
    const autoSendPending = (options = {}) => autoSendPublic({ ...options, kind: 'items' });
    const autoSendSupport = (options = {}) => autoSendPublic({ ...options, kind: 'support' });
    const autoSendFeedback = (options = {}) => autoSendPublic({ ...options, kind: 'feedback' });

    async function enqueueKnowledge(input) {
      const built = buildKnowledgeRecord({
        ...input, appVersion: input?.appVersion ?? appVersion(), now: input?.now ?? now(),
        accountName: cleanAccountName(input?.accountName) || currentAccountName,
      });
      if (!built.ok) return { ok: false, reason: built.reason, record: null };
      return locked(async () => {
        const records = await listKnowledge();
        const at = records.findIndex((record) => record.id === built.record.id);
        if (at < 0 && records.length >= MAX_KNOWLEDGE) {
          return { ok: false, reason: 'full', record: null };
        }
        const old = at >= 0 ? records[at] : null;
        const record = { ...built.record,
          createdAt: old?.createdAt || built.record.createdAt,
          revision: Math.max(built.record.revision, (old?.revision || 0) + (old ? 1 : 0)),
          sentRevision: old?.sentRevision || 0,
          attemptUnknown: Boolean(old?.attemptUnknown) };
        if (at >= 0) records[at] = record; else records.push(record);
        await saveKnowledge(records);
        if (deps.onChange) deps.onChange();
        return { ok: true, duplicate: at >= 0, record };
      });
    }

    // Chỉ gửi trong phiên Admin đang mở. Thành công nghĩa là relay xác
    // nhận kênh Sheet đã upsert; Telegram chưa cấu hình không chặn Sheet,
    // nhưng kênh đã cấu hình mà lỗi thì giữ hàng chờ thử lại.
    async function autoSendKnowledge({ attempts = 3, delays = [1000, 4000], sleep } = {}) {
      if (!isAdmin()) return { ok: false, reason: 'admin-locked', attempts: 0 };
      const config = await readConfig();
      if (!config) return { ok: false, reason: 'not-configured', attempts: 0 };
      const wait = sleep || ((ms) => new Promise((r) => setTimeout(r, ms)));
      let last = { ok: false, reason: 'nothing-to-send' };
      let notifyRetryIds = null;
      for (let i = 0; i < Math.max(1, attempts); i++) {
        if (!isAdmin()) return { ok: false, reason: 'admin-locked', attempts: i };
        const records = (await listKnowledge()).map((r) => ({ ...r,
          accountName: cleanAccountName(r.accountName) || currentAccountName }));
        const body = buildKnowledgePayload(records);
        // Chỉ khi relay đã trả rõ Telegram lỗi mới xin báo lại ở lần thử
        // sau; mất phản hồi không đặt cờ này để tránh báo trùng.
        if (notifyRetryIds) body.knowledge.forEach((item) => { if (notifyRetryIds.includes(item.id)) item.notifyRetry = true; });
        if (!body.knowledge.length) return { ok: true, reason: 'nothing-to-send', attempts: i };
        const sentRevisions = new Map(body.knowledge.map((item) => [item.id, item.revision]));
        await locked(async () => saveKnowledge((await listKnowledge()).map((record) =>
          sentRevisions.has(record.id) ? { ...record, attemptUnknown: true } : record)));
        try {
          const response = await fetchFn(config.url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${config.syncCode}` },
            body: JSON.stringify(body),
          });
          if (response.status !== 200) last = { ok: false, reason: 'http', status: response.status };
          else {
            let data = null;
            try { data = await response.json(); } catch (error) { data = null; }
            if (!data || !Array.isArray(data.accepted) || !Array.isArray(data.existing)) {
              last = { ok: false, reason: 'bad-response' };
            } else if (data.channels?.sheet !== 'ok') {
              last = { ok: false, reason: data.channels?.sheet === 'not-configured'
                ? 'sheet-not-configured' : 'channel-error', channels: data.channels || null };
            } else if (data.channels?.telegram === 'error') {
              notifyRetryIds = Array.isArray(data.telegramFailed) && data.telegramFailed.length ? data.telegramFailed : [...sentRevisions.keys()];
              last = { ok: false, reason: 'channel-error', channels: data.channels };
            } else {
              const done = new Set([...data.accepted, ...data.existing]
                .filter((id) => sentRevisions.has(id)));
              await locked(async () => saveKnowledge((await listKnowledge()).flatMap((record) => {
                if (!done.has(record.id)) return [record];
                const sentRevision = Math.max(record.sentRevision, sentRevisions.get(record.id));
                return record.revision <= sentRevision ? []
                  : [{ ...record, sentRevision, attemptUnknown: false }];
              })));
              if (deps.onChange) deps.onChange();
              return { ok: done.size > 0, reason: done.size ? 'sent' : 'rejected',
                removed: [...done], channels: data.channels || null, attempts: i + 1 };
            }
          }
        } catch (error) { last = { ok: false, reason: 'network' }; }
        if (i < attempts - 1) await wait(delays[Math.min(i, delays.length - 1)] || 1000);
      }
      return { ...last, attempts };
    }

    async function removeKnowledgeIfUnsent(id) {
      return locked(async () => {
        const records = await listKnowledge();
        const record = records.find((entry) => entry.id === id);
        if (!record) return { ok: true, removed: false, reason: 'not-found' };
        if (record.sentRevision > 0 || record.attemptUnknown) {
          return { ok: false, removed: false, reason: 'may-have-sent', record };
        }
        await saveKnowledge(records.filter((entry) => entry.id !== id));
        if (deps.onChange) deps.onChange();
        return { ok: true, removed: true, record };
      });
    }

    return {
      MAX_ITEMS, MAX_QUESTION, MAX_BATCH, QUEUE_KEY, RELAY_KEY,
      autoSendPending, autoSendSupport, autoSendFeedback, DEFAULT_RELAY_URL, KNOWLEDGE_KEY, MAX_KNOWLEDGE, MAX_KNOWLEDGE_GUIDE,
      buildKnowledgeRecord, buildKnowledgePayload, enqueueKnowledge,
      listKnowledge, autoSendKnowledge, removeKnowledgeIfUnsent,
      FEEDBACK_TYPES, FEEDBACK_KEY, MAX_FEEDBACK, MAX_FEEDBACK_BATCH,
      buildFeedbackPayload, enqueueFeedback, listFeedback, sendFeedback,
      buildFeedback: (input = {}) => buildFeedbackRecord({
        ...input,
        appVersion: input.appVersion ?? appVersion(),
        now: input.now ?? now(),
      }),
      removeFeedback: (id) => !isAdmin() ? Promise.resolve({ ok: false, reason: 'admin-locked', removed: false })
        : locked(async () => {
        const records = await listFeedback();
        const kept = records.filter((record) => record.feedback_id !== id);
        await saveFeedback(kept);
        return { ok: true, removed: kept.length !== records.length };
        }),
      previewFeedback: async () => buildFeedbackPayload(await withAccountFeedback(await listFeedback())),
      feedbackConfigStatus: configStatus,
      scrubQuestion, suspectSignals, hasSecret, assessSensitive, payloadHash, isSpecificQuestion, isRecordableQuestion,
      stableId, buildItem, enqueue, buildPayload, toMarkdown, toJson,
      list, recordIfMiss, recordSupport, saveConfig, sendBatch, configStatus,
      deleteConfig: async () => {
        if (!isAdmin()) return { ok: false, reason: 'admin-locked' };
        await storage.remove(RELAY_KEY);
        return { ok: true };
      },
      remove: (id) => isAdmin() ? locked(async () => saveItems((await list()).filter((item) => item.id !== id))) : Promise.resolve(),
      clear: () => isAdmin() ? locked(async () => saveItems([])) : Promise.resolve(),
      previewBatch: async () => buildPayload(await withAccountItems(await list())),
      syncCodeStatus, saveSyncCode, deleteSyncCode, setAccountName, cleanAccountName,
      isAdmin,
    };
  }

  const client = create({ onChange: () => renderUnanswered() });
  globalThis.HisUnanswered = { ...client, create };

  // ---- Giao diện trong Cấu hình ----
  const el = (id) => (typeof document !== 'undefined' ? document.getElementById(id) : null);
  let uiState = { items: [], configured: false, admin: null };
  const dateText = (iso) => {
    const date = new Date(iso);
    return Number.isNaN(date.getTime()) ? '' : new Intl.DateTimeFormat('vi-VN').format(date);
  };
  function setStatus(text) { const node = el('unanswered-status'); if (node) node.textContent = text; }

  function confirmDialog(message, confirmLabel) {
    return new Promise((resolve) => {
      const dialog = el('unanswered-confirm');
      if (!dialog || typeof dialog.showModal !== 'function') { resolve(false); return; }
      el('unanswered-confirm-text').textContent = message;
      const yes = el('unanswered-confirm-yes');
      const no = el('unanswered-confirm-no');
      yes.textContent = confirmLabel;
      const finish = (value) => {
        yes.removeEventListener('click', onYes);
        no.removeEventListener('click', onNo);
        dialog.removeEventListener('cancel', onNo);
        if (dialog.open) dialog.close();
        resolve(value);
      };
      const onYes = () => finish(true);
      const onNo = (event) => { if (event) event.preventDefault(); finish(false); };
      yes.addEventListener('click', onYes);
      no.addEventListener('click', onNo);
      dialog.addEventListener('cancel', onNo);
      dialog.showModal();
      no.focus();
    });
  }

  function download(name, text, type) {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function renderUnanswered() {
    if (!el('unanswered-section')) return;
    const admin = client.isAdmin();
    if (!admin) {
      // P1-006: ngoài phiên Admin không dựng danh sách/payload hàng chờ.
      uiState = { items: [], configured: false, admin };
      el('unanswered-summary').textContent = '';
      el('unanswered-list').replaceChildren();
      return;
    }
    const [items, config] = await Promise.all([client.list(), client.configStatus()]);
    uiState = { items, configured: config.configured, admin };
    const pending = items.filter((item) => item.status === 'pending' && !item.support).length;
    const suspect = items.length - pending;
    el('unanswered-summary').textContent = items.length
      ? `${pending} câu chờ gửi · ${suspect} câu nghi nhạy cảm · ${items.length}/${MAX_ITEMS} mục`
        + (items.length >= MAX_ITEMS ? ' — hàng chờ đã đầy, câu mới không được thêm cho tới khi gửi hoặc xóa bớt.' : '')
      : 'Chưa có câu nào trong hàng chờ.';
    const listNode = el('unanswered-list');
    listNode.replaceChildren();
    for (const item of items) {
      const row = document.createElement('div');
      row.className = 'unanswered-item';
      const body = document.createElement('div');
      body.className = 'unanswered-body';
      const question = document.createElement('p');
      question.textContent = item.question;
      const meta = document.createElement('p');
      meta.className = 'muted';
      meta.textContent = [
        item.kind === 'error' ? 'Lỗi' : 'Hướng dẫn',
        item.status === 'suspect' ? 'nghi nhạy cảm — không gửi được' : '',
        item.menu, item.field ? `ô ${item.field}` : '', item.msgCode,
        `${item.count || 1} lần`, dateText(item.lastAt),
      ].filter(Boolean).join(' · ');
      body.append(question, meta);
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'btn btn-ghost';
      remove.textContent = 'Xóa';
      remove.setAttribute('aria-label', `Xóa câu: ${item.question.slice(0, 60)}`);
      remove.addEventListener('click', async () => {
        if (!await confirmDialog(`Xóa câu này khỏi hàng chờ?\n\n${item.question}`, 'Xóa câu này')) return;
        await client.remove(item.id);
        setStatus('Đã xóa một câu khỏi hàng chờ.');
        renderUnanswered();
      });
      row.append(body, remove);
      listNode.appendChild(row);
    }
    el('unanswered-export-md').disabled = !items.length;
    el('unanswered-export-json').disabled = !items.length;
    el('unanswered-clear').disabled = !items.length;
    el('unanswered-admin').hidden = !admin;
    if (admin) {
      const urlNode = el('unanswered-relay-url');
      if (document.activeElement !== urlNode) urlNode.value = config.url;
      el('unanswered-config-status').textContent = config.configured
        ? 'Đã lưu địa chỉ và mã đồng bộ cho kiến thức Admin dạy. Lỗi/câu chưa có/phản hồi/nhờ admin tự gửi qua relay mặc định, không cần mã này.'
        : 'Chưa lưu mã đồng bộ cho kiến thức Admin dạy. Lỗi/câu chưa có/phản hồi/nhờ admin vẫn tự gửi qua relay mặc định.';
      el('unanswered-config-delete').disabled = !config.configured;
    }
    const send = el('unanswered-send');
    send.disabled = !admin || !pending;
    send.textContent = !admin ? 'Gửi đồng bộ (cần mở Admin)'
        : !pending ? 'Gửi đồng bộ (không có câu gửi được)'
          : `Xem trước và gửi ${Math.min(pending, MAX_BATCH)} câu`;
  }

  async function openSendPreview() {
    if (!client.isAdmin()) return;
    const payload = await client.previewBatch();
    if (!payload.items.length) { renderUnanswered(); return; }
    const dialog = el('unanswered-send-preview');
    el('unanswered-payload').textContent = JSON.stringify(payload, null, 2);
    const check = el('unanswered-send-check');
    const yes = el('unanswered-send-yes');
    const no = el('unanswered-send-no');
    check.checked = false;
    yes.disabled = true;
    const sync = () => { yes.disabled = !check.checked; };
    const finish = () => {
      check.removeEventListener('change', sync);
      yes.removeEventListener('click', onYes);
      no.removeEventListener('click', onNo);
      dialog.removeEventListener('cancel', onNo);
      if (dialog.open) dialog.close();
    };
    const onNo = (event) => { if (event) event.preventDefault(); finish(); };
    const onYes = async () => {
      yes.disabled = true;
      const result = await client.sendBatch({ confirmed: check.checked, payload });
      finish();
      setStatus(result.ok
        ? `Đã đồng bộ: ${result.removed.length} câu rời hàng chờ`
          + (result.rejected.length ? `, ${result.rejected.length} câu bị từ chối và vẫn ở lại hàng chờ.` : '.')
        : 'Chưa gửi được, hàng chờ giữ nguyên. Kiểm tra kết nối mạng/relay rồi thử lại.');
      renderUnanswered();
    };
    check.addEventListener('change', sync);
    yes.addEventListener('click', onYes);
    no.addEventListener('click', onNo);
    dialog.addEventListener('cancel', onNo);
    dialog.showModal();
  }

  async function initSyncCodeUi() {
    const input = el('sync-code-input'); const save = el('sync-code-save');
    const del = el('sync-code-delete'); const status = el('sync-code-status');
    if (!input || !save || !del || !status) return;
    const refresh = async () => {
      const { configured } = await client.syncCodeStatus();
      // Khong hien lai ma da luu dang ro; khong xoa ma Admin dang go
      // do khi lam moi trang thai dinh ky.
      if (typeof document === 'undefined' || document.activeElement !== input) input.value = '';
      status.textContent = configured
        ? 'Đã lưu mã đồng bộ Admin trên máy này (không hiện lại mã). Nhập mã mới rồi Lưu để đổi, hoặc Xóa mã đã lưu.'
        : 'Chưa lưu mã đồng bộ Admin.';
      del.disabled = !configured;
    };
    save.addEventListener('click', async () => {
      const result = await client.saveSyncCode(input.value);
      input.value = '';
      if (result.ok) { await refresh(); status.textContent = 'Đã lưu mã đồng bộ Admin trên máy này (không hiện lại mã).'; }
      else status.textContent = result.reason === 'admin-locked'
        ? 'Chỉ lưu mã đồng bộ trong phiên Admin đang mở.'
        : 'Chưa lưu được mã đồng bộ. Kiểm tra mã rồi thử lại.';
      renderUnanswered();
    });
    del.addEventListener('click', async () => {
      const result = await client.deleteSyncCode();
      input.value = '';
      if (result.ok) { await refresh(); status.textContent = 'Đã xóa mã đồng bộ Admin đã lưu.'; }
      else status.textContent = 'Chỉ xóa mã đồng bộ trong phiên Admin đang mở.';
      renderUnanswered();
    });
    await refresh();
    setInterval(() => { if (client.isAdmin()) void refresh(); }, 5000);
  }
  function initUnansweredUi() {
    initSyncCodeUi();
    if (!el('unanswered-section')) return;
    el('unanswered-export-md').addEventListener('click', async () => {
      if (client.isAdmin()) download('cau-chua-tra-loi.md', toMarkdown(await client.list()), 'text/markdown;charset=utf-8');
    });
    el('unanswered-export-json').addEventListener('click', async () => {
      if (client.isAdmin()) download('cau-chua-tra-loi.json', toJson(await client.list()), 'application/json;charset=utf-8');
    });
    el('unanswered-clear').addEventListener('click', async () => {
      if (!client.isAdmin()) return;
      if (!await confirmDialog('Xóa tất cả câu trong hàng chờ, kể cả câu chưa gửi?', 'Xóa tất cả')) return;
      await client.clear();
      setStatus('Đã xóa tất cả câu trong hàng chờ.');
      renderUnanswered();
    });
    el('unanswered-config-save').addEventListener('click', async () => {
      const codeNode = el('unanswered-relay-code');
      const result = await client.saveConfig({
        url: el('unanswered-relay-url').value, syncCode: codeNode.value,
      });
      codeNode.value = '';
      setStatus(result.ok ? 'Đã lưu cấu hình trung gian trên máy này.'
        : result.reason === 'bad-url' ? 'Địa chỉ trung gian phải là HTTPS hợp lệ, không kèm tài khoản/mật khẩu. Chưa lưu.'
          : result.reason === 'missing-code' ? 'Nhập mã đồng bộ cho địa chỉ này. Chưa lưu.'
            : result.reason === 'permission-denied' ? 'Bạn chưa cấp quyền cho địa chỉ trung gian nên chưa lưu cấu hình.'
              : 'Chỉ lưu cấu hình trung gian trong phiên Admin đang mở.');
      renderUnanswered();
    });
    el('unanswered-config-delete').addEventListener('click', async () => {
      if (!await confirmDialog('Xóa cấu hình trung gian và mã đồng bộ đã lưu trên máy này?', 'Xóa cấu hình')) return;
      await client.deleteConfig();
      el('unanswered-relay-code').value = '';
      setStatus('Đã xóa cấu hình trung gian. Hàng chờ vẫn giữ nguyên trên máy này.');
      renderUnanswered();
    });
    el('unanswered-send').addEventListener('click', openSendPreview);
    // Phiên Admin mở/khóa ở nơi khác trong panel: cập nhật form và nút gửi.
    setInterval(() => { if (client.isAdmin() !== uiState.admin) renderUnanswered(); }, 1000);
    try {
      chrome.storage?.onChanged?.addListener((changes) => {
        if (changes[QUEUE_KEY] || changes[RELAY_KEY]) renderUnanswered();
      });
    } catch (error) { /* không phải ngữ cảnh extension */ }
    renderUnanswered();
  }
  initUnansweredUi();
})();
