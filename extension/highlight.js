// Home&Clinic - Chatbot — step-by-step menu highlight on Home&Clinic pages.
// Highlights menu labels with a warning-triangle overlay. Auto-open
// (only when the user explicitly selects it) clicks navigation items
// only. It never reads form values, cookies, passwords or tokens.
// Dau chong trung theo DUNG version manifest. Dau co dinh
// '1.8.6-test-connect' cua moi ban khien tab mo truoc khi cap nhat/
// Reload addon khong cai duoc content script moi: script cu bi Chrome
// cat (ping khong phan hoi), panel tiem lai nhung moi phan deu thay dau
// cu va tu choi chay. Cung version tiem lai la no-op; khac version thi
// the he moi thay the he cu (listener DOM cua he cu kiem generation nen
// nam im, khong chong listener). Chi dung thuoc tinh window vi tiem lai
// cung file khong duoc khai bao lai const/let cap cao nhat.
(() => {
  let version = '';
  try { const m = chrome.runtime.getManifest(); version = m.version_name || m.version || ''; } catch (error) { /* ngoai extension */ }
  window.__hisChatbotContentVersion = version || 'khong-ro-version';
  if (window.__hisChatbotGenerationVersion !== window.__hisChatbotContentVersion) {
    window.__hisChatbotGeneration = (window.__hisChatbotGeneration || 0) + 1;
    window.__hisChatbotGenerationVersion = window.__hisChatbotContentVersion;
  }
  // Cung luat che dinh danh voi chatbot.js: toan so, >=4 so lien tiep,
  // UUID, chuoi dai tron nhieu so. Slug ban do co so le (his4, mau09,
  // tt22) giu nguyen; luat cu che dt-ht-lt-his4 thanh :id.
  window.__hisChatbotCleanRoute = (route) => String(route || '').split('/').map((seg) => {
    const digits = (seg.match(/\d/g) || []).length;
    return (/^\d+$/.test(seg) || /\d{4,}/.test(seg)
      || /^[0-9a-f]{8}-[0-9a-f-]{13,}$/i.test(seg)
      || (seg.length >= 12 && digits >= 4)) ? ':id' : seg;
  }).join('/');
  window.__hisChatbotCurrentRoute = () => {
    const url = new URL(location.href);
    const hashRoute = /^#!?\//.test(url.hash)
      ? url.hash.replace(/^#!?/, '').split('?')[0] : '';
    return window.__hisChatbotCleanRoute(
      hashRoute.split('/').filter(Boolean).length ? hashRoute : url.pathname);
  };
})();

(() => {
  if (window.__hisChatbotHighlightInstalled === window.__hisChatbotContentVersion) return;
  window.__hisChatbotHighlightInstalled = window.__hisChatbotContentVersion;
  const generation = window.__hisChatbotGeneration;
  const isCurrent = () => generation === window.__hisChatbotGeneration;

  const STYLE_ID = 'his-chatbot-highlight-style';
  const ICON_ID = 'his-chatbot-highlight-icon';
  const BADGE_ID = 'his-chatbot-highlight-badge';
  let state = null;
  let autoNav = null; // {cancelled} token for auto-open
  let activeNav = null; // {navId, path, index, finished} for the panel timeline
  // Chan doan lan dieu huong gan nhat cho phien Admin: duong menu da
  // biet + so ung vien tung cap + ket qua. Khong chu trang/ho so, chi o
  // bo nho tab, panel chi xin khi Admin dang mo.
  let lastNavDiagnostic = null;
  function beginNavDiagnostic(mode, path) {
    lastNavDiagnostic = { mode, path: [...path], steps: [], outcome: 'đang chạy', overflow: '' };
    return lastNavDiagnostic;
  }
  window.__hisChatbotLastNavDiagnostic = () => lastNavDiagnostic
    ? JSON.parse(JSON.stringify(lastNavDiagnostic)) : null;
  function reportProgress(index, status) {
    if (lastNavDiagnostic && status !== 'current') {
      lastNavDiagnostic.outcome = { done: 'hoàn thành', error: `dừng ở cấp ${index + 1}`,
        stopped: 'đã dừng/hủy' }[status] || status;
    }
    if (!activeNav) return;
    activeNav.index = index;
    if (status === 'done' || status === 'error') activeNav.finished = true;
    try {
      chrome.runtime.sendMessage({ type: 'his-chatbot-nav-progress', navId: activeNav.navId,
        path: activeNav.path, index, total: activeNav.path.length, status });
    } catch (error) { /* panel may be closed */ }
  }
  let iconFrame = null;
  let navKeepTimer = null;
  let badgeTimer = null;
  let syntheticHoverAt = 0;
  let hoverAdvanceTimer = null;
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const escapeHtml = (value) => String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

  const normalize = (value) => String(value ?? '')
    .replace(/\s+/g, ' ').trim().toLocaleLowerCase('vi-VN')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');

  function ensureStyle() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
      .his-chatbot-highlight-target {
        outline: 3px solid #f5c400 !important;
        outline-offset: 0 !important;
        box-shadow: 0 0 0 4px rgba(245, 196, 0, .35) !important;
        border-radius: 6px !important;
        position: relative !important;
        z-index: 2147483646 !important;
        animation: his-chatbot-pulse 1s ease-in-out infinite alternate;
      }
      @keyframes his-chatbot-pulse {
        from { box-shadow: 0 0 0 3px rgba(232, 89, 12, .35); }
        to { box-shadow: 0 0 0 9px rgba(232, 89, 12, .12); }
      }
      #${BADGE_ID} {
        position: fixed; left: 16px; bottom: 16px; z-index: 2147483647;
        background: #17202a; color: #fff; font: 14px/1.45 Arial, sans-serif;
        padding: 10px 14px; border-radius: 10px; max-width: 360px;
        box-shadow: 0 8px 24px rgba(0,0,0,.3);
      }
      #${BADGE_ID} b { color: #ffa94d; }
      #${BADGE_ID} button {
        margin-left: 10px; border: 0; border-radius: 6px; padding: 3px 9px;
        background: #e8590c; color: #fff; cursor: pointer; font-weight: 700;
      }
      #${ICON_ID} {
        position: fixed; z-index: 2147483647; width: 36px; height: 33px;
        pointer-events: none; line-height: 0;
        filter: drop-shadow(0 2px 3px rgba(0,0,0,.35));
        animation: his-chatbot-icon-bounce .7s ease-in-out infinite alternate;
      }
      #${ICON_ID} svg { width: 100%; height: 100%; display: block; }
      @keyframes his-chatbot-icon-bounce {
        from { transform: translateY(0); }
        to { transform: translateY(-4px); }
      }
      @media (prefers-reduced-motion: reduce) {
        .his-chatbot-highlight-target, #${ICON_ID} { animation: none !important; }
      }
`;
    document.documentElement.appendChild(style);
  }

  // 1.9.19: thanh menu/header that co the la custom element hoac
  // nam trong shadow DOM mo (anh that 18/12/2026: thanh ngang hien ro
  // Trang chu/Ngoai tru/... ma Highlight bao chua thay, dau panel
  // khong hien ten co so). Quet sau co gioi han qua composed tree:
  // childNodes + shadowRoot mo + slot assignedNodes. Shadow dong
  // (closed) khong doc duoc thi dung, khong doan. Moi luat an toan cu
  // (nhan chinh xac cap 1 da khao sat, hinh hoc hang tren >=3 nhan,
  // loai form/bang/tab/menu con doc, trung mo ho dung) giu nguyen.
  const isCustomTag = (el) => /^[a-z][a-z0-9]*-[a-z0-9-]+$/i.test(String(el?.tagName || ''));
  function composedParent(el) {
    if (!el) return null;
    if (el.parentElement) return el.parentElement;
    try { return el.getRootNode?.()?.host || null; } catch (error) { return null; }
  }
  function composedAncestors(el, maxDepth = 24) {
    const out = []; let node = el;
    while (node && out.length < maxDepth) { out.push(node); node = composedParent(node); }
    return out;
  }
  function composedClosest(el, selector) {
    return composedAncestors(el).find((node) => node.matches?.(selector)) || null;
  }
  function composedContains(ancestor, el) {
    return Boolean(ancestor && el && composedAncestors(el).includes(ancestor));
  }
  function inShadow(el) {
    try { return Boolean(el?.getRootNode?.()?.host); } catch (error) { return false; }
  }
  // Duyet sau co tran node/do sau; prune(el) true thi khong xuong con
  // (dung cat nhanh duoi dai tren khi quet menu cap 1/header).
  function deepElements(root, { maxNodes = 9000, maxDepth = 28, prune = null } = {}) {
    const out = []; const seen = new Set();
    const start = root === document ? document.documentElement : root;
    const stack = start ? [{ node: start, depth: 0 }] : [];
    while (stack.length && out.length < maxNodes) {
      const { node, depth } = stack.pop();
      if (!node || seen.has(node)) continue;
      seen.add(node);
      if (node !== start) out.push(node);
      if (depth >= maxDepth) continue;
      if (prune && node !== start && prune(node)) continue;
      const kids = [];
      const pushKids = (parent) => {
        for (const child of parent?.childNodes || []) {
          if (child.nodeType === 1 || (child.tagName && child.nodeType === undefined)) kids.push(child);
        }
      };
      pushKids(node);
      if (node.shadowRoot) pushKids(node.shadowRoot);
      if (String(node.tagName || '').toLowerCase() === 'slot' && node.assignedNodes) {
        try { node.assignedNodes({ flatten: true })
          .filter((n) => n.nodeType === 1 || n.tagName).forEach((n) => kids.push(n)); } catch (error) { /* slot la */ }
      }
      for (let i = kids.length - 1; i >= 0; i -= 1) stack.push({ node: kids[i], depth: depth + 1 });
    }
    return out;
  }
  // Chu sau gom ca shadow/slot, co tran do dai de khong doc than trang.
  function deepText(el, maxLen = 400) {
    let text = ''; let budget = 600;
    const walk = (node, depth) => {
      if (!node || depth > 20 || budget <= 0 || text.length > maxLen) return;
      budget -= 1;
      for (const child of node.childNodes || []) {
        if (child.nodeType === 3) { text += ` ${child.textContent}`; continue; }
        if (!child.tagName) continue;
        if (child.matches?.('svg, script, style, template')) continue;
        walk(child, depth + 1);
        if (child.shadowRoot) walk(child.shadowRoot, depth + 1);
        if (String(child.tagName || '').toLowerCase() === 'slot' && child.assignedNodes) {
          try { child.assignedNodes({ flatten: true }).forEach((n) => {
            if (n.nodeType === 3) text += ` ${n.textContent}`; else walk(n, depth + 1);
          }); } catch (error) { /* bo qua */ }
        }
      }
    };
    walk(el, 0);
    if (el?.shadowRoot) walk(el.shadowRoot, 0);
    return text.replace(/\s+/g, ' ').trim().slice(0, maxLen);
  }
  globalThis.__hisChatbotDeep = { deepElements, deepText, composedParent,
    composedAncestors, composedClosest, composedContains, inShadow, isCustomTag };
  let highlightedEl = null;
  function markHighlight(el) {
    clearHighlight();
    highlightedEl = el;
    el.classList.add('his-chatbot-highlight-target');
    // Style document khong vao shadow DOM: dat inline !important de
    // muc trong shadow van sang; clearHighlight go dung cac thuoc tinh.
    try {
      el.style.setProperty('outline', '3px solid #f5c400', 'important');
      el.style.setProperty('outline-offset', '0', 'important');
      el.style.setProperty('box-shadow', '0 0 0 4px rgba(245, 196, 0, .35)', 'important');
      el.style.setProperty('border-radius', '6px', 'important');
    } catch (error) { /* class van la duong chinh ngoai shadow */ }
  }
  function clearHighlight() {
    if (iconFrame !== null) { cancelAnimationFrame(iconFrame); iconFrame = null; }
    document.getElementById(ICON_ID)?.remove();
    document.querySelectorAll('.his-chatbot-highlight-target')
      .forEach((el) => el.classList.remove('his-chatbot-highlight-target'));
    if (highlightedEl) {
      highlightedEl.classList?.remove('his-chatbot-highlight-target');
      try {
        for (const prop of ['outline', 'outline-offset', 'box-shadow', 'border-radius']) {
          highlightedEl.style.removeProperty(prop);
        }
      } catch (error) { /* phan tu da roi DOM */ }
      highlightedEl = null;
    }
  }


  function clearBadgeTimer() {
    if (badgeTimer) { clearTimeout(badgeTimer); badgeTimer = null; }
  }

  // 1.9.9 chốt cuối: hộp góc dưới trái trang giữ lại, nhưng hoàn
  // thành tự đóng sau khoảng 2 giây; lỗi/dừng tự đóng sau 8 giây đủ
  // đọc và vẫn có nút Đóng rõ. Đang chạy có nút Dừng. Panel chat cũng
  // tự đóng sau hoàn tất và có Đóng đóng sớm.
  function showBadge(html, autoDismissMs = 0) {
    clearBadgeTimer();
    ensureStyle();
    let badge = document.getElementById(BADGE_ID);
    if (!badge) {
      badge = document.createElement('div');
      badge.id = BADGE_ID;
      document.body.appendChild(badge);
    }
    badge.innerHTML = html;
    const close = badge.querySelector('button');
    if (close) close.addEventListener('click', stop);
    if (autoDismissMs > 0) {
      badgeTimer = setTimeout(() => {
        badgeTimer = null;
        if (document.getElementById(BADGE_ID) === badge) badge.remove();
      }, autoDismissMs);
    }
  }

  // Self-drawn SVG: rounded yellow triangle, thick black border, black "!".
  const WARNING_SVG = '<svg viewBox="0 0 48 44" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">'
    + '<path d="M24 4.5 44 39.5H4Z" fill="#ffc400" stroke="#111" stroke-width="4.5" stroke-linejoin="round"/>'
    + '<path d="M21.4 15h5.2l-.7 13h-3.8Z" fill="#111"/><circle cx="24" cy="33.6" r="2.7" fill="#111"/></svg>';

  function placeIcon(icon, el) {
    const rect = el.getBoundingClientRect();
    const w = 36; const h = 33; const margin = 4;
    // Prefer the top-right corner; flip to the left / below the top edge
    // near viewport edges, then clamp so the icon is never off-screen.
    let left = rect.right - w + 10;
    if (left + w > window.innerWidth - margin) left = rect.left - 10;
    let top = rect.top - h + 12;
    if (top < margin) top = rect.top + 4;
    left = Math.min(Math.max(left, margin), Math.max(margin, window.innerWidth - w - margin));
    top = Math.min(Math.max(top, margin), Math.max(margin, window.innerHeight - h - margin));
    icon.style.left = `${Math.round(left)}px`;
    icon.style.top = `${Math.round(top)}px`;
  }

  function showIcon(el) {
    ensureStyle();
    document.getElementById(ICON_ID)?.remove();
    const icon = document.createElement('div');
    icon.id = ICON_ID;
    icon.setAttribute('aria-hidden', 'true');
    icon.innerHTML = WARNING_SVG;
    document.body.appendChild(icon);
    placeIcon(icon, el);
    // Follow scroll / resize / layout changes while this step is active.
    const tick = () => {
      if (!icon.isConnected || !el.isConnected) { iconFrame = null; return; }
      placeIcon(icon, el);
      iconFrame = requestAnimationFrame(tick);
    };
    iconFrame = requestAnimationFrame(tick);
  }

  let highlightExpiryTimer = null;
  function armHighlightExpiry() {
    if (highlightExpiryTimer) clearTimeout(highlightExpiryTimer);
    // Highlight thu cong khong treo vo han: 45 giay khong sang buoc
    // moi thi tu tat khung/badge/icon.
    highlightExpiryTimer = setTimeout(() => { highlightExpiryTimer = null; stop(); }, 45000);
  }
  function stop() {
    if (highlightExpiryTimer) { clearTimeout(highlightExpiryTimer); highlightExpiryTimer = null; }
    if (hoverAdvanceTimer) { clearTimeout(hoverAdvanceTimer); hoverAdvanceTimer = null; }
    if (navKeepTimer) { clearInterval(navKeepTimer); navKeepTimer = null; }
    if (activeNav && !activeNav.finished) reportProgress(activeNav.index || 0, 'stopped');
    if (autoNav) autoNav.cancelled = true;
    state = null;
    clearHighlight();
    clearBadgeTimer();
    document.getElementById(BADGE_ID)?.remove();
  }

  function isVisible(el) {
    const rect = el.getBoundingClientRect();
    const style = window.getComputedStyle(el);
    return rect.width > 0 && rect.height > 0
      && style.display !== 'none' && style.visibility !== 'hidden';
  }

  function ownText(el) {
    let text = '';
    for (const node of el.childNodes) {
      if (node.nodeType === Node.TEXT_NODE) text += node.textContent;
    }
    for (const node of el.shadowRoot?.childNodes || []) {
      if (node.nodeType === Node.TEXT_NODE) text += node.textContent;
    }
    return text.replace(/\s+/g, ' ').trim();
  }
  const LEAF_TAGS = new Set(['a', 'button', 'li', 'span', 'div', 'p', 'strong', 'b', 'small', 'label']);
  const isMenuLeaf = (el) => LEAF_TAGS.has(String(el?.tagName || '').toLowerCase())
    || isCustomTag(el)
    || ['menuitem', 'button', 'treeitem'].includes(el?.getAttribute?.('role') || '');
  const EXCLUDED_SCOPE = `#${BADGE_ID}, #${ICON_ID}, #his-chatbot-float-panel, #his-chatbot-bubble, `
    + '[role="tablist"], [role="tab"], table, [role="grid"]';
  // Quet sau dai tren co cache ngan: menu cap 1 chi o dai tren cung,
  // cat nhanh form/bang/tab va nhanh nam han duoi dai de khong doc
  // than trang. Cache 150ms tranh quet lai cho tung ung vien.
  let topBandCache = { at: 0, els: [] };
  function topBandElements() {
    if (Date.now() - topBandCache.at < 150 && topBandCache.els.length) return topBandCache.els;
    const els = deepElements(document, { prune: (el) => {
      if (el.matches?.('form, table, [role="grid"], [role="tablist"], script, style, template')) return true;
      const r = el.getBoundingClientRect();
      return r.top > 280 && r.height > 0;
    } });
    topBandCache = { at: Date.now(), els };
    return els;
  }

  // Vùng menu/điều hướng duy nhất addon được chạm vào.
  const NAV_SCOPE = 'nav, header, aside, app-header, app-topbar, app-navbar, app-menu, '
    + '[role="navigation"], [role="menu"], [role="menubar"], [role="tree"], '
    + '[class*="menu" i], [class*="sidebar" i], [class*="navigation" i], [class*="navbar" i], '
    + '[class*="nav-item" i], [class*="nav-link" i], [class*="topbar" i], [class*="header" i], '
    + '[class*="dropdown" i], .cdk-overlay-pane';
  // ---- Menu cha -> menu con (tên có thể lặp lại) ----
  // Cấp sau CHỈ được tìm bên trong đúng menu con mà cấp trước mở ra —
  // không tìm lại toàn trang theo tên, không lấy phần tử đầu tiên
  // trùng chữ, không lấy tab/nội dung trang trùng tên.
  const MENU_CONTAINER = '[role="menu"], [class*="submenu" i], [class*="sub-menu" i], '
    + '[class*="dropdown-menu" i], .cdk-overlay-pane, ul';
  const SUBMENU_LIKE = '[role="menu"], [class*="submenu" i], [class*="sub-menu" i], '
    + '[class*="dropdown-menu" i], .cdk-overlay-pane';
  function displayLabel(path, index) {
    const label = path[index];
    if (path.filter((item) => normalize(item) === normalize(label)).length < 2) return label;
    return index < path.length - 1 ? `${label} ▸` : `${label} (menu con)`;
  }
  const MATERIAL_MENU_ICONS = /(arrow_drop_down|arrow_drop_up|expand_more|expand_less|keyboard_arrow_down|keyboard_arrow_right|keyboard_arrow_left|chevron_right|chevron_left)/gi;
  // Chuan hoa de SO nhan: mui ten/hinh trang tri, glyph icon font (vung
  // rieng PUA), ky tu rong 0, khoang trang la. Sau chuan hoa van khop
  // CHINH XAC ca nhan, khong khop mot phan o duong Tu mo.
  const cleanLabel = (value) => normalize(String(value || '')
    .replace(/[\u200b-\u200d\ufeff\u00ad\ue000-\uf8ff]/g, ' ')
    .replace(/[▸▾›‹»«>⌄⌵▼▶►◄▲▴▹▿❯❮→∨∧]/g, ' ').replace(MATERIAL_MENU_ICONS, ' ')
    .replace(/\(\s*\d+\s*\)\s*$/, ''));
  // Thanh ngang tren cung that co the dung the/class tuy bien
  // (navbar/nav-item/top-menu...) khong khop NAV_SCOPE; ban 1.4.6 tung
  // phai tim o dai tren cung, P0-006 sau do bo fallback toan trang nen
  // loi nay quay lai. Du phong 1.9.8 KHONG quet toan trang: chi muc
  // cap 1 nhan chinh xac, bam duoc, o dai tren cung va nam trong mot
  // hang chua it nhat 3 nhan menu cap 1 da khao sat cung dong. Nut
  // nghiep vu trung nhan don le/o noi dung chinh khong du bang chung;
  // hai ung vien cung du bang chung thi chooseCandidate dung mo ho.
  // 0.5.0-test Home&Clinic: nhãn menu cấp 1 thật khảo sát tại
  // homeclinic.vncare.vn/home (home-clinic-menu.js nạp trước file này
  // trong content script); dự phòng ghi cứng cùng danh sách khi file
  // dữ liệu menu không nạp được. Highlight vẫn chỉ sáng nhãn đọc thật
  // trên trang, không đoán vị trí theo route.
  const TOP_LEVEL_LABELS = (Array.isArray(globalThis.HOME_CLINIC_TOP_LEVEL_LABELS)
    && globalThis.HOME_CLINIC_TOP_LEVEL_LABELS.length
    ? globalThis.HOME_CLINIC_TOP_LEVEL_LABELS
    : ['BookMark', 'Dashboard', 'Quản Lý Tiếp Đón', 'Quản Lý Khám Bệnh',
      'Quản Lý Viện Phí', 'Quản Lý Bán Thuốc', 'Chăm Sóc Khách Hàng',
      'Báo Cáo', 'Danh Mục Dịch Vụ Kỹ Thuật', 'Hệ Thống', 'Tool Sửa Dữ Liệu'])
    .map((label) => cleanLabel(label));
  const TOP_LEAF_SELECTOR = 'a, button, li, span, div, p, strong, b, small, label, [role="menuitem"], [role="button"]';
  // Mục menu đang chọn trên thanh ngang
  // nhưng Highlight báo chưa thấy. Thanh thật có thể nằm trong main
  // bao toàn app hoặc wrapper ngang mang class dropdown-menu; luật cũ
  // loại cả hai, và ứng viên trùng nhãn khiến chọn mơ hồ dừng. Nay
  // main/wrapper ngang chỉ qua khi hàng trên cùng có nhiều nhãn cấp 1
  // đã khảo sát; form/bảng/tab/menu con dọc vẫn loại tuyệt đối.
  function inVerticalSubmenu(el) {
    const box = composedClosest(el, SUBMENU_LIKE);
    if (!box || box === el) return false;
    const r = box.getBoundingClientRect();
    // Wrapper ngang của cả thanh menu: thấp, rộng, ở dải trên. Menu
    // con dọc thật cao hơn hoặc hẹp hơn nên vẫn bị loại.
    return !(r.top >= -4 && r.top <= 220 && r.height <= 96 && r.width >= 300);
  }
  function isActiveMenuItem(el) {
    for (const node of composedAncestors(el).slice(0, 5)) {
      const cls = ` ${String(node.className || '').toLowerCase()} `;
      if (/\s(active|selected|current|is-active|is-selected|dang-chon|menu-active|nav-active)\s/.test(cls)) return true;
      const current = node.getAttribute?.('aria-current');
      if (current && current !== 'false') return true;
      if (node.getAttribute?.('aria-selected') === 'true') return true;
      if (node.getAttribute?.('data-active') === 'true') return true;
    }
    return false;
  }
  function topLabelOf(el) {
    const own = cleanLabel(ownText(el));
    const named = cleanLabel(el.getAttribute?.('aria-label') || el.getAttribute?.('title') || '');
    if (TOP_LEVEL_LABELS.includes(own)) return own;
    if (TOP_LEVEL_LABELS.includes(named)) return named;
    const full = cleanLabel(elementLabel(el));
    return TOP_LEVEL_LABELS.includes(full) ? full : '';
  }
  function topRowLabels(item) {
    const rect = item.getBoundingClientRect();
    const centerY = rect.top + rect.height / 2;
    const labels = new Set();
    for (const el of topBandElements()) {
      if (!isMenuLeaf(el) || !isVisible(el)) continue;
      if (composedClosest(el, `${EXCLUDED_SCOPE}, form`)) continue;
      if (inVerticalSubmenu(el)) continue;
      const r = el.getBoundingClientRect();
      if (r.top < -4 || r.top > 220 || Math.abs((r.top + r.height / 2) - centerY) > 30 || r.height > 96) continue;
      const found = topLabelOf(el);
      if (found) labels.add(found);
    }
    return labels;
  }
  function isTopBarMenuItem(item, label) {
    if (!item || !TOP_LEVEL_LABELS.includes(cleanLabel(label))) return false;
    if (composedClosest(item, `${EXCLUDED_SCOPE}, form`)) return false;
    if (inVerticalSubmenu(item)) return false;
    const rect = item.getBoundingClientRect();
    if (!isVisible(item) || rect.top < -4 || rect.top > 220 || rect.height < 12 || rect.height > 96 || rect.width < 28) return false;
    const labels = topRowLabels(item);
    // Nút nghiệp vụ trong main nằm cùng hàng nhưng chồng hình học lên
    // mục menu thật không phải mục thanh ngang.
    for (const el of topBandElements()) {
      if (!isMenuLeaf(el) || composedContains(item, el) || composedContains(el, item)) continue;
      if (!isVisible(el) || composedClosest(el, 'table, [role="grid"], [role="tablist"], [role="tab"], form')) continue;
      if (inVerticalSubmenu(el)) continue;
      const found = topLabelOf(el);
      if (!found || found === cleanLabel(label)) continue;
      const r = el.getBoundingClientRect();
      const overlapX = Math.min(rect.left + rect.width, r.left + r.width) - Math.max(rect.left, r.left);
      const overlapY = Math.min(rect.top + rect.height, r.top + r.height) - Math.max(rect.top, r.top);
      if (overlapX > 8 && overlapY > 8) return false;
    }
    // Trong main bao toàn app đòi bằng chứng mạnh hơn: >=4 nhãn cùng
    // hàng, hoặc mục đang active/selected kèm >=3 nhãn. Nội dung form
    // trùng nhãn không có hàng menu này nên không qua.
    const needed = composedClosest(item, 'main') && !isActiveMenuItem(item) ? 4 : 3;
    return labels.size >= needed && labels.has(cleanLabel(label));
  }
  const inNavScope = (item, label, topLevel = false) => Boolean(composedClosest(item, NAV_SCOPE))
    || (topLevel && isTopBarMenuItem(item, label));
  // Nhan cua mot muc menu: bo icon (mat-icon chua chu nhu "home",
  // "people", "expand_more"), mui ten, so dem badge va menu con long
  // ben trong, ke ca nhan nam trong custom element/shadow DOM/slot va
  // tach node (Ngoai + tru). Sau chuan hoa van khop chinh xac ca nhan.
  function elementLabel(el) {
    let text = '';
    const walk = (node, depth) => {
      if (!node || depth > 20 || text.length > 240) return;
      for (const child of node.childNodes || []) {
        if (child.nodeType === 3) { text += ` ${child.textContent}`; continue; }
        if (!child.tagName) continue;
        if (child.matches?.('svg, i, mat-icon, [aria-hidden="true"], [class*="icon" i], '
          + '[class*="caret" i], [class*="chevron" i], [class*="arrow" i], '
          + '[class*="badge" i], [class*="count" i]')) continue;
        if (child.matches?.(MENU_CONTAINER)) continue;
        if (/^(home|people|person|group|local_hospital|medical_services|payments|science|bed|medication|description|settings|menu|more_vert|more_horiz|expand_more|expand_less|arrow_drop_down|chevron_right)$/
          .test(deepText(child, 60).trim())) continue;
        walk(child, depth + 1);
        if (child.shadowRoot) walk(child.shadowRoot, depth + 1);
        if (String(child.tagName).toLowerCase() === 'slot' && child.assignedNodes) {
          try { child.assignedNodes({ flatten: true }).forEach((n) => {
            if (n.nodeType === 3) text += ` ${n.textContent}`; else walk(n, depth + 1);
          }); } catch (error) { /* bo qua slot la */ }
        }
      }
    };
    walk(el, 0);
    if (el?.shadowRoot) walk(el.shadowRoot, 0);
    return text.replace(/\s+/g, ' ').trim()
      || String(el.getAttribute?.('aria-label') || '').trim();
  }
  window.__hisChatbotElementLabel = elementLabel;
  function isDirectMenuItem(root, item) {
    const chain = composedAncestors(item).slice(1);
    for (const node of chain) {
      if (node === root) break;
      if (node.matches?.(MENU_CONTAINER)) {
        const above = chain.slice(chain.indexOf(node) + 1);
        for (const up of above) {
          if (up === root) break;
          if (up.matches?.('li, [role="menuitem"], [role="treeitem"]') || isCustomTag(up)) return false;
        }
      }
    }
    return true;
  }
  const isMenuContainer = (el) => Boolean(el?.matches?.(MENU_CONTAINER))
    || (isCustomTag(el) && /(submenu|sub-menu|dropdown|overlay|menu-panel)/i
      .test(`${el.tagName} ${el.className || ''}`));
  function visibleContainers() {
    return deepElements(document)
      .filter((el) => isMenuContainer(el) && isVisible(el)
        && (composedClosest(el, NAV_SCOPE) || el.matches('.cdk-overlay-pane, [role="menu"], [role="listbox"]')
          || isCustomTag(el))
        && !composedClosest(el, `#${BADGE_ID}, table, [role="grid"], [role="tablist"]`));
  }
  function submenuDom(el) {
    for (const attr of ['aria-controls', 'aria-owns']) {
      const id = el.getAttribute(attr)?.split(/\s+/)[0];
      if (!id) continue;
      const target = document.getElementById(id)
        || deepElements(document).find((node) => node.id === id);
      if (target) return target;
    }
    const roots = [el, composedClosest(el, 'li')].filter(Boolean);
    for (const root of roots) {
      const found = deepElements(root)
        .find((c) => c !== el && isMenuContainer(c) && !composedContains(c, el)
          && !composedClosest(c, 'table, [role="tablist"]'));
      if (found) return found;
    }
    const parent = composedParent(el);
    const sibling = [...(parent?.children || [])]
      .find((c) => c !== el && isMenuContainer(c));
    return sibling || null;
  }
  function hasSubmenu(el) {
    if (!el) return false;
    const li = composedClosest(el, 'li');
    const text = deepText(el, 240);
    return Boolean(submenuDom(el)
      || !['', 'false'].includes(el.getAttribute('aria-haspopup') || '')
      || el.hasAttribute('aria-expanded') || el.hasAttribute('aria-controls')
      || li?.hasAttribute('aria-expanded')
      || ['dropdown', 'menu'].includes(el.getAttribute('data-toggle') || el.getAttribute('data-bs-toggle') || '')
      || /has-children|has-child|has-submenu|dropdown-submenu|dropdown-toggle|menu-item-has-children|expandable|submenu-toggle/i.test(`${el.className} ${li?.className || ''}`)
      || /[▸›»▶▼▾⌄]/.test(text)
      || /(arrow_drop_down|expand_more|keyboard_arrow_down|keyboard_arrow_right|chevron_right)/i.test(text)
      || deepElements(el, { maxNodes: 300 }).some((node) => node.matches?.(
        '[class*="arrow" i], [class*="caret" i], [class*="chevron" i], [class*="expand" i], [class*="submenu-icon" i]')));
  }
  function hoverElement(el) {
    if (!el?.isConnected) return;
    syntheticHoverAt = Date.now();
    try { el.focus({ preventScroll: true }); } catch (error) { /* không focus được vẫn hover */ }
    const rect = el.getBoundingClientRect();
    const opts = { bubbles: true, cancelable: true, view: window, composed: true,
      clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2 };
    for (const type of ['pointerover', 'pointerenter', 'mouseover', 'mouseenter', 'mousemove']) {
      const Ctor = type.startsWith('pointer') && window.PointerEvent ? PointerEvent : MouseEvent;
      try { el.dispatchEvent(new Ctor(type, opts)); } catch (error) { /* bỏ qua loại sự kiện không hỗ trợ */ }
    }
  }
  // Phan tu cha bam duoc co the la div/custom element class tuy bien
  // boc span nhan + mui ten tach rieng, hoac host cua shadow chua
  // nhan. Chon to tien cao nhat van dung nguyen nhan, kich thuoc nhu
  // mot muc menu; thanh chua nhieu nhan khong bao gio khop nguyen
  // nhan nen khong bi chon nham. Khong suy tu listener.
  function menuItemElement(el, label) {
    const wanted = cleanLabel(label);
    const semantic = composedAncestors(el).slice(0, 5)
      .find((node) => node.matches?.('a, button, [role="menuitem"], [role="treeitem"], [role="button"]'));
    if (semantic && (cleanLabel(elementLabel(semantic)) === wanted
        || cleanLabel(semantic.getAttribute?.('aria-label') || '') === wanted)) return semantic;
    const li = composedClosest(el, 'li');
    if (li) {
      let inner = el;
      for (const node of composedAncestors(el).slice(1)) {
        if (node === li) break;
        if (cleanLabel(elementLabel(node)) === wanted) inner = node;
      }
      if (inner !== el || cleanLabel(elementLabel(el)) === wanted) return inner;
      if (cleanLabel(elementLabel(li)) === wanted) return li;
    }
    let item = el;
    for (const node of composedAncestors(el).slice(1, 7)) {
      const tag = String(node.tagName || '').toLowerCase();
      if (['body', 'html', 'main', 'form', 'table', 'ul', 'ol'].includes(tag)) break;
      if (node.matches?.(MENU_CONTAINER)) break;
      const rect = node.getBoundingClientRect();
      if (cleanLabel(elementLabel(node)) !== wanted
          || rect.height < 12 || rect.height > 96 || rect.width < 28 || rect.width > 360) break;
      item = node;
    }
    return item;
  }
  // Ca Tu mo lan Highlight thu cong chi tim trong NAV_SCOPE/dung
  // container cha (P0-006): khong fallback quet toan trang. Cap 1
  // ngoai NAV_SCOPE chi qua hinh hoc hang tren (isTopBarMenuItem) voi
  // nhan chinh xac da khao sat, ke ca custom element/shadow DOM.
  function menuCandidates(root, label, topLevel = false, strict = false) {
    const wanted = cleanLabel(label);
    const byItem = new Map();
    const pool = root === document ? topBandElements() : deepElements(root);
    for (const el of pool) {
      if (!isMenuLeaf(el) || isMenuContainer(el)) continue;
      if (composedClosest(el, EXCLUDED_SCOPE)) continue;
      if (!isVisible(el)) continue;
      const own = cleanLabel(ownText(el)); const full = cleanLabel(elementLabel(el));
      const named = cleanLabel(el.getAttribute?.('aria-label') || '');
      let score = 0;
      if (own === wanted || named === wanted) score = 100;
      else if (full === wanted) score = 90;
      else if (!strict && own.includes(wanted) && own.length <= wanted.length + 24) score = 60;
      if (!score) continue;
      const item = menuItemElement(el, label);
      if (!(root !== document && composedContains(root, item)) && !inNavScope(item, label, topLevel)) continue;
      if (topLevel && root === document && !composedClosest(item, NAV_SCOPE) && score < 90) continue;
      if (!isVisible(item) || (root !== document && !composedContains(root, item))) continue;
      if (topLevel && inVerticalSubmenu(item)) continue;
      if (root !== document && !isDirectMenuItem(root, item)) continue;
      if (!byItem.has(item) || score > byItem.get(item)) byItem.set(item, score);
    }
    const items = [...byItem].map(([el, score]) => ({ el, score }));
    const list = items.filter((c) => !items.some((o) => o !== c && composedContains(c.el, o.el)));
    const exact = list.filter((c) => c.score >= 90);
    return exact.length ? exact : list;
  }

  // Chan doan Admin an toan khi Highlight/Tu mo fail cap 1: chi nhan
  // cap 1 da khao sat, tag/class rut gon cua leaf/item/ancestor gan,
  // hinh hoc, active, shadow/custom, row labels, ly do loai, version.
  // Khong noi dung form/benh nhan/route/ten dang nhap.
  function safeClassList(el) {
    return String(el?.className || '').split(/\s+/).filter(Boolean)
      .map((token) => token.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40))
      .filter((token) => token && !/\d{5,}/.test(token)).slice(0, 6);
  }
  const safeNodeInfo = (el) => ({
    tag: String(el?.tagName || '').toLowerCase().slice(0, 40),
    class: safeClassList(el),
    custom: isCustomTag(el), inShadow: inShadow(el),
  });
  function topMenuDiagnostic(label) {
    const wantedLabel = TOP_LEVEL_LABELS.includes(cleanLabel(label)) ? label : 'Quản Lý Tiếp Đón';
    const wanted = cleanLabel(wantedLabel);
    const leafByItem = new Map();
    for (const el of deepElements(document)) {
      if (!isMenuLeaf(el) || isMenuContainer(el)) continue;
      const own = cleanLabel(ownText(el));
      const named = cleanLabel(el.getAttribute?.('aria-label') || '');
      if (own !== wanted && named !== wanted
          && cleanLabel(elementLabel(el)) !== wanted) continue;
      const item = menuItemElement(el, wantedLabel);
      const depth = composedAncestors(el).length;
      if (!leafByItem.has(item) || depth > leafByItem.get(item).depth) {
        leafByItem.set(item, { el, depth });
      }
    }
    const candidates = [];
    for (const [item, { el }] of leafByItem) {
      const rect = item.getBoundingClientRect();
      const rowLabels = topRowLabels(item);
      const active = isActiveMenuItem(item);
      let reason = 'accepted';
      if (!isVisible(item)) reason = 'not-visible';
      else if (composedClosest(item, 'form')) reason = 'in-form';
      else if (composedClosest(item, 'table, [role="grid"]')) reason = 'in-table-or-grid';
      else if (composedClosest(item, '[role="tablist"], [role="tab"]')) reason = 'in-tab';
      else if (inVerticalSubmenu(item)) reason = 'in-vertical-submenu';
      else if (rect.top < -4 || rect.top > 220) reason = 'below-top-band';
      else if (rect.height < 12 || rect.height > 96 || rect.width < 28) reason = 'item-size';
      else if (!composedClosest(item, NAV_SCOPE) && !isTopBarMenuItem(item, wantedLabel)) {
        reason = composedClosest(item, 'main') ? 'in-main-or-form' : 'row-labels<3';
      }
      candidates.push({
        label: wantedLabel,
        leafTag: String(el.tagName || '').toLowerCase(),
        itemTag: String(item.tagName || '').toLowerCase(),
        leafClass: safeClassList(el), itemClass: safeClassList(item),
        leaf: safeNodeInfo(el), item: safeNodeInfo(item),
        ancestors: composedAncestors(item).slice(1, 4).map(safeNodeInfo),
        active,
        rect: { top: Math.round(rect.top), left: Math.round(rect.left),
          width: Math.round(rect.width), height: Math.round(rect.height) },
        rowLabels: [...rowLabels],
        rowLabelCount: rowLabels.size, reason,
      });
      if (candidates.length >= 12) break;
    }
    const acceptedList = candidates.filter((c) => c.reason === 'accepted');
    const accepted = acceptedList.length;
    const activeAccepted = acceptedList.filter((c) => c.active).length;
    if (accepted > 1 && activeAccepted !== 1) acceptedList.forEach((c) => { c.reason = 'duplicate-ambiguous'; });
    else if (accepted > 1) acceptedList.forEach((c) => { if (!c.active) c.reason = 'duplicate-inactive'; });
    const rowLabels = new Set();
    for (const el of topBandElements()) {
      if (!isMenuLeaf(el) || !isVisible(el)) continue;
      if (composedClosest(el, 'table, [role="grid"], form, [role="tablist"], [role="tab"]')) continue;
      if (inVerticalSubmenu(el)) continue;
      const r = el.getBoundingClientRect();
      if (r.top < -4 || r.top > 220 || r.height > 96) continue;
      const found = topLabelOf(el);
      if (found) rowLabels.add(found);
    }
    return {
      contentScriptVersion: String(window.__hisChatbotContentVersion || ''),
      wantedLabel,
      topLabels: [...rowLabels],
      candidateCount: candidates.length,
      acceptedCount: accepted,
      ambiguous: accepted > 1 && activeAccepted !== 1,
      candidates,
    };
  }
  window.__hisChatbotTopMenuDiagnostic = topMenuDiagnostic;

  // 'match' | 'mismatch' | 'unknown' (không có href dùng được, vd menu
  // Angular chỉ có click handler): Tự mở chỉ chặn khi CHỨNG MINH sai route.
  function routeState(el, route) {
    if (!route) return 'unknown';
    const href = el.getAttribute?.('href') || deepElements(el, { maxNodes: 200 })
      .find((node) => node.getAttribute?.('href'))?.getAttribute('href') || '';
    if (!href || href === '#' || /^javascript:/i.test(href)) return 'unknown';
    let pathname = '';
    if (/^#!?\//.test(href)) pathname = href.replace(/^#!?/, '').split('?')[0];
    else {
      try {
        const url = new URL(href, window.location.href);
        pathname = /^#!?\//.test(url.hash)
          ? url.hash.replace(/^#!?/, '').split('?')[0] : url.pathname;
      } catch (error) { return 'unknown'; }
    }
    // So theo doan, bo tien to truoc "his" o ca hai ben. Luat hau to cu
    // doi phan chung >=3 doan nen href dung ma ngan (/trang-chu,
    // /bao-cao/bc, /emr/hsba khi thieu /new/his) bi coi la sai route va
    // Tu mo dung oan. href la cha cua route ban do (vd /xet-nghiem so
    // voi route con thong-tin-benh-nhan) la "chua chung minh sai", chi
    // route mau thuan that moi la mismatch.
    const core = (value) => {
      const segs = String(value || '').split(/[?#]/)[0].split('/').filter(Boolean);
      const at = segs.indexOf('his');
      return at >= 0 ? segs.slice(at + 1) : segs;
    };
    const a = core(pathname), b = core(route);
    if (!a.length || !b.length) return 'unknown';
    const endsWith = (segs, tail) => tail.length <= segs.length
      && tail.every((seg, i) => seg === segs[segs.length - tail.length + i]);
    const startsWith = (segs, head) => head.length <= segs.length
      && head.every((seg, i) => seg === segs[i]);
    if (endsWith(a, b) || startsWith(a, b)) return 'match';
    if (a.length >= 2 && startsWith(b, a)) return 'unknown';
    return 'mismatch';
  }
  function chooseCandidate(candidates, path, index, route, strict = false) {
    let list = candidates;
    if (!list.length) return null;
    const duplicate = path.filter((i) => normalize(i) === normalize(path[index])).length > 1;
    if (index < path.length - 1) {
      const parents = list.filter((c) => hasSubmenu(c.el));
      if (parents.length) list = parents;
      // Nhieu ung vien ma khong phan biet duoc cha: mo ho that, dung.
      // DUNG MOT ung vien nhan chinh xac trong dung container thi di
      // tiep du khong thay dau mui ten/aria (menu hover overlay
      // co the khong co dau nao); cap sau se tu dung neu menu con khong
      // mo ra. Luat cu dung oan ca cha-con trung ten o day.
      else if (list.length > 1) return null;
    } else {
      const leaves = list.filter((c) => !hasSubmenu(c.el));
      if (leaves.length) list = leaves;
      // La duy nhat bi nhan nham co menu con (icon mui ten trang tri)
      // van qua kiem route o duoi; nhieu ung vien con lai thi dung.
      if (route) {
        if (strict) {
          // Lá có href sai route bị loại hẳn; còn ứng viên khớp route thì
          // chỉ giữ ứng viên khớp.
          list = list.filter((c) => routeState(c.el, route) !== 'mismatch');
          const byRoute = list.filter((c) => routeState(c.el, route) === 'match');
          if (byRoute.length) list = byRoute;
          if (!list.length) return null;
        } else {
          const byRoute = list.filter((c) => routeState(c.el, route) === 'match');
          if (byRoute.length) list = byRoute;
        }
      }
    }
    if (list.length === 1) return list[0].el;
    // Cấp 1 trùng nhãn: đúng một mục đang active/selected/aria-current
    // (ảnh Dược xanh đang chọn) là bằng chứng phân biệt; hai mục cùng
    // active hoặc không mục nào active vẫn dừng mơ hồ, không chọn trái nhất.
    if (index === 0) {
      const active = list.filter((c) => isActiveMenuItem(c.el));
      if (active.length === 1) return active[0].el;
    }
    return null; // còn mơ hồ thì dừng tại cấp này
  }
  const parentLabel = (el) => elementLabel(el);
  function findSubmenu(parent, snapshot, label, strict = false) {
    const dom = submenuDom(parent);
    // Container con cua dung cha da xac minh (ke ca cha thanh ngang
    // ngoai NAV_SCOPE) la bang chung du; overlay tach roi van phai moi
    // hien sau hover va chua dung muc can tim o duoi.
    if (dom && (composedClosest(dom, NAV_SCOPE) || composedContains(parent, dom)
        || composedContains(composedClosest(parent, 'li'), dom)
        || isTopBarMenuItem(parent, parentLabel(parent)))) return dom;
    if (dom) return null; // container của cha ngoài NAV_SCOPE: không đoán overlay khác (cả Tự mở lẫn thủ công)
    // Menu con tách rời (overlay): chỉ nhận container MỚI hiện sau khi
    // mở đúng menu cha này, không chứa menu cha và chứa mục cần tìm.
    const fresh = visibleContainers().filter((c) => !(snapshot && snapshot.has(c))
      && !composedContains(c, parent) && menuCandidates(c, label, false, strict).length);
    // Mot overlay thuong la .cdk-overlay-pane > [role=menu] > ul: ba
    // container long nhau cung chua muc can tim, khong phai ba menu mo
    // ho. Giu lop ngoai cung; con hai overlay tach roi moi la mo ho.
    const outer = fresh.filter((c) => !fresh.some((o) => o !== c && composedContains(o, c)));
    return outer.length === 1 ? outer[0] : null;
  }
  async function resolveStep(ctx, index, token, timeoutMs = 4000) {
    const cached = ctx.resolved[index];
    if (cached?.isConnected && isVisible(cached) && inNavScope(cached, ctx.path[index], index === 0)) return cached;
    const strict = Boolean(ctx.strictAuto);
    const started = Date.now(); let lastHover = 0;
    while (!token?.cancelled) {
      let el = null; let candidates = []; let hasContainer = false;
      if (index === 0) {
        // Cap 1 trong menu thu gon: container overlay ma nut ⋮ vua mo
        // (muc trong do bi luat topLevel loai vi nam trong dropdown).
        const box = ctx.containers[0];
        if (box?.isConnected && isVisible(box)) {
          hasContainer = true;
          candidates = menuCandidates(box, ctx.path[0], false, strict);
        } else {
          hasContainer = true; // vung dieu huong cua trang
          candidates = menuCandidates(document, ctx.path[0], true, strict);
        }
        el = chooseCandidate(candidates, ctx.path, 0, ctx.route, strict);
      } else {
        const parent = ctx.resolved[index - 1];
        if (!parent?.isConnected) return null;
        if (Date.now() - lastHover > 250) { hoverElement(parent); lastHover = Date.now(); }
        let container = ctx.containers[index];
        // Container cu bi an/thay DOM khi menu dong mo lai: tim lai,
        // khong cho mai mot node da chet.
        if (!container?.isConnected || !isVisible(container)) {
          const found = findSubmenu(parent, ctx.snapshots[index - 1], ctx.path[index], strict);
          if (found && isVisible(found)) container = found;
        }
        if (container && isVisible(container)) {
          hasContainer = true;
          ctx.containers[index] = container;
          candidates = menuCandidates(container, ctx.path[index], false, strict);
          el = chooseCandidate(candidates, ctx.path, index, ctx.route, strict);
        }
      }
      if (ctx.diag) ctx.diag.steps[index] = { index, label: ctx.path[index],
        candidates: candidates.length, container: hasContainer };
      // P0-006 + hòa giải vòng 3: không đường nào có fallback quét
      // toàn trang. Không thấy trong NAV_SCOPE/container cha thì hết
      // thời gian chờ là dừng và nói rõ ở showStep/openByMenu.
      if (el) { ctx.resolved[index] = el; return el; }
      if (Date.now() - started >= timeoutMs) return null;
      await wait(50);
    }
    return null;
  }
  // Menu thu gon ⋮ cua thanh dieu huong (ban do: Ho So Benh An nam trong
  // ⋮; ⋮ cua luoi la hop chon cot, ngoai NAV_SCOPE/bang nen bi loai).
  // Chi bam khi DUNG MOT nut thu gon trong vung dieu huong, va chi nhan
  // overlay MOI hien sau cu bam do chua dung muc cap 1 can tim.
  async function openOverflowMenu(ctx, token) {
    if (ctx.overflowTried) return false;
    ctx.overflowTried = true;
    const strict = Boolean(ctx.strictAuto);
    const icons = ['⋮', '⋯', '…', '...', '☰', '≡', 'more_vert', 'more_horiz', 'menu'];
    const buttons = deepElements(document)
      .filter((el) => (el.matches?.('button, a, [role="button"], [role="menuitem"]') || isCustomTag(el))
        && isVisible(el) && composedClosest(el, NAV_SCOPE) && !composedClosest(el, SUBMENU_LIKE)
        && !composedClosest(el, `#${BADGE_ID}, table, [role="grid"], [role="tablist"]`))
      .filter((el) => {
        const text = deepText(el, 60);
        const named = String(el.getAttribute('aria-label') || el.getAttribute('title') || '').trim();
        return icons.includes(text)
          || /^(more_vert|more_horiz|thêm|xem thêm|menu|mở menu|danh mục khác)$/i.test(named);
      });
    const outer = buttons.filter((el) => !buttons.some((o) => o !== el && composedContains(o, el)));
    if (ctx.diag) ctx.diag.overflow = `${outer.length} nút thu gọn trong vùng điều hướng`;
    if (outer.length !== 1 || token?.cancelled) return false;
    const snapshot = new Set(visibleContainers());
    outer[0].click();
    const started = Date.now();
    while (!token?.cancelled && Date.now() - started < 1800) {
      const fresh = visibleContainers().filter((c) => !snapshot.has(c)
        && menuCandidates(c, ctx.path[0], false, strict).length);
      const boxes = fresh.filter((c) => !fresh.some((o) => o !== c && composedContains(o, c)));
      if (boxes.length === 1) {
        ctx.containers[0] = boxes[0];
        if (ctx.diag) ctx.diag.overflow = 'đã mở ⋮ duy nhất, thấy cấp 1 trong overlay';
        return true;
      }
      if (boxes.length > 1) return false; // mo ho that
      await wait(100);
    }
    return false;
  }
  function keepMenuOpen(ctx, index) {
    if (navKeepTimer) { clearInterval(navKeepTimer); navKeepTimer = null; }
    if (index < 1) return;
    // Giữ chuỗi menu cha mở trong lúc chỉ/bấm menu con.
    navKeepTimer = setInterval(() => ctx.resolved.slice(0, index).forEach(hoverElement), 500);
  }


  // Đóng cây menu sau khi tới form: dừng vòng hover giữ menu mở,
  // nhả hover/focus khỏi các menu cha và bấm ra vùng trống của trang.
  // Không bấm vào nút nghiệp vụ nào.
  function closeMenus(resolved) {
    if (navKeepTimer) { clearInterval(navKeepTimer); navKeepTimer = null; }
    const leave = (el) => {
      if (!el?.isConnected) return;
      const rect = el.getBoundingClientRect();
      const opts = { bubbles: true, cancelable: true, view: window,
        clientX: rect.left + rect.width / 2, clientY: Math.max(5, rect.top - 5) };
      for (const type of ['pointerout', 'pointerleave', 'mouseout', 'mouseleave']) {
        const Ctor = type.startsWith('pointer') && window.PointerEvent ? PointerEvent : MouseEvent;
        try { el.dispatchEvent(new Ctor(type, opts)); } catch (error) { /* bỏ qua */ }
      }
      try { el.blur?.(); } catch (error) { /* bỏ qua */ }
    };
    (resolved || []).slice().reverse().forEach(leave);
    try { document.activeElement?.blur?.(); } catch (error) { /* bỏ qua */ }
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    document.dispatchEvent(new KeyboardEvent('keyup', { key: 'Escape', bubbles: true }));
    const x = Math.max(5, window.innerWidth - 30);
    for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup']) {
      const Ctor = type.startsWith('pointer') && window.PointerEvent ? PointerEvent : MouseEvent;
      document.body.dispatchEvent(new Ctor(type, { bubbles: true, cancelable: true, view: window, clientX: x, clientY: 5 }));
    }
    // Nhắc lại sau khi form ổn định, phòng menu mở lại do hover còn sót.
    setTimeout(() => {
      (resolved || []).slice().reverse().forEach(leave);
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    }, 600);
  }

  async function showStep() {
    if (!state || !isCurrent()) return;
    const current = state;
    const { path, index } = state;
    if (index >= path.length) {
      reportProgress(path.length, 'done');
      // Hoan thanh la tat ngay khung/badge/icon, khong treo cho.
      stop();
      closeMenus(current.resolved);
      window.__hisChatbotNavDoneAt = Date.now();
      setTimeout(() => window.dispatchEvent(new CustomEvent('his-chatbot-highlight-form-now')), 700);
      return;
    }
    reportProgress(index, 'current');
    if (index > 0) showBadge(`<b>Bước ${index + 1}/${path.length}:</b> đang mở menu con “${escapeHtml(displayLabel(path, index))}”…`
      + '<button type="button">Dừng chỉ đường</button>');
    let el = await resolveStep(state, index, null, index === 0 ? 600 : 4000);
    if (!el && index === 0 && state === current
        && await openOverflowMenu(state, null)) {
      el = await resolveStep(state, 0, null, 1500);
    }
    // Da dung/huy hoac co luot dieu huong moi trong luc cho menu mo cham:
    // khong sang muc cua luot cu, khong cham state da bi xoa.
    if (state !== current || !isCurrent()) return false;
    clearHighlight();
    if (!el) {
      reportProgress(index, 'error');
      showBadge(`<b>Bước ${index + 1}/${path.length}:</b> chưa thấy chắc chắn “${escapeHtml(displayLabel(path, index))}”`
        + (index ? ' trong menu con vừa mở. Tôi dừng tại đây, không bấm đoán.' : ' trên thanh menu. Có thể menu đang thu gọn hoặc tài khoản chưa được cấp quyền.')
        + '<button type="button">Đóng</button>', 8000);
      state.waitingFor = null;
      return false;
    }
    markHighlight(el);
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollIntoView({ block: 'center', behavior: reduced ? 'auto' : 'smooth' });
    showIcon(el);
    state.waitingFor = el;
    state.lastStepAt = Date.now();
    armHighlightExpiry();
    state.snapshots[index] = new Set(visibleContainers());
    keepMenuOpen(state, index);
    reportProgress(index, 'current');
    const last = index === path.length - 1;
    showBadge(`<b>Bước ${index + 1}/${path.length}:</b> bấm “${escapeHtml(displayLabel(path, index))}” đang sáng`
      + `${last ? (index ? ' trong menu con để mở chức năng.' : ' để mở chức năng.') : (index === 0 ? ' để mở menu.' : ' để mở menu con bên phải.')}`
      + '<button type="button">Dừng chỉ đường</button>');
    return true;
  }

  const eventTarget = (event) => event.composedPath?.()[0] || event.target;
  // Chot 18/12/2026 12:40: Highlight thu cong tung buoc, KHONG timeline
  // tu chay, KHONG hover tu sang cap. Highlight buoc N cho nguoi dung
  // bam dung muc dang sang -> highlight mat -> doc menu cap tiep theo
  // -> highlight buoc N+1, toi muc cuoi. Bam sai muc khac khong nhay
  // buoc, nhac bam muc dang sang. Tu mo la che do rieng (openByMenu).
  document.addEventListener('click', (event) => {
    if (!isCurrent() || !state || !state.waitingFor) return;
    const target = eventTarget(event);
    if (composedClosest(target, `#${BADGE_ID}`)) return;
    if (composedContains(state.waitingFor, target)) {
      clearHighlight();
      state.index += 1;
      state.waitingFor = null;
      reportProgress(Math.min(state.index, state.path.length - 1), 'current');
      setTimeout(showStep, 120);
    } else {
      showBadge(`<b>Bước ${state.index + 1}/${state.path.length}:</b> anh/chị bấm mục “${escapeHtml(displayLabel(state.path, state.index))}” đang sáng nhé.`
        + '<button type="button">Dừng chỉ đường</button>');
    }
  }, true);

  // Tự mở chức năng bằng cách click lần lượt từng cấp menu trong cùng
  // phiên (mở thẳng route bằng URL thường bị hệ thống báo không cấp quyền).
  // Nhịp Tự mở: hiện Highlight + tam giác trước khi bấm để người dùng
  // kịp thấy, bấm, rồi chờ menu ổn định. Vừa = 450 + 200 ms/cấp
  // (người dùng thử v1.3.0 thấy 750 + 400 ms còn chậm).
  const NAV_PACE = {
    slow: { showMs: 750, settleMs: 400 },
    normal: { showMs: 450, settleMs: 200 },
    fast: { showMs: 250, settleMs: 120 },
  };
  // Kiểm lại ngay trước .click() (P0-006): DOM có thể đã đổi trong lúc
  // chờ nhịp/hover. Phần tử phải còn trong NAV_SCOPE, đúng container cha,
  // nhãn chính xác, là ứng viên duy nhất khi tìm lại, và lá không sai route.
  function safeToClick(ctx, index, el) {
    if (!el?.isConnected || !isVisible(el) || !inNavScope(el, ctx.path[index], index === 0)) return false;
    if (composedClosest(el, EXCLUDED_SCOPE)) return false;
    const wanted = cleanLabel(ctx.path[index]);
    const exactLeaf = deepElements(el, { maxNodes: 400 }).filter(isMenuLeaf)
      .some((n) => !inVerticalSubmenu(n) && (cleanLabel(ownText(n)) === wanted
        || cleanLabel(n.getAttribute?.('aria-label') || '') === wanted));
    if (cleanLabel(ownText(el)) !== wanted && cleanLabel(elementLabel(el)) !== wanted
        && cleanLabel(el.getAttribute?.('aria-label') || '') !== wanted && !exactLeaf) return false;
    let root = document;
    if (index > 0 || ctx.containers[0]) {
      root = ctx.containers[index];
      if (!root?.isConnected || !composedContains(root, el)) return false;
    } else if (inVerticalSubmenu(el)) return false;
    if (index === ctx.path.length - 1 && routeState(el, ctx.route) === 'mismatch') return false;
    return chooseCandidate(
      menuCandidates(root, ctx.path[index], root === document, true),
      ctx.path, index, ctx.route, true) === el;
  }
  async function openByMenu(path, speed, navId, route) {
    activeNav = { navId, path, index: 0, finished: false };
    const pace = NAV_PACE[speed] || NAV_PACE.normal;
    const token = { cancelled: false };
    autoNav = token;
    const ctx = { path, route, resolved: [], containers: [], snapshots: [], strictAuto: true,
      diag: beginNavDiagnostic('Tự mở', path) };
    try {
      for (let index = 0; index < path.length; index += 1) {
        let el = await resolveStep(ctx, index, token, index === 0 ? 600 : 4000);
        if (!el && index === 0 && !token.cancelled
            && await openOverflowMenu(ctx, token)) {
          el = await resolveStep(ctx, 0, token, 1500);
        }
        if (token.cancelled) return { ok: false, stopped: true };
        if (!el) {
          reportProgress(index, 'error');
          clearHighlight();
          showBadge(`<b>Bước ${index + 1}/${path.length}:</b> chưa thấy chắc chắn “${escapeHtml(displayLabel(path, index))}”`
            + '. Tôi dừng tại đây, không bấm đoán.<button type="button">Đóng</button>', 8000);
          return { ok: false, failedStep: index + 1, label: path[index] };
        }
        clearHighlight();
        markHighlight(el);
        const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        el.scrollIntoView({ block: 'center', behavior: reduced ? 'auto' : 'smooth' });
        showIcon(el);
        reportProgress(index, 'current');
        ctx.snapshots[index] = new Set(visibleContainers());
        keepMenuOpen(ctx, index);
        showBadge(`<b>Bước ${index + 1}/${path.length}:</b> sắp ${index < path.length - 1 ? 'mở' : 'bấm'} “${escapeHtml(displayLabel(path, index))}”`
          + '<button type="button">Dừng điều hướng</button>');
        await wait(pace.showMs);
        if (token.cancelled) return { ok: false, stopped: true };
        hoverElement(el);
        const failClick = () => {
          reportProgress(index, 'error');
          clearHighlight();
          showBadge(`<b>Bước ${index + 1}/${path.length}:</b> chưa thấy chắc chắn “${escapeHtml(displayLabel(path, index))}”`
            + '. Tôi dừng tại đây, không bấm đoán.<button type="button">Đóng</button>', 8000);
          return { ok: false, failedStep: index + 1, label: path[index] };
        };
        if (index < path.length - 1) {
          // Menu cha thường mở menu con bằng hover; chỉ bấm khi hover
          // chưa làm menu con hiện (bấm menu cha có thể đóng/điều hướng).
          // Cho hover mo menu con toi da 1000 ms roi bam cha: menu mo
          // nhanh tra ve ngay, menu chi mo bang click khong phai cho
          // 1,8 giay/cap nhu truoc; nhip Vua 450+200 ms giu nguyen.
          const opened = await resolveStep(ctx, index + 1, token, 1000);
          const containerOpen = ctx.containers[index + 1]?.isConnected
            && isVisible(ctx.containers[index + 1]);
          if (!opened && !containerOpen && !token.cancelled) {
            if (!safeToClick(ctx, index, el)) return failClick();
            el.click();
          }
          // Container đã mở nhưng cấp sau mơ hồ/sai route: không bấm cha,
          // vòng cấp sau sẽ dừng an toàn khi hết thời gian chờ.
        } else {
          if (!safeToClick(ctx, index, el)) return failClick();
          el.click();
        }
        await wait(pace.settleMs);
        if (token.cancelled) return { ok: false, stopped: true };
      }
      if (navKeepTimer) { clearInterval(navKeepTimer); navKeepTimer = null; }
      reportProgress(path.length, 'done');
      clearHighlight();
      clearBadgeTimer();
      document.getElementById(BADGE_ID)?.remove();
      window.__hisChatbotNavDoneAt = Date.now();
      closeMenus(ctx.resolved);
      setTimeout(() => window.dispatchEvent(new CustomEvent('his-chatbot-highlight-form-now')), 700);
      return { ok: true, steps: path.length, pace };
    } finally { if (autoNav === token) autoNav = null; if (navKeepTimer) { clearInterval(navKeepTimer); navKeepTimer = null; } }
  }

  // Doi man hinh/route: xoa highlight/badge/icon cu (tru khi dang
  // Tu mo hoac vua sang buoc moi trong 1,5 giay - do la mot phan cua
  // dieu huong dang huong dan). Form highlight nghe su kien rieng.
  let lastRouteKey = window.__hisChatbotCurrentRoute();
  setInterval(() => {
    if (!isCurrent()) return;
    const route = window.__hisChatbotCurrentRoute();
    if (route === lastRouteKey) return;
    lastRouteKey = route;
    window.dispatchEvent(new CustomEvent('his-chatbot-route-changed'));
    const guiding = autoNav || (state?.waitingFor
      && Date.now() - (state.lastStepAt || 0) < 1500);
    if (!guiding && (state || highlightedEl
        || document.getElementById(BADGE_ID))) stop();
  }, 1000);
  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || message.type !== 'his-chatbot-clear-highlight') return false;
    stop();
    window.dispatchEvent(new CustomEvent('his-chatbot-clear-all-highlight'));
    sendResponse({ ok: true });
    return false;
  });
  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || message.type !== 'his-chatbot-ping') return false;
    let version = '';
    try { const m = chrome.runtime.getManifest(); version = m.version_name || m.version || ''; } catch (error) { /* ngoài extension */ }
    sendResponse({ ok: true, version });
    return false;
  });

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || message.type !== 'his-chatbot-open-menu') return false;
    const path = Array.isArray(message.path)
      ? message.path.map((item) => String(item).trim()).filter(Boolean)
      : [];
    if (!path.length) { sendResponse({ ok: false, error: 'empty-path' }); return false; }
    stop();
    openByMenu(path, message.speed, message.navId, message.route).then(sendResponse).catch(() => sendResponse({ ok: false }));
    return true; // async response
  });

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || message.type !== 'his-chatbot-highlight') return false;
    const path = Array.isArray(message.path)
      ? message.path.map((item) => String(item).trim()).filter(Boolean)
      : [];
    if (!path.length) {
      sendResponse({ ok: false, error: 'empty-path' });
      return false;
    }
    stop(); // huy auto-nav/timer cua phien truoc, tranh hai vong dieu huong chong nhau
    activeNav = { navId: message.navId, path, index: 0, finished: false };
    state = { path, route: message.route, index: 0, waitingFor: null, resolved: [], containers: [], snapshots: [],
      diag: beginNavDiagnostic('Highlight', path) };
    showStep().then((found) => sendResponse({ ok: true, found, label: path[0], steps: path.length }))
      .catch(() => sendResponse({ ok: false }));
    return true;
  });
})();

// ---- Popup reader: error / warning popups (chip Đọc lỗi màn hình) ----
// KHONG tu doc nua: khong observer, khong storage setting, khong tu gui
// bong bong khi mo panel/menu. Chi khi nguoi dung bam nut doc loi
// (panel gui his-chatbot-read-popups) moi quet mot lan allowlist hep,
// che dinh danh, tra ket qua cho panel xu ly cuc bo. Khong AI/storage.
(() => {
  if (window.__hisChatbotPopupWatcherInstalled === window.__hisChatbotContentVersion) return;
  window.__hisChatbotPopupWatcherInstalled = window.__hisChatbotContentVersion;
  const generation = window.__hisChatbotGeneration;
  const isCurrent = () => generation === window.__hisChatbotGeneration;

  const SELECTORS = [
    '[role="dialog"]', '[role="alertdialog"]', '[role="alert"]',
    'mat-dialog-container', '.cdk-overlay-pane', '.swal2-popup',
    '.ant-modal', '.ant-notification', '.ant-message',
    // Khong dung [class*="dialog"/"modal"/"popup"]: qua rong, de vot
    // ca khung noi dung nghiep vu. Chi role/component da biet + toast.
    '[class*="toast"]', '[class*="notification"]', '[class*="snackbar"]',
    'mat-error', '.ant-form-item-explain-error', '[class*="error-message"]',
    '[class*="validation-error"]', '[class*="invalid-feedback"]',
  ].join(',');

  const localScrub = (text) => String(text || '')
    .replace(/\s+/g, ' ').trim()
    .replace(/\b(?:bearer\s+\S+|sk-[A-Za-z0-9_-]{8,}|AIza[0-9A-Za-z_-]{10,}|(?:api[_ -]?key|access[_ -]?token|token|mật khẩu|mat khau|password)\s*[:=]\s*\S+)/gi, '[đã ẩn bí mật]')
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '[email đã ẩn]')
    .replace(/(họ\s*(?:và\s*)?tên|tên bệnh nhân|bệnh nhân|mã bệnh nhân|mã BN|mã bệnh án|mã hồ sơ|số bệnh án|CCCD|CMND|căn cước|thẻ BHYT|số thẻ|mã thẻ|điện thoại|SĐT|địa chỉ|ngày sinh|chẩn đoán|kết luận|điều trị)\s*[:\-]\s*[^,;|\n]+/gi, '$1: [đã ẩn]')
    .replace(/\b\d{1,2}[\/-]\d{1,2}[\/-](?:19|20)\d{2}\b/g, '[ngày đã ẩn]')
    .replace(/\b\d[\d .-]{6,}\d\b/g, '[số đã ẩn]')
    .replace(/\b(?=[A-Za-z0-9-]*\d)(?=[A-Za-z0-9-]*[A-Za-z])[A-Za-z0-9-]{10,}\b/g, '[mã đã ẩn]')
    .slice(0, 600);
  // 1.9.4 P1-005: popup qua cổng nhạy cảm dùng chung khi policy đã nạp
  // (manifest/tiêm lại đều nạp sensitive-policy.js trước file này).
  const scrub = (text) => globalThis.HisSensitivePolicy
    ? globalThis.HisSensitivePolicy.scrubQuestion(text).text.slice(0, 600)
    : localScrub(text);

  const classify = (text) => {
    const t = ` ${text.toLocaleLowerCase('vi-VN')
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd')
      .replace(/[^a-z0-9]+/g, ' ')} `;
    // Không spam thành công/xác nhận/thông tin thường. Chỉ lỗi/cảnh báo
    // rõ ràng mới vào chat; MSG... vẫn được giữ để đối chiếu kho tại máy.
    // 1.9.8: khop cum co ngu canh, khong khop chu con: "gioi thieu"
    // (Thong ke nguoi gioi thieu trong menu that) tung bi regex "thieu"
    // doc thanh loi thieu du lieu; "trung tam" cung khong phai trung lap.
    if (/( thanh cong | da luu | da gui | hoan thanh | xac nhan | ban co muon | ban co chac | dong y khong )/.test(t)
        && !/( loi | that bai | error | failed | exception )/.test(t)) return null;
    if (/( loi | that bai | khong the | khong duoc | mat ket noi | bi chan | trung lap | trung ma | trung du lieu | da ton tai | het han | khong hop le | thieu thong tin | thieu du lieu | thieu truong | con thieu | bat buoc | error | failed | exception | msg\d+ )/.test(t)) return 'error';
    if (/( canh bao | chu y | warning | luu y )/.test(t)) return 'warning';
    return null;
  };
  // Menu/dropdown dieu huong (cdk-overlay-pane chua danh sach chuc nang)
  // khong phai popup loi, ke ca nhan chua chu de bi hieu nham. Chi
  // toast/alert/dialog/validation that moi qua; dialog chua menu +
  // thong bao loi rieng thi phan tu alert/toast con tu duoc quet.
  const NAV_OVERLAY = '[role="menu"], [role="menubar"], [role="listbox"], [role="navigation"], '
    + '[class*="dropdown-menu" i], [class*="submenu" i], [class*="sub-menu" i], '
    + '[class*="main-menu" i], [class*="top-menu" i]';
  function isNavigationOverlay(el) {
    if (el.closest(NAV_OVERLAY) || el.querySelector(NAV_OVERLAY)) return true;
    if (el.querySelector('[role="menuitem"], [role="option"]')) return true;
    const items = [...el.querySelectorAll('a, button, li, [role="button"]')]
      .filter((x) => visible(x) && (x.innerText || x.textContent || '').trim().length >= 2
        && (x.innerText || x.textContent || '').trim().length <= 80);
    // Danh sach >=3 muc bam duoc ngan = menu chuc nang; hop loi thuong
    // chi 1-2 nut Dong/Dong y. Validation rieng (mat-error...) khong
    // qua ham nay nen khong bi loai oan.
    return items.length >= 3 && !el.querySelector('[role="alert"], [role="alertdialog"]');
  }

  function visible(el) {
    const rect = el.getBoundingClientRect();
    const style = window.getComputedStyle(el);
    return rect.width > 20 && rect.height > 8
      && style.display !== 'none' && style.visibility !== 'hidden'
      && Number(style.opacity || 1) > 0;
  }

  function collectPopups() {
    const found = [];
    if (!isCurrent() || !document.body) return found;
    for (const el of document.querySelectorAll(SELECTORS)) {
      if (el.closest('#his-chatbot-highlight-badge, table, [role="grid"]')) continue;
      if (!visible(el) || isNavigationOverlay(el)) continue;
      const text = scrub(el.innerText || el.textContent || '');
      if (text.length < 8 || text.length > 600) continue;
      const kind = classify(text);
      if (!kind) continue;
      if ([...el.querySelectorAll(SELECTORS)].some((child) => visible(child)
        && scrub(child.innerText || child.textContent || '').length >= 8)) continue;
      if (!found.some((x) => x.text === text)) found.push({ kind, text });
    }
    return found.slice(0, 3);
  }
  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message && (message.type === 'his-chatbot-read-popups'
        || message.type === 'his-chatbot-scan-popups')) {
      sendResponse({ ok: true, popups: collectPopups() });
    }
    return false;
  });
})();

// ---- Floating chat bubble on the Home&Clinic page ----
// Bottom-right robot button; clicking toggles the chatbot panel
// (same sidepanel.html in an iframe) over the page. Side Panel via
// the toolbar icon keeps working as before.
(() => {
  if (window.__hisChatbotBubbleInstalled === window.__hisChatbotContentVersion) return;
  window.__hisChatbotBubbleInstalled = window.__hisChatbotContentVersion;
  const generation = window.__hisChatbotGeneration;
  const isCurrent = () => generation === window.__hisChatbotGeneration;

  function install() {
    if (!document.body) return;
    // Tab con bong/panel cua ban cu (iframe da bi cat): go roi cai lai,
    // khong de nut chet va khong chong hai bong.
    document.getElementById('his-chatbot-bubble')?.remove();
    document.getElementById('his-chatbot-float-panel')?.remove();
    const bubble = document.createElement('button');
    bubble.id = 'his-chatbot-bubble';
    bubble.type = 'button';
    bubble.title = 'Home&Clinic - Chatbot — hướng dẫn sử dụng';
    bubble.setAttribute('aria-label', 'Mở Home&Clinic - Chatbot');
    bubble.innerHTML = `<img src="${chrome.runtime.getURL('icon128.png')}" alt="" width="128" height="128">`;
    bubble.style.cssText = [
      'position:fixed', 'right:14px', 'bottom:14px', 'width:46px', 'height:46px',
      'border-radius:50%', 'border:2px solid #0b5cad', 'background:#fff',
      'box-shadow:0 6px 18px rgba(0,0,0,.28)', 'cursor:pointer', 'padding:4px',
      'z-index:2147483645',
    ].join(';');
    const img = bubble.querySelector('img');
    img.style.cssText = 'width:100%;height:100%;object-fit:contain;border-radius:50%;pointer-events:none';

    const panel = document.createElement('div');
    panel.id = 'his-chatbot-float-panel';
    panel.style.cssText = [
      'position:fixed', 'right:14px', 'bottom:68px', 'width:min(340px,90vw)',
      'height:min(500px,72vh)', 'background:#fff', 'border:1px solid #b9c6d3',
      'border-radius:14px', 'box-shadow:0 12px 36px rgba(0,0,0,.32)',
      'z-index:2147483645', 'display:none', 'overflow:hidden',
    ].join(';');
    const frame = document.createElement('iframe');
    frame.src = chrome.runtime.getURL('sidepanel.html?embed=1');
    frame.style.cssText = 'width:100%;height:100%;border:0';
    frame.title = 'Home&Clinic - Chatbot';
    panel.appendChild(frame);

    // Compact + auto-hide: the bubble shrinks/fades when idle or when
    // the user is operating the page, and the panel closes itself
    // as soon as the user clicks/types on the function area.
    bubble.style.transition = 'width .25s ease, height .25s ease, opacity .25s ease, right .25s ease';
    panel.style.transition = 'opacity .2s ease';
    let idleTimer = null;
    const setMini = (mini) => {
      bubble.style.width = mini ? '34px' : '46px';
      bubble.style.height = mini ? '34px' : '46px';
      bubble.style.opacity = mini ? '0.55' : '1';
      bubble.style.right = mini ? '6px' : '14px';
    };
    const scheduleMini = () => {
      clearTimeout(idleTimer);
      idleTimer = setTimeout(() => { if (panel.style.display === 'none') setMini(true); }, 3500);
    };
    bubble.addEventListener('mouseenter', () => { clearTimeout(idleTimer); setMini(false); });
    bubble.addEventListener('mouseleave', scheduleMini);
    const closePanel = () => { panel.style.display = 'none'; scheduleMini(); };
    document.addEventListener('mousedown', (event) => {
      if (panel.style.display !== 'none'
          && !panel.contains(event.target) && !bubble.contains(event.target)) closePanel();
      if (!bubble.contains(event.target)) setMini(true);
    }, true);
    document.addEventListener('focusin', (event) => {
      if (panel.style.display !== 'none' && !panel.contains(event.target)) closePanel();
    }, true);
    bubble.addEventListener('click', () => {
      const open = panel.style.display !== 'none';
      panel.style.display = open ? 'none' : 'block';
      setMini(false);
      if (!open) {
        try {
          chrome.runtime.sendMessage({ type: 'his-chatbot-float-opened' });
        } catch (error) { /* ignore */ }
      } else scheduleMini();
    });
    scheduleMini();
    document.body.appendChild(panel);
    document.body.appendChild(bubble);
  }
  if (document.body) install();
  else document.addEventListener('DOMContentLoaded', install);
})();

// ---- Screen Intelligence: route + screen name by default ----
// v1.8.0-test (audit fix): the panel calls analyze-screen for ordinary
// guidance questions too, so by DEFAULT this returns only the cleaned
// route and the screen name from an allowlist of navigation selectors.
// It never reads body text, row text, field values or
// patient record content. Structure counts run only with
// message.structure === true; patient-status counts only with
// message.status === true (an explicit status question), and then only
// icons whose title/aria-label EXACTLY matches the allowlist below are
// counted by selector -- no colour guessing, no text of any row/cell is
// read. If no allowlisted icon is found the result says unverified
// instead of inventing numbers.
(() => {
  if (window.__hisChatbotScreenIntelInstalled === window.__hisChatbotContentVersion) return;
  window.__hisChatbotScreenIntelInstalled = window.__hisChatbotContentVersion;
  const generation = window.__hisChatbotGeneration;
  const isCurrent = () => generation === window.__hisChatbotGeneration;
  const isVisibleEl = (el) => {
    const rect = el.getBoundingClientRect();
    const style = window.getComputedStyle(el);
    return rect.width > 0 && rect.height > 0 && style.display !== 'none' && style.visibility !== 'hidden';
  };
  const navLabel = (el) => String(window.__hisChatbotElementLabel?.(el) ?? el.textContent ?? '')
    .replace(/[\u200b-\u200d\ufeff\ue000-\uf8ff]/g, ' ')
    .replace(/[▸▾›‹»«>⌄⌵▼▶►◄▲▴▹▿❯❮→∨∧]/g, ' ')
    .replace(/\b(arrow_drop_down|arrow_drop_up|expand_more|expand_less|keyboard_arrow_down|keyboard_arrow_right|chevron_right|chevron_left)\b/gi, ' ')
    .replace(/\s+/g, ' ').trim();
  // Chan doan Admin: nhan muc menu NHIN THAY trong vung dieu huong de
  // test Chrome that gui lai khi selector/nhan chua khop. Chi khi panel
  // xin diagnostic:true (phien Admin); loai bang/form/vung tai khoan,
  // nhan dai/co day so/nghi nhay cam bi bo, khong than trang/gia tri o.
  const navMenuLabels = () => {
    const deep = globalThis.__hisChatbotDeep;
    const out = [];
    const els = deep ? deep.deepElements(document) : [...document.querySelectorAll('a, button, li')];
    for (const el of els) {
      const tag = String(el.tagName || '').toLowerCase();
      if (!['a', 'button', 'li'].includes(tag) && !deep?.isCustomTag(el)
          && !['menuitem', 'treeitem'].includes(el.getAttribute?.('role') || '')) continue;
      if (!isVisibleEl(el)) continue;
      const scope = deep ? deep.composedClosest(el, 'nav, aside, [role="navigation"], [role="menu"], '
        + '[role="menubar"], [class*="sidebar" i], [class*="main-menu" i], [class*="top-menu" i], '
        + '[class*="dropdown-menu" i], .cdk-overlay-pane')
        : el.closest('nav, aside, [role="menu"]');
      if (!scope) continue;
      if (deep?.composedClosest(el, 'table, [role="grid"], form, [class*="user" i], '
        + '[class*="account" i], [class*="profile" i], [class*="avatar" i], '
        + '[class*="facility" i], [class*="brand" i], [class*="logo" i], #his-chatbot-highlight-badge')) continue;
      const label = navLabel(el);
      if (label.length < 2 || label.length > 70 || /\d{4,}/.test(label)) continue;
      if (globalThis.HisSensitivePolicy?.assessSensitive(label).blocked) continue;
      if (!out.includes(label)) out.push(label);
      if (out.length >= 80) return out;
    }
    return out;
  };

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || message.type !== 'his-chatbot-analyze-screen') return false;
    const started = performance.now();
    const url = new URL(location.href);
    const route = window.__hisChatbotCurrentRoute();
    // 0.7.2-test (nguyên tắc người dùng chốt 22/12/2026): bot chỉ lấy
    // ngữ cảnh từ câu hỏi/hội thoại trong panel, KHÔNG tự đọc nội
    // dung/dữ liệu trang để suy ngữ cảnh. Ngoại lệ duy nhất: đọc
    // nhãn menu thật khi người dùng bấm Highlight và đọc popup lỗi
    // khi bấm chip Đọc lỗi màn hình. Nhận diện màn hình chỉ dùng
    // route trong URL, không quét nav/module/tên user trên trang.
    const data = {
      module: '',
      navLabels: [],
      headerIdentity: { loginName: '' },
      route,
      title: '', // khong doc document.title (co the chua dinh danh)
      url: url.origin + route, // query/hash/ID segments stripped
      forms: null, inputs: null, buttons: null, tables: null,
      patientStatuses: null,
      elapsedMs: 0,
      at: new Date().toLocaleTimeString('vi-VN'),
    };
    // 0.7.2-test: bỏ quét cấu trúc form/bảng và đếm trạng thái bệnh
    // nhân — ngoài hai ngoại lệ Highlight/chip lỗi, không đọc trang.
    if (message.diagnostic === true) {
      const lastNav = window.__hisChatbotLastNavDiagnostic?.() || null;
      data.diagnostic = { navMenuLabels: navMenuLabels(), lastNav,
        topMenu: window.__hisChatbotTopMenuDiagnostic?.(lastNav?.path?.[0] || '') || null };
    }
    data.elapsedMs = Math.round(performance.now() - started);
    sendResponse({ ok: true, data });
    return false;
  });
})();

// ---- Form field guide: labels only, never values ----
// Lists visible field labels (with required markers) only, so the
// chatbox can guide data entry on the current form.
(() => {
  if (window.__hisChatbotFormScanInstalled === window.__hisChatbotContentVersion) return;
  window.__hisChatbotFormScanInstalled = window.__hisChatbotContentVersion;
  const generation = window.__hisChatbotGeneration;
  const isCurrent = () => generation === window.__hisChatbotGeneration;
  const visible = (el) => {
    const rect = el.getBoundingClientRect();
    const style = window.getComputedStyle(el);
    return rect.width > 0 && rect.height > 0 && style.display !== 'none' && style.visibility !== 'hidden';
  };
  // P1-005: nhãn/nút qua cổng chung (aria-label có thể chứa tên/mã).
  const cleanText = (value) => (globalThis.HisSensitivePolicy
    ? globalThis.HisSensitivePolicy.scrubQuestion(value).text
    : String(value || '').replace(/\s+/g, ' ').trim()).slice(0, 80);
  // Placeholder/giá trị mẫu không phải nhãn trường: "Tìm chức năng...",
  // "dd/MM/yyyy", "Nhập", "0" từng bị liệt kê như trường phải điền.
  const junkLabel = (value) => {
    const n = String(value || '').toLocaleLowerCase('vi-VN')
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd')
      .replace(/[^a-z0-9/]+/g, ' ').trim();
    return !n || /^(tim chuc nang.*|tim kiem|tim|nhap|chon|dd\/mm\/yyyy|mm\/yyyy|yyyy|0+)$/.test(n)
      || /^\d+$/.test(n) || /^(dd|mm|yyyy)(\/(dd|mm|yyyy))+$/.test(n);
  };
  function fieldLabel(el) {
    // Chỉ nhãn thật (label/aria-label/nhãn trong form-field), không bao
    // giờ lấy placeholder làm nhãn; nhãn rác thì coi như không có nhãn.
    if (el.id) {
      const label = document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
      if (label && cleanText(label.textContent) && !junkLabel(label.textContent)) return cleanText(label.textContent);
    }
    const aria = cleanText(el.getAttribute('aria-label'));
    if (aria && !junkLabel(aria)) return aria;
    const wrap = el.closest('label, .mat-mdc-form-field, mat-form-field, .form-group, [class*="form-item"], [class*="field"]');
    if (wrap) {
      const labelEl = wrap.querySelector('label, mat-label, .mat-mdc-floating-label, [class*="label"]');
      if (labelEl && cleanText(labelEl.textContent) && !junkLabel(labelEl.textContent)) return cleanText(labelEl.textContent);
    }
    return '';
  }
  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || message.type !== 'his-chatbot-scan-form') return false;
    const fields = [];
    const seen = new Set();
    document.querySelectorAll('input, select, textarea, [contenteditable="true"]').forEach((el) => {
      if (!visible(el)) return;
      const type = (el.getAttribute('type') || '').toLowerCase();
      if (['hidden', 'button', 'submit', 'file', 'checkbox', 'radio', 'password'].includes(type)) return;
      const label = fieldLabel(el);
      if (!label || seen.has(label)) return;
      seen.add(label);
      const required = el.required || el.getAttribute('aria-required') === 'true' || label.includes('*');
      fields.push({ label: label.replace(/\*+$/, '').trim(), required: Boolean(required) });
    });
    // Không thu danh sách nút: đáp án form-guide chỉ liệt kê nhãn
    // trường thật, không kèm nút trên form.
    const buttons = [];
    sendResponse({
      ok: true,
      data: {
        // Route sạch như mọi đường khác; không đọc document.title
        // (có thể chứa tên/mã hồ sơ) — panel không dùng title này.
        route: window.__hisChatbotCurrentRoute(),
        title: '',
        fields: fields.slice(0, 40),
        buttons: buttons.slice(0, 20),
      },
    });
    return false;
  });
})();

// ---- On-demand error context (narrow allowlist) ----
// Runs ONLY when the user sends an error-classified chat message.
// Reads visible popup/alert/toast text, visible validation messages
// and invalid field LABELS, plus module and a cleaned route. A focusin
// listener keeps only the scrubbed LABEL of the last input field in page
// memory (clicking the side panel can drop focus); never its value or
// caret position. Never reads form values, table rows, cookies, storage
// or tokens.
(() => {
  if (window.__hisChatbotErrorContextInstalled === window.__hisChatbotContentVersion) return;
  window.__hisChatbotErrorContextInstalled = window.__hisChatbotContentVersion;
  const generation = window.__hisChatbotGeneration;
  const isCurrent = () => generation === window.__hisChatbotGeneration;
  const visible = (el) => {
    const r = el.getBoundingClientRect(); const st = window.getComputedStyle(el);
    return r.width > 0 && r.height > 0 && st.display !== 'none' && st.visibility !== 'hidden';
  };
  const noAccent = (v) => String(v || '').toLocaleLowerCase('vi-VN')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
  const localScrub = (input) => String(input || '').replace(/\s+/g, ' ').trim()
    .replace(/\b(?:bearer\s+\S+|sk-[A-Za-z0-9_-]{8,}|AIza[0-9A-Za-z_-]{10,}|(?:api[_ -]?key|access[_ -]?token|token|mật khẩu|mat khau|password)\s*[:=]\s*\S+)/gi, '[đã ẩn bí mật]')
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '[email đã ẩn]')
    .replace(/(họ\s*(?:và\s*)?tên|tên bệnh nhân|bệnh nhân|mã bệnh nhân|mã BN|mã bệnh án|mã hồ sơ|số bệnh án|CCCD|CMND|căn cước|thẻ BHYT|số thẻ|mã thẻ|điện thoại|SĐT|địa chỉ|ngày sinh|chẩn đoán|kết luận|điều trị)\s*[:\-]\s*[^,;|\n]+/gi, '$1: [đã ẩn]')
    .replace(/\b\d{1,2}[\/-]\d{1,2}[\/-](?:19|20)\d{2}\b/g, '[ngày đã ẩn]')
    .replace(/\b\d[\d .-]{6,}\d\b/g, '[số đã ẩn]')
    .replace(/\b(?=[A-Za-z0-9-]*\d)(?=[A-Za-z0-9-]*[A-Za-z])[A-Za-z0-9-]{10,}\b/g, '[mã đã ẩn]')
    .slice(0, 400);
  const scrub = (text) => globalThis.HisSensitivePolicy
    ? globalThis.HisSensitivePolicy.scrubQuestion(text).text.slice(0, 400)
    : localScrub(text);
  const isErrorText = (t) => /( loi | canh bao | that bai | khong the | khong duoc | mat ket noi | bi chan | trung lap | trung ma | trung du lieu | da ton tai | het han | khong hop le | thieu thong tin | thieu du lieu | thieu truong | con thieu | bat buoc | error | failed | exception | warning | msg\d+ )/
    .test(` ${noAccent(t).replace(/[^a-z0-9]+/g, ' ')} `);
  const NAV_OVERLAY = '[role="menu"], [role="menubar"], [role="listbox"], [role="navigation"], '
    + '[class*="dropdown-menu" i], [class*="submenu" i], [class*="sub-menu" i], '
    + '[class*="main-menu" i], [class*="top-menu" i]';
  const isNavigationOverlay = (el) => Boolean(el.closest(NAV_OVERLAY) || el.querySelector(NAV_OVERLAY)
    || el.querySelector('[role="menuitem"], [role="option"]')
    || ([...el.querySelectorAll('a, button, li, [role="button"]')]
      .filter((x) => visible(x) && (x.innerText || x.textContent || '').trim().length >= 2
        && (x.innerText || x.textContent || '').trim().length <= 80).length >= 3
      && !el.querySelector('[role="alert"], [role="alertdialog"]')));
  const POPUPS = '[role="alertdialog"],[role="alert"],mat-dialog-container,.swal2-popup,.ant-modal,.ant-notification,.ant-message,[class*="toast"],[class*="notification"],[class*="snackbar"]';
  const VALIDATION = 'mat-error,.ant-form-item-explain-error,[class*="error-message"],[class*="validation-error"],[class*="invalid-feedback"]';
  function labelFor(el) {
    if (el.id) {
      const l = document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
      if (l) return scrub(l.textContent).slice(0, 80);
    }
    const aria = el.getAttribute('aria-label');
    if (aria) return scrub(aria).slice(0, 80);
    const wrap = el.closest('label, mat-form-field, .form-group, [class*="form-item"], [class*="field"]');
    const l = wrap?.querySelector('label, mat-label, [class*="label"]');
    return l ? scrub(l.textContent).slice(0, 80) : '';
  }
  function fieldInfo(el) {
    if (!el || !el.tagName) return null;
    const tag = el.tagName.toLowerCase();
    const type = (el.getAttribute?.('type') || '').toLowerCase();
    const editable = el.isContentEditable || el.getAttribute?.('contenteditable') === 'true';
    if (!['input', 'select', 'textarea'].includes(tag) && !editable) return null;
    if (['password', 'hidden', 'button', 'submit', 'file', 'checkbox', 'radio', 'image', 'reset'].includes(type)) return null;
    const rawLabel = labelFor(el);
    const label = rawLabel.replace(/\*+$/, '').trim();
    if (!label) return null;
    return {
      label,
      required: Boolean(el.required || el.getAttribute?.('aria-required') === 'true' || rawLabel.includes('*')),
      kind: tag === 'select' ? 'ô chọn' : tag === 'textarea' ? 'ô văn bản dài' : 'ô nhập',
    };
  }
  let lastFocusedField = null;
  document.addEventListener('focusin', (event) => {
    if (!isCurrent()) return;
    const field = fieldInfo(event.target);
    if (field) lastFocusedField = field;
  }, true);
  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || message.type !== 'his-chatbot-read-error-context') return false;
    const popups = [];
    document.querySelectorAll(POPUPS).forEach((el) => {
      if (!visible(el) || isNavigationOverlay(el)
        || el.closest('#his-chatbot-highlight-badge, table, [role="grid"]')) return;
      if ([...el.querySelectorAll(POPUPS)].some((c) => visible(c))) return;
      const text = scrub(el.innerText || el.textContent || '');
      if (text.length >= 8 && isErrorText(text) && !popups.includes(text)) popups.push(text);
    });
    const validation = [];
    document.querySelectorAll(VALIDATION).forEach((el) => {
      if (!visible(el)) return;
      const text = scrub(el.innerText || el.textContent || '');
      if (text && text.length <= 200 && !validation.includes(text)) validation.push(text);
    });
    const invalidLabels = [];
    document.querySelectorAll('[aria-invalid="true"], input.ng-invalid.ng-touched, select.ng-invalid.ng-touched, textarea.ng-invalid.ng-touched').forEach((el) => {
      if (!visible(el)) return;
      const label = labelFor(el);
      if (label && !invalidLabels.includes(label)) invalidLabels.push(label);
    });
    const active = document.querySelector('[aria-current="page"], [class*="breadcrumb"] li:last-child');
    const module = scrub(active?.textContent || '').slice(0, 80);
    const route = window.__hisChatbotCurrentRoute();
    const currentField = fieldInfo(document.activeElement);
    const focusedField = currentField ? { ...currentField, current: true }
      : lastFocusedField ? { ...lastFocusedField, current: false } : null;
    sendResponse({ ok: true, data: { popups: popups.slice(0, 3), validation: validation.slice(0, 5),
      invalidLabels: invalidLabels.slice(0, 8), module, route, focusedField } });
    return false;
  });
})();

// ---- Form highlight (no "!"): required empty fields, DEFAULT OFF ----
// v1.8.0-test (audit fix): this used to read every field value on every
// keystroke with no switch. Now it runs ONLY when the user has opted in
// via chrome.storage.local 'hisFormHighlightEnabled' === true (default
// false; cong tac trong Cài đặt của panel), or a message carries
// explicit === true for this page session. The automatic
// 'his-chatbot-highlight-form' the panel sends after navigation, and
// the in-page form-now event, do NOT enable it. Even when enabled it
// only checks emptiness locally: values are never stored, returned or
// sent; password/hidden and other non-entry types are skipped.
(() => {
  if (window.__hisChatbotFormHighlightInstalled === window.__hisChatbotContentVersion) return;
  window.__hisChatbotFormHighlightInstalled = window.__hisChatbotContentVersion;
  const generation = window.__hisChatbotGeneration;
  const isCurrent = () => generation === window.__hisChatbotGeneration;
  const style = document.createElement('style');
  style.textContent = `.his-form-highlight{outline:3px solid #f5c400!important;outline-offset:1px!important;box-shadow:0 0 0 5px rgba(245,196,0,.35)!important;background:rgba(255,235,150,.35)!important;border-radius:6px!important}
  .his-form-next{outline:3px solid #f5c400!important;outline-offset:0!important;box-shadow:0 0 0 4px rgba(245,196,0,.35)!important;border-radius:6px!important}`;
  document.documentElement.appendChild(style);
  let optIn = false;        // storage hisFormHighlightEnabled, mac dinh tat
  let sessionUntil = 0;     // chi trong phien huong dan dang hoat dong
  let expiryTimer = null;
  // 1.9.19: khong tu Highlight form khi mo panel/chua co huong dan.
  // Chi bat khi dieu huong vua hoan thanh (form-now) hoac panel gui
  // explicit trong luot huong dan, va tu tat sau 12 giay; doi man
  // hinh/cau hoi/hoan thanh la xoa ngay, khong treo khung/badge/icon.
  const enabled = () => sessionUntil > Date.now();
  const visible=(el)=>{const r=el.getBoundingClientRect(),st=getComputedStyle(el);return r.width>0&&r.height>0&&st.display!=='none'&&st.visibility!=='hidden';};
  // Chi chu cua nhan (label/mat-label/[class*=label]) hoac aria-label;
  // khong doc innerText cua khung bao (co the chua lua chon dropdown).
  const labelText=(l)=>{ // chu nhan, bo noi dung o nhap/dropdown nam trong nhan
    if (!l) return '';
    let t=''; const walk=(n)=>{ for (const c of n.childNodes) {
      if (c.nodeType===3) t+=c.textContent;
      else if (c.nodeType===1 && !['INPUT','SELECT','TEXTAREA','OPTION'].includes(c.tagName)) walk(c); } };
    walk(l); return t;
  };
  const labelOf=(el)=>{
    if (el.id) { const l=document.querySelector(`label[for="${CSS.escape(el.id)}"]`); if (l) return labelText(l); }
    const w=el.closest('label,.form-group,[class*="form-item"],[class*="field"],oh-form-item,mat-form-field');
    const l=w && (w.tagName==='LABEL' ? w : w.querySelector('label, mat-label, [class*="label"]'));
    return (labelText(l)||el.getAttribute('aria-label')||'');
  };
  const isRequired=(el)=> el.required||el.getAttribute('aria-required')==='true'||labelOf(el).includes('*');
  // Chi kiem tra rong/khong rong tai cho; gia tri khong duoc luu/gui/tra ve.
  const isEmpty=(el)=> !String(el.value||'').trim();
  const SKIP_TYPES=['hidden','button','submit','file','checkbox','radio','password','image','reset'];
  function showSaveWarning(btn){
    let icon=document.getElementById('his-save-warning');
    if(!icon){icon=document.createElement('div');icon.id='his-save-warning';icon.innerHTML='<svg viewBox="0 0 48 44" width="36" height="33"><path d="M24 4.5 44 39.5H4Z" fill="#ffc400" stroke="#111" stroke-width="4.5" stroke-linejoin="round"/><path d="M21.4 15h5.2l-.7 13h-3.8Z" fill="#111"/><circle cx="24" cy="33.6" r="2.7" fill="#111"/></svg>';icon.style.cssText='position:fixed;z-index:2147483647;pointer-events:none;filter:drop-shadow(0 2px 3px rgba(0,0,0,.35))';document.body.appendChild(icon);}
    const r=btn.getBoundingClientRect(); icon.style.left=Math.round(r.right-26)+'px'; icon.style.top=Math.round(Math.max(4,r.top-28))+'px';
  }
  function clearFormHighlight(){
    sessionUntil = 0;
    if (expiryTimer) { clearTimeout(expiryTimer); expiryTimer = null; }
    document.querySelectorAll('.his-form-highlight,.his-form-next')
      .forEach((el)=>el.classList.remove('his-form-highlight','his-form-next'));
    document.getElementById('his-save-warning')?.remove();
  }
  function activateFormHighlight(){
    sessionUntil = Date.now() + 12000;
    if (expiryTimer) clearTimeout(expiryTimer);
    expiryTimer = setTimeout(clearFormHighlight, 12000);
  }
  function refresh(){
    if (!enabled()) return 0; // tat: khong cham vao bat ky o nao
    let remaining=0;
    document.querySelectorAll('input,select,textarea').forEach((el)=>{
      if(SKIP_TYPES.includes((el.type||'').toLowerCase()))return;
      const need=visible(el)&&isRequired(el)&&isEmpty(el);
      el.classList.toggle('his-form-highlight',need);
      if(need)remaining++;
    });
    let saveShown=false;
    document.querySelectorAll('button,[role="button"]').forEach((b)=>{
      const t=(b.textContent||'').trim();
      const isSave = /^(Lưu|Luu)(\s|\(|$)/.test(t) && visible(b);
      b.classList.toggle('his-form-next', isSave);
      if (isSave) { showSaveWarning(b); saveShown=true; }
    });
    if (!saveShown) document.getElementById('his-save-warning')?.remove();
    return remaining;
  }
  try {
    chrome.storage?.local.get('hisFormHighlightEnabled', (items) => {
      optIn = Boolean(items && items.hisFormHighlightEnabled === true);
    });
    chrome.storage?.onChanged.addListener((changes) => {
      if (!changes.hisFormHighlightEnabled) return;
      optIn = changes.hisFormHighlightEnabled.newValue === true;
      // Bat cong tac khong tu Highlight ngay; chi phien huong dan sau
      // do moi bat. Tat cong tac thi xoa ngay.
      if (!optIn) clearFormHighlight();
    });
  } catch (error) { /* storage unavailable; panel can retry on next open */ }
  document.addEventListener('input',()=>{ if (isCurrent() && enabled()) setTimeout(refresh,50); },true);
  document.addEventListener('change',()=>{ if (isCurrent() && enabled()) setTimeout(refresh,50); },true);
  window.addEventListener('his-chatbot-highlight-form-now',()=>{
    // Chi khi dieu huong vua hoan thanh that va cong tac dang bat.
    if (isCurrent() && optIn && Date.now() - (window.__hisChatbotNavDoneAt || 0) < 3000) {
      activateFormHighlight(); setTimeout(refresh,300);
    }
  });
  window.addEventListener('his-chatbot-clear-all-highlight',()=>{ if (isCurrent()) clearFormHighlight(); });
  window.addEventListener('his-chatbot-route-changed',()=>{ if (isCurrent()) clearFormHighlight(); });
  chrome.runtime.onMessage.addListener((message,_sender,sendResponse)=>{
    if(!message||message.type!=='his-chatbot-highlight-form')return false;
    // Panel chi gui explicit:true ngay sau khi dieu huong hoan thanh
    // trong luot huong dan nguoi dung yeu cau; mo panel/cau khong
    // huong dan khong bao gio kich hoat.
    if (message.explicit === true && optIn) activateFormHighlight();
    if (!enabled()) { sendResponse({ok:true, enabled:false, remaining:null}); return false; }
    setTimeout(()=>sendResponse({ok:true, enabled:true, remaining:refresh()}),600);
    return true;
  });
})();
