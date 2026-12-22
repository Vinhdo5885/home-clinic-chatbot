// Home&Clinic - Chatbot: bản đồ menu thật VNPT HOME & CLINIC (0.7.0-test).
// 0.7.0-test: sửa route thật đợt 2 (docs/KHAO-SAT-MAN-HINH-THAT-DOT-2-2026-12-22.md):
// Danh Mục/Báo Cáo/Hệ Thống route dạng /thuocvattu/vattu?loai=..., /danhmuc/...,
// /baocao/home?type=...; route đoán /danh-muc-... cũ = 404.
// 0.6.0-test: sửa route thật theo khảo sát màn hình thật tối 2026-12-22
// (docs/KHAO-SAT-MAN-HINH-THAT-2026-12-22.md): Liên Thông Đơn Thuốc
// /thuocvattu/guilen (route đoán cũ /lien-thong-don-thuoc = 404), Sổ Tay
// Thuốc /danhmuc/sotaythuoc, Gói Khám Hộ Gia Đình /hogiadinh/home,
// Cấu Hình /hethong/cauhinh.
// Nguồn: docs/BAN-DO-MENU-HOME-CLINIC.md — khảo sát read-only tối
// 2026-12-22 tại https://homeclinic.vncare.vn/home (một link dùng chung,
// một link dùng chung). Nhãn nguyên văn đúng thứ tự hiển thị ở sidebar:
// 11 menu cấp 1, 25 menu cấp 2. Menu cha dạng nút xổ không có route
// riêng; route là đường dẫn tương đối so với https://homeclinic.vncare.vn.
// Menu có thể khác theo quyền tài khoản; menu/tab cấp 3 trong từng trang
// nghiệp vụ chưa khảo sát.
// Dữ liệu này dùng cho: Smart Menu, trả lời "menu X ở đâu" và khớp nhãn
// Highlight (content script nạp file này trước highlight.js; Highlight
// chỉ sáng nhãn đọc thật trên trang, không đoán vị trí theo route).
// admin=true: mục quản trị (Hệ Thống, Tool Sửa Dữ Liệu) — Smart Menu chỉ
// gợi ý khi câu hỏi liên quan quản trị/cấu hình, không lộ cho người thường.
const HOME_CLINIC_MENU_TREE = [
  { label: 'BookMark', children: [
    { label: 'Danh Mục Thuốc, Vật Tư', route: '/thuocvattu/vattu?loai=thuocvattu' },
    { label: 'Báo Cáo Khám Bệnh', route: '/baocao/home?type=2' },
    { label: 'Báo Cáo Viện Phí', route: '/baocao/home?type=1' },
  ] },
  { label: 'Dashboard', route: '/dashboard' },
  { label: 'Quản Lý Tiếp Đón', route: '/tiep-nhan/home' },
  { label: 'Quản Lý Khám Bệnh', route: '/kham-benh/home' },
  { label: 'Quản Lý Viện Phí', route: '/thu-ngan/home' },
  { label: 'Quản Lý Bán Thuốc', children: [
    { label: 'Liên Thông Đơn Thuốc', route: '/thuocvattu/guilen' },
    { label: 'Sổ Tay Thuốc', route: '/danhmuc/sotaythuoc' },
  ] },
  { label: 'Chăm Sóc Khách Hàng', children: [
    { label: 'Gói Khám Hộ Gia Đình', route: '/hogiadinh/home' },
  ] },
  { label: 'Báo Cáo', children: [
    { label: 'Báo Cáo Khám Bệnh', route: '/baocao/home?type=2' },
    { label: 'Báo Cáo Viện Phí', route: '/baocao/home?type=1' },
    { label: 'Lập Báo Cáo Doanh Thu', route: '/baocao/lapbcdoanhthu' },
  ] },
  { label: 'Danh Mục Dịch Vụ Kỹ Thuật', children: [
    { label: 'Dịch Vụ Khám', route: '/thuocvattu/vattu?loai=dichvukham' },
    { label: 'Dịch Vụ Cận Lâm Sàng', route: '/thuocvattu/vattu?loai=cls' },
    { label: 'Dịch Vụ Thu Khác', route: '/thuocvattu/vattu?loai=thukhac' },
    { label: 'Danh Mục Thuốc, Vật Tư', route: '/thuocvattu/vattu?loai=thuocvattu' },
    { label: 'Gói Khám', route: '/danhmuc/goikham' },
    { label: 'Mẫu Cận Lâm Sàng', route: '/danhmuc/maugoidichvu?type=1' },
    { label: 'Mẫu Thuốc Vật Tư', route: '/danhmuc/maugoidichvu?type=2' },
    { label: 'Danh Mục Đơn Vị Tính', route: '/danhmuc/khacdvkt?maNhom=DONVITINH_TVT' },
    { label: 'Danh Mục Bệnh Lý', route: '/danhmuc/benhly' },
    { label: 'Mẫu Khám Lâm Sàng', route: '/danhmuc/maukhamls' },
  ] },
  { label: 'Hệ Thống', admin: true, children: [
    { label: 'Danh Mục Khác', route: '/danhmuc/khac', admin: true },
    { label: 'Khoa Phòng', route: '/danhmuc/phong', admin: true },
    { label: 'Nhân Viên', route: '/danhmuc/nhanvien', admin: true },
    { label: 'Báo Cáo', route: '/danhmuc/baocao', admin: true },
    { label: 'Menu Nghiệp Vụ', route: '/danhmuc/menunghiepvu', admin: true },
    { label: 'Cấu Hình', route: '/hethong/cauhinh', admin: true },
  ] },
  { label: 'Tool Sửa Dữ Liệu', route: '/tool-sua-du-lieu', admin: true },
];

// Menu tài khoản ở header (khảo sát thật): Thiết lập nhanh và Đổi mật
// khẩu không có href (xử lý bằng script, chưa rõ đích đến của Thiết lập
// nhanh — chưa bấm); Đăng xuất có route /dang-xuat.
const HOME_CLINIC_ACCOUNT_MENU = [
  { label: 'Thiết lập nhanh' },
  { label: 'Đổi mật khẩu' },
  { label: 'Đăng xuất', route: '/dang-xuat' },
];

const HOME_CLINIC_TOP_LEVEL_LABELS = HOME_CLINIC_MENU_TREE.map((item) => item.label);

// Danh sách phẳng cho Smart Menu / đáp án vị trí menu: mỗi menu cấp 1 và
// cấp 2 một mục { title, menuPath, route, answer, admin }. Menu cha trả
// lời kèm danh sách menu con; menu lá trả lời đường menu + route.
const HOME_CLINIC_MENU_ENTRIES = [];
for (const item of HOME_CLINIC_MENU_TREE) {
  const childLabels = (item.children || []).map((child) => child.label);
  HOME_CLINIC_MENU_ENTRIES.push({
    title: item.label,
    menuPath: [item.label],
    route: item.route,
    admin: Boolean(item.admin),
    answer: childLabels.length
      ? `Menu ${item.label} ở sidebar bên trái, bấm để xổ menu con: ${childLabels.join(', ')}.`
      : `Menu ${item.label} ở sidebar bên trái (đường dẫn ${item.route}). Bấm nút điều hướng bên dưới để được chỉ đường từng bước.`,
  });
  for (const child of item.children || []) {
    HOME_CLINIC_MENU_ENTRIES.push({
      title: child.label,
      menuPath: [item.label, child.label],
      route: child.route,
      admin: Boolean(child.admin || item.admin),
      answer: `Chức năng ${child.label} nằm ở menu ${item.label} → ${child.label} (đường dẫn ${child.route}). Bấm nút điều hướng bên dưới để được chỉ đường từng bước.`,
    });
  }
}

if (typeof globalThis !== 'undefined') {
  globalThis.HOME_CLINIC_MENU_TREE = HOME_CLINIC_MENU_TREE;
  globalThis.HOME_CLINIC_MENU_ENTRIES = HOME_CLINIC_MENU_ENTRIES;
  globalThis.HOME_CLINIC_ACCOUNT_MENU = HOME_CLINIC_ACCOUNT_MENU;
  globalThis.HOME_CLINIC_TOP_LEVEL_LABELS = HOME_CLINIC_TOP_LEVEL_LABELS;
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    HOME_CLINIC_MENU_TREE, HOME_CLINIC_MENU_ENTRIES,
    HOME_CLINIC_ACCOUNT_MENU, HOME_CLINIC_TOP_LEVEL_LABELS,
  };
}
