'use strict';

// Home&Clinic - Chatbot 0.7.5-test: repo phát hành riêng
// Vinhdo5885/home-clinic-chatbot. Addon đọc version.json trên nhánh
// main của repo này để báo bản mới; zipUrl trong version.json trỏ
// Release cố định Home-Clinic-Chatbot-Chrome.zip (latest/download).
// Allowlist tương ứng nằm trong update-check.js — đổi repo phải đổi
// cả hai chỗ cùng lúc.
const UPDATE_MANIFEST_URL = 'https://raw.githubusercontent.com/Vinhdo5885/home-clinic-chatbot/main/version.json';

if (typeof window !== 'undefined') window.UPDATE_MANIFEST_URL = UPDATE_MANIFEST_URL;
if (typeof module !== 'undefined' && module.exports) module.exports = { UPDATE_MANIFEST_URL };
