/**
 * Bộ kiểm thử 35 câu hỏi mẫu cho Chatbot tư vấn tour (PI 4.2 yêu cầu >= 30 câu)
 * Kiểm tra: điểm đến, ngân sách, thời gian, số chỗ còn lại, khuyến mãi, chính sách, hội thoại đa lượt, hiệu năng < 2s.
 * Chạy: node scripts/test-chatbot-30.mjs [API_BASE_URL]
 */
const BASE_URL = (process.argv[2] || 'http://localhost:5000').replace(/\/$/, '');

const nextMonth = ((new Date().getMonth() + 1) % 12) + 1;

const TEST_CASES = [
  // Nhóm 1: Chào hỏi & gợi ý chung
  { id: 1, group: 'Chào hỏi', q: 'Xin chào', expectIntent: 'GREETING', expectTours: false },
  { id: 2, group: 'Gợi ý chung', q: 'Gợi ý tour nổi bật giúp mình', expectIntent: 'RECOMMEND_FEATURED', expectTours: true },

  // Nhóm 2: Theo điểm đến (có dấu, không dấu, viết tắt, khu vực)
  { id: 3, group: 'Điểm đến', q: 'Tư vấn tour Đà Nẵng', expectIntent: 'SEARCH_TOUR', expectTours: true },
  { id: 4, group: 'Điểm đến', q: 'tim tour phu quoc khong dau', expectIntent: 'SEARCH_TOUR', expectTours: true },
  { id: 5, group: 'Điểm đến', q: 'Có tour đi Đà Lạt không?', expectIntent: 'SEARCH_TOUR', expectTours: true },
  { id: 6, group: 'Điểm đến', q: 'Mình muốn đi Sa Pa ngắm Fansipan', expectIntent: 'SEARCH_TOUR', expectTours: true },
  { id: 7, group: 'Điểm đến', q: 'Tour du thuyền Hạ Long', expectIntent: 'SEARCH_TOUR', expectTours: true },
  { id: 8, group: 'Điểm đến', q: 'Tour Nha Trang có lịch nào?', expectIntent: 'SEARCH_TOUR', expectTours: true },
  { id: 9, group: 'Điểm đến', q: 'Tour đi Ninh Bình Tràng An', expectIntent: 'SEARCH_TOUR', expectTours: true },
  { id: 10, group: 'Điểm đến', q: 'Có tour Hà Giang mùa này không?', expectIntent: 'SEARCH_TOUR', expectTours: true },
  { id: 11, group: 'Điểm đến', q: 'Tour Huế cố đô', expectIntent: 'SEARCH_TOUR', expectTours: true },
  { id: 12, group: 'Điểm đến', q: 'Tour miền Bắc có những tour nào?', expectIntent: 'SEARCH_TOUR', expectTours: true },

  // Nhóm 3: Theo ngân sách
  { id: 13, group: 'Ngân sách', q: 'Tìm tour dưới 3 triệu', expectIntent: 'SEARCH_TOUR', expectTours: true },
  { id: 14, group: 'Ngân sách', q: 'Tour Đà Nẵng dưới 5 triệu', expectIntent: 'SEARCH_TOUR', expectTours: true },
  { id: 15, group: 'Ngân sách', q: 'Tour từ 3 đến 5 triệu', expectIntent: 'SEARCH_TOUR', expectTours: true },
  { id: 16, group: 'Ngân sách', q: 'Có tour nào giá rẻ tiết kiệm không?', expectIntent: 'CHECK_PRICE', expectTours: true },
  { id: 17, group: 'Ngân sách', q: 'Ngân sách khoảng 4tr đi đâu được?', expectIntent: 'SEARCH_TOUR', expectTours: true },
  { id: 18, group: 'Ngân sách', q: 'Tour cao cấp trên 6 triệu', expectIntent: 'SEARCH_TOUR', expectTours: true },
  { id: 19, group: 'Ngân sách', q: 'Giá tour Phú Quốc bao nhiêu tiền?', expectIntent: 'CHECK_PRICE', expectTours: true },
  { id: 20, group: 'Ngân sách', q: 'Tour rẻ nhất hiện tại là tour nào?', expectIntent: 'CHECK_PRICE', expectTours: true },

  // Nhóm 4: Theo thời gian & thời lượng
  { id: 21, group: 'Thời gian', q: `Tour khởi hành tháng ${nextMonth}`, expectIntent: 'SEARCH_TOUR', expectTours: true },
  { id: 22, group: 'Thời gian', q: 'Tìm tour 3 ngày 2 đêm', expectIntent: 'SEARCH_TOUR', expectTours: true },
  { id: 23, group: 'Thời gian', q: 'Tour 2n1d đi cuối tuần', expectIntent: 'SEARCH_TOUR', expectTours: true },
  { id: 24, group: 'Thời gian', q: 'Tour 4 ngày Đà Lạt hoặc Nha Trang', expectIntent: 'SEARCH_TOUR', expectTours: true },
  { id: 25, group: 'Thời gian', q: 'Tour khởi hành tháng sau đi Đà Nẵng', expectIntent: 'SEARCH_TOUR', expectTours: true },

  // Nhóm 5: Kiểm tra số chỗ còn lại & nhóm khách
  { id: 26, group: 'Số chỗ', q: 'Tour Đà Nẵng còn bao nhiêu chỗ?', expectIntent: 'CHECK_SEATS', expectTours: true },
  { id: 27, group: 'Số chỗ', q: 'Tour Phú Quốc cho 4 người còn chỗ không?', expectIntent: 'CHECK_SEATS', expectTours: true },
  { id: 28, group: 'Số chỗ', q: 'Tour Sa Pa cho cặp đôi 2 khách', expectIntent: 'SEARCH_TOUR', expectTours: true },
  { id: 29, group: 'Số chỗ', q: 'Tìm tour Hạ Long cho nhóm 6 người', expectIntent: 'SEARCH_TOUR', expectTours: true },
  { id: 30, group: 'Số chỗ', q: 'Tour Hà Giang còn chỗ trống không?', expectIntent: 'CHECK_SEATS', expectTours: true },

  // Nhóm 6: Khuyến mãi, chính sách & hội thoại đa lượt
  { id: 31, group: 'Khuyến mãi', q: 'Hiện tại có mã khuyến mãi giảm giá nào không?', expectIntent: 'PROMOTION', expectTours: false },
  { id: 32, group: 'Chính sách', q: 'Chính sách hủy tour và hoàn tiền như thế nào?', expectIntent: 'POLICY_CANCEL_REFUND', expectTours: false },
  { id: 33, group: 'Chính sách', q: 'Hướng dẫn thanh toán VNPay', expectIntent: 'POLICY_PAYMENT', expectTours: false },
  { id: 34, group: 'Đa lượt (1)', q: 'Mình muốn đi Đà Lạt', expectIntent: 'SEARCH_TOUR', expectTours: true, multiTurnKey: 'mt1' },
  { id: 35, group: 'Đa lượt (2)', q: 'Ngân sách dưới 4 triệu cho 2 người', expectIntent: 'SEARCH_TOUR', expectTours: true, multiTurnKey: 'mt1' },
  // Hồi quy lỗi trích xuất: "Lạt 3 ngày" / "hết 2 chỗ" từng bị hiểu nhầm là tháng 3 / tháng 2
  { id: 36, group: 'Trích xuất', q: 'Tour Đà Lạt 3 ngày 2 đêm', expectIntent: 'SEARCH_TOUR', expectTours: true, expectEntities: { month: null, durationDays: 3 } },
  { id: 37, group: 'Trích xuất', q: 'Tour Sa Pa hết 2 chỗ chưa?', expectIntent: 'CHECK_SEATS', expectTours: false, expectEntities: { month: null, guests: null } },
  { id: 38, group: 'Trích xuất', q: 'Đi Phú Quốc tháng 12 cho 4 người', expectIntent: 'SEARCH_TOUR', expectTours: false, expectEntities: { month: 12, guests: 4 } },
  { id: 39, group: 'Trích xuất', q: 'Tour 10 ngày đi đâu?', expectIntent: 'SEARCH_TOUR', expectTours: false, expectEntities: { durationDays: 10 } },
];

async function main() {
  console.log(`\n=== KIEM THU CHATBOT TU VAN (${TEST_CASES.length} CAU HOI MAU - PI 4.2) ===`);
  let passed = 0;
  let maxMs = 0;
  const sessionMap = {};

  for (const tc of TEST_CASES) {
    const sid = tc.multiTurnKey ? (sessionMap[tc.multiTurnKey] || null) : null;
    const t0 = performance.now();
    const res = await fetch(`${BASE_URL}/api/chatbot/message`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId: sid, message: tc.q }),
    });
    const ms = Math.round(performance.now() - t0);
    if (ms > maxMs) maxMs = ms;

    const data = await res.json();
    if (tc.multiTurnKey) sessionMap[tc.multiTurnKey] = data.sessionId;

    const intentOk = data.detectedIntent === tc.expectIntent;
    const toursOk = tc.expectTours ? (data.recommendedTours?.length || 0) > 0 : true;
    const speedOk = ms < 2000;
    const entities = data.extractedEntities || {};
    const entitiesOk = Object.entries(tc.expectEntities || {}).every(([k, v]) => (entities[k] ?? null) === v);
    const ok = res.status === 200 && intentOk && toursOk && speedOk && entitiesOk;
    if (ok) passed++;

    console.log(
      `[${ok ? 'PASS' : 'FAIL'}] #${String(tc.id).padStart(2, '0')} (${tc.group}) | ${ms}ms | Intent=${data.detectedIntent} | Tours=${data.recommendedTours?.length ?? 0}${tc.expectEntities ? ` | Entities=${JSON.stringify(entities)}` : ''} | Q="${tc.q}"`
    );
  }

  console.log(`\n==> TONG KET: ${passed}/${TEST_CASES.length} PASS | Thoi gian phan hoi cham nhat: ${maxMs}ms (Yeu cau PI 3.4: < 2000ms)`);
  if (passed !== TEST_CASES.length) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
