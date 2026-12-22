// Smart Menu Suggestions V1 (phương án A cục bộ) — module thuần, tất định.
//
// Hợp đồng với nơi gọi (chatbot.js nối sau, file này không tự nối gì):
//   HisMenuSuggestions.suggest({ question, entries, screenGroup, limit, deps })
//     -> tối đa 5 mục { title, menuPath, route, answer, reason, score }
//   HisMenuSuggestions.create(defaultDeps) -> { suggest } đã gắn deps mặc định.
//
// Ranh giới bắt buộc:
// - Chỉ gợi ý từ `entries` được truyền vào. Phân quyền (thường/Admin) do nơi
//   gọi lọc TRƯỚC khi truyền; module không biết phiên đăng nhập và không tự
//   thêm menu nào ngoài danh sách đó, kể cả tên minh họa trong tài liệu.
// - Mục không có `menuPath` là mảng không rỗng (chỉ có tên) bị loại.
// - Không mạng, không storage, không đọc DOM, không dữ liệu bệnh nhân.
//   `screenGroup` chỉ là tên nhóm cấp 1 (chuỗi) nơi gọi đã làm sạch.
// - 0 gợi ý là kết quả hợp lệ; không ép đủ 5. `reason` chỉ nêu bằng chứng
//   khớp thật, không phần trăm, không suy diễn nghiệp vụ. `score` là điểm
//   nội bộ để sắp xếp/test, chưa hiệu chuẩn thành xác suất nên giao diện
//   không nên hiện cho người dùng thường.
//
// Deps tiêm được để test độc lập: deps = { noAccent, words|chatbotWords,
// synonyms }. Script này nạp SAU chatbot.js nên khi chạy thật, nếu không tiêm
// thì dùng lại noAccent/chatbotWords/VERIFIED_MENU_SYNONYMS của chatbot.js
// (const ở phạm vi từ vựng toàn cục, không nằm trên globalThis nên phải dò
// bằng typeof). Không có cả hai thì dùng chuẩn hóa dự phòng tối thiểu ở dưới
// (không mở viết tắt — bản thật trong chatbot.js mới là bản chuẩn).
// synonyms: mảng [cụm, tên menu] như VERIFIED_MENU_SYNONYMS, hoặc
// { phrase, title }. Chỉ đưa cụm đã xác minh vào đây; module không tự bịa
// đồng nghĩa.
(function () {
  'use strict';

  const MAX_SUGGESTIONS = 5;

  // Ngưỡng V1 (precision-first, CHƯA đo bằng bộ câu vàng — xem giới hạn trong
  // báo cáo bàn giao; đổi dữ liệu menu/đồng nghĩa thì phải đo lại):
  // - Từ "phổ biến": xuất hiện trong tên của >= max(4, 8% số menu hợp lệ).
  //   Với 101 menu thường: >= 9 tên (từ, thuốc, duyệt, vật, bệnh, quản, lý…).
  // - Từ "hiếm": <= 2 tên và dài >= 3 ký tự (từ 2 ký tự sau bỏ dấu va chạm
  //   quá nhiều, vd "an" trong bệnh án/ăn, nên không tự tạo gợi ý).
  // - Cổng tối thiểu, đạt MỘT trong các điều kiện:
  //   (a) khớp cụm đồng nghĩa đã xác minh trỏ tới đúng menu này;
  //   (b) cả tên menu (>= 2 từ) xuất hiện nguyên cụm trong câu hỏi;
  //   (c) >= 2 từ tên khớp (đúng hoặc sai chính tả nhẹ), trong đó ít nhất
  //       1 từ khớp đúng và ít nhất 1 từ không phổ biến;
  //   (d) >= 3 từ tên khớp đúng và phủ >= 50% tên (cứu các tên toàn từ phổ
  //       biến kiểu "Duyệt thuốc vật tư" khi câu khớp gần hết tên, nhưng
  //       "quản lý" hay "bệnh nhân" đứng một mình vẫn không qua);
  //   (e) đúng 1 từ hiếm khớp đúng;
  //   (f) cụm liên tục >= 2 từ của tên nằm nguyên trong câu và không phải
  //       toàn từ phổ biến (giữ "thẻ kho" thật, vẫn chặn "quản lý").
  // - Từ đệm/va chạm bỏ dấu (đâu/dấu, được/dược, thế/thẻ, cần/cận, chưa/chữa,
  //   cho, xem, vào, không…) không được làm neo hiếm/không-phổ-biến đứng rời:
  //   dò trên 101 menu thường 16/12/2026 cho thấy "ở đâu" kéo theo menu con
  //   dấu và "chưa được khám" kéo theo menu dược nếu không chặn. Chúng chỉ
  //   có giá trị khi nằm trong cụm liên tục thật của tên (cổng f) hoặc khi
  //   câu đã có bằng chứng khác.
  //   Sai chính tả một mình, menu cha và nhóm màn hình KHÔNG bao giờ tự tạo
  //   gợi ý; chúng chỉ cộng điểm nhẹ sau khi đã qua cổng.
  // - Sai chính tả: khoảng cách sửa đúng 1, từ dài hơn trong cặp >= 5 ký tự
  //   và từ ngắn hơn >= 4 (âm tiết tiếng Việt ngắn; nới hơn sẽ khớp ẩu).
  const COMMON_MIN_ENTRIES = 4;
  const COMMON_RATIO = 0.08;
  const RARE_MAX_ENTRIES = 2;
  const RARE_MIN_LENGTH = 3;
  const TYPO_MIN_LONGER = 5;
  const TYPO_MIN_SHORTER = 4;
  const WEAK_WORDS = new Set(
    'dau duoc the cho can chua xem vao khong roi them lai neu thi den hay hoac ma co da bi ve tu o'.split(' '));

  // Điểm thành phần (chỉ để xếp thứ tự):
  const SCORE = {
    typoFactor: 0.4,      // nhân với IDF của từ, thấp hơn khớp đúng
    coverage: 6,          // x tỉ lệ từ tên khớp (sai chính tả tính nửa)
    phrasePerExtra: 1.5,  // mỗi từ thêm của cụm liên tục dài nhất >= 2
    fullTitle: 8,
    synonym: 10,
    parentWord: 0.3,      // mỗi từ menu cha khớp, trần parentMax
    parentMax: 1.2,
    screenGroup: 0.75,    // cùng nhóm cấp 1 với màn hình đang mở
  };

  function ambientNoAccent() {
    try { return typeof noAccent === 'function' ? noAccent : null; } catch { return null; }
  }
  function ambientWords() {
    try { return typeof chatbotWords === 'function' ? chatbotWords : null; } catch { return null; }
  }
  function ambientSynonyms() {
    try {
      return typeof VERIFIED_MENU_SYNONYMS !== 'undefined' && Array.isArray(VERIFIED_MENU_SYNONYMS)
        ? VERIFIED_MENU_SYNONYMS : null;
    } catch { return null; }
  }

  // Dự phòng tối thiểu khi chạy độc lập không deps: bỏ dấu + bỏ từ đệm câu
  // hỏi như chatbot.js, nhưng không mở viết tắt.
  const FALLBACK_STOPWORDS = new Set(
    'cach lam sao nhu nao gi toi minh ban xin giup hoi muon la va cua trong tren khi voi mot cac nhung nay'.split(' '));
  function fallbackNoAccent(value) {
    return String(value ?? '').replace(/\s+/g, ' ').trim().toLocaleLowerCase('vi-VN')
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
  }
  function fallbackWords(text, normalize) {
    return [...new Set(normalize(text).split(/[^a-z0-9]+/)
      .filter((word) => word.length > 1 && !FALLBACK_STOPWORDS.has(word)))];
  }

  function resolveDeps(deps) {
    const d = deps && typeof deps === 'object' ? deps : {};
    const normalize = typeof d.noAccent === 'function' ? d.noAccent
      : ambientNoAccent() || fallbackNoAccent;
    const injectedWords = typeof d.words === 'function' ? d.words
      : typeof d.chatbotWords === 'function' ? d.chatbotWords : null;
    // Tiêm noAccent riêng mà không tiêm words thì tách từ bằng chính bản đó,
    // tránh trộn hai cách chuẩn hóa.
    const words = injectedWords
      || (typeof d.noAccent === 'function' ? (text) => fallbackWords(text, normalize) : null)
      || ambientWords()
      || ((text) => fallbackWords(text, normalize));
    const synonyms = d.synonyms !== undefined ? d.synonyms : (ambientSynonyms() || []);
    return { normalize, words, synonyms: Array.isArray(synonyms) ? synonyms : [] };
  }

  // Chuỗi từ thô (giữ thứ tự, giữ cả từ đệm) để kiểm tra cụm nguyên theo
  // ranh giới từ, không khớp chuỗi con giữa chừng một từ khác.
  function rawTokens(text, normalize) {
    return normalize(text).split(/[^a-z0-9]+/).filter(Boolean);
  }
  function containsSequence(haystack, needle) {
    if (!needle.length || needle.length > haystack.length) return false;
    outer: for (let i = 0; i + needle.length <= haystack.length; i++) {
      for (let j = 0; j < needle.length; j++) {
        if (haystack[i + j] !== needle[j]) continue outer;
      }
      return true;
    }
    return false;
  }
  // Cụm liên tục dài nhất của tên menu xuất hiện liên tục trong câu hỏi
  // (cả hai đã bỏ từ đệm). Trả mảng từ của cụm đó để làm bằng chứng.
  function longestRun(titleWords, questionWords) {
    let best = [];
    for (let i = 0; i < titleWords.length; i++) {
      for (let j = 0; j < questionWords.length; j++) {
        let k = 0;
        while (i + k < titleWords.length && j + k < questionWords.length
            && titleWords[i + k] === questionWords[j + k]) k++;
        if (k > best.length) best = titleWords.slice(i, i + k);
      }
    }
    return best;
  }
  function editDistanceOne(a, b) {
    if (a === b) return false;
    const [short, long] = a.length <= b.length ? [a, b] : [b, a];
    if (long.length - short.length > 1) return false;
    let i = 0, j = 0, edits = 0;
    while (i < short.length && j < long.length) {
      if (short[i] === long[j]) { i++; j++; continue; }
      if (++edits > 1) return false;
      if (short.length === long.length) { i++; j++; } else { j++; }
    }
    return edits + (long.length - j) === 1;
  }
  // Ánh xạ từ đã bỏ dấu -> chữ gốc có dấu để reason đọc được. Từ do mở viết
  // tắt sinh ra (bhyt -> bao hiem y te) không có chữ gốc từng âm tiết thì
  // giữ nguyên dạng bỏ dấu, không bịa dấu.
  function displayMap(text, normalize) {
    const map = new Map();
    for (const original of String(text ?? '').split(/[^\p{L}\p{N}]+/u).filter(Boolean)) {
      const tokens = rawTokens(original, normalize);
      if (tokens.length === 1 && !map.has(tokens[0])) map.set(tokens[0], original);
    }
    return map;
  }
  function validEntry(entry) {
    return !!entry && typeof entry.title === 'string' && entry.title.trim() !== ''
      && Array.isArray(entry.menuPath) && entry.menuPath.length > 0
      && entry.menuPath.every((part) => typeof part === 'string' && part.trim() !== '');
  }
  function compareStrings(a, b) { return a < b ? -1 : a > b ? 1 : 0; }

  function suggest(options) {
    const opts = options && typeof options === 'object' ? options : {};
    const { normalize, words, synonyms } = resolveDeps(opts.deps);
    const question = typeof opts.question === 'string' ? opts.question : '';
    const questionWords = words(question);
    if (!questionWords.length) return [];
    let limit = Number.isFinite(opts.limit) ? Math.floor(opts.limit) : MAX_SUGGESTIONS;
    limit = Math.min(MAX_SUGGESTIONS, Math.max(0, limit));
    if (!limit) return [];

    // Lọc mục hợp lệ + khử trùng theo đường menu. Trùng đường thì chọn đại
    // diện theo thứ tự chữ ổn định (không theo thứ tự truyền vào) để kết quả
    // tất định cả khi nơi gọi xáo trộn danh sách.
    const byPath = new Map();
    for (const entry of Array.isArray(opts.entries) ? opts.entries : []) {
      if (!validEntry(entry)) continue;
      const key = entry.menuPath.join('\u0001');
      const rank = [entry.title, entry.route || '', entry.answer || ''].join('\u0001');
      const current = byPath.get(key);
      if (!current || rank < current.rank) byPath.set(key, { entry, rank });
    }
    const entries = [...byPath.values()].map((item) => item.entry);
    if (!entries.length) return [];

    // IDF trên tên các menu hợp lệ được truyền: từ phổ biến nhẹ, từ hiếm nặng.
    const titleWordsOf = new Map(entries.map((entry) => [entry, words(entry.title)]));
    const documentFrequency = new Map();
    for (const entry of entries) {
      for (const word of new Set(titleWordsOf.get(entry))) {
        documentFrequency.set(word, (documentFrequency.get(word) || 0) + 1);
      }
    }
    const total = entries.length;
    const commonThreshold = Math.max(COMMON_MIN_ENTRIES, Math.ceil(COMMON_RATIO * total));
    const idf = (word) => Math.log(1 + total / (documentFrequency.get(word) || total));
    const isCommon = (word) => (documentFrequency.get(word) || 0) >= commonThreshold;
    const isRare = (word) => (documentFrequency.get(word) || 0) <= RARE_MAX_ENTRIES
      && word.length >= RARE_MIN_LENGTH;

    const questionRaw = rawTokens(question, normalize);
    const questionSet = new Set(questionWords);
    const questionDisplay = displayMap(question, normalize);
    const screenGroup = typeof opts.screenGroup === 'string'
      ? rawTokens(opts.screenGroup, normalize).join(' ') : '';

    // Cụm đồng nghĩa đã xác minh có mặt trong câu, theo tên menu đích.
    const synonymByTitle = new Map();
    for (const item of synonyms) {
      const phrase = Array.isArray(item) ? item[0] : item && item.phrase;
      const title = Array.isArray(item) ? item[1] : item && item.title;
      if (typeof phrase !== 'string' || typeof title !== 'string') continue;
      const phraseTokens = rawTokens(phrase, normalize);
      if (phraseTokens.length && containsSequence(questionRaw, phraseTokens)
          && !synonymByTitle.has(title)) {
        synonymByTitle.set(title, phraseTokens);
      }
    }

    const results = [];
    for (const entry of entries) {
      const titleWords = titleWordsOf.get(entry);
      if (!titleWords.length) continue;
      const exact = titleWords.filter((word) => questionSet.has(word));
      const typo = [];
      for (const word of titleWords) {
        if (questionSet.has(word)) continue;
        const near = questionWords.some((asked) =>
          Math.max(word.length, asked.length) >= TYPO_MIN_LONGER
          && Math.min(word.length, asked.length) >= TYPO_MIN_SHORTER
          && editDistanceOne(word, asked));
        if (near) typo.push(word);
      }
      const synonymTokens = synonymByTitle.get(entry.title) || null;
      const fullTitle = titleWords.length >= 2
        && containsSequence(questionRaw, rawTokens(entry.title, normalize));
      const matched = [...exact, ...typo];
      const run = longestRun(titleWords, questionWords);
      const anchor = (word) => !isCommon(word) && !WEAK_WORDS.has(word);
      const eligible = !!synonymTokens || fullTitle
        || (matched.length >= 2 && exact.length >= 1 && matched.some(anchor))
        || (exact.length >= 3 && exact.length / titleWords.length >= 0.5)
        || exact.some((word) => isRare(word) && !WEAK_WORDS.has(word))
        || (run.length >= 2 && run.some((word) => !isCommon(word)));
      if (!eligible) continue;
      let score = exact.reduce((sum, word) => sum + idf(word), 0)
        + typo.reduce((sum, word) => sum + SCORE.typoFactor * idf(word), 0)
        + SCORE.coverage * ((exact.length + 0.5 * typo.length) / titleWords.length)
        + (run.length >= 2 ? SCORE.phrasePerExtra * (run.length - 1) : 0)
        + (fullTitle ? SCORE.fullTitle : 0)
        + (synonymTokens ? SCORE.synonym : 0);
      // Menu cha + nhóm màn hình: chỉ cộng nhẹ sau khi đã có khớp từ thật.
      const parentWords = new Set(entry.menuPath.slice(0, -1).flatMap((part) => words(part)));
      const parentMatched = [...parentWords]
        .filter((word) => questionSet.has(word) && !titleWords.includes(word));
      score += Math.min(SCORE.parentMax, SCORE.parentWord * parentMatched.length);
      if (screenGroup && rawTokens(entry.menuPath[0], normalize).join(' ') === screenGroup) {
        score += SCORE.screenGroup;
      }

      const titleDisplay = displayMap(entry.title, normalize);
      const show = (word) => titleDisplay.get(word) || word;
      let reason;
      if (synonymTokens) {
        const phrase = synonymTokens.map((word) => questionDisplay.get(word) || word).join(' ');
        reason = `Khớp cụm đồng nghĩa đã xác minh “${phrase}”`;
      } else if (run.length >= 2) {
        reason = `Khớp “${run.map(show).join(' ')}” trong tên chức năng`;
      } else if (exact.length) {
        reason = `Khớp từ ${exact.slice(0, 4).map((word) => `“${show(word)}”`).join(', ')} trong tên chức năng`;
      } else {
        reason = 'Khớp gần đúng tên chức năng';
      }
      if (!synonymTokens && typo.length) {
        reason += `; gần đúng ${typo.slice(0, 2).map((word) => `“${show(word)}”`).join(', ')}`;
      }

      results.push({
        title: entry.title,
        menuPath: [...entry.menuPath],
        route: entry.route || undefined,
        answer: entry.answer || undefined,
        reason,
        score: Math.round(score * 10000) / 10000,
        titleLength: titleWords.length,
        pathKey: entry.menuPath.map((part) => normalize(part)).join('\u0001'),
      });
    }

    // Điểm giảm dần; hòa thì tên ngắn hơn trước, rồi đường menu ổn định.
    results.sort((a, b) => b.score - a.score
      || a.titleLength - b.titleLength
      || compareStrings(a.pathKey, b.pathKey)
      || compareStrings(a.menuPath.join('\u0001'), b.menuPath.join('\u0001')));
    return results.slice(0, limit).map(({ titleLength, pathKey, ...suggestion }) => suggestion);
  }

  function create(defaultDeps) {
    return {
      suggest: (options) => suggest({
        ...(options || {}),
        deps: { ...(defaultDeps || {}), ...((options && options.deps) || {}) },
      }),
    };
  }

  const api = { suggest, create };
  globalThis.HisMenuSuggestions = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
