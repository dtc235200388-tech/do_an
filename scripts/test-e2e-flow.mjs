/**
 * Kiểm thử E2E toàn bộ luồng nghiệp vụ chính (PI 3.3, 3.4, 4.1, 4.2):
 * - 50 tài khoản khách hàng + 50 file (ảnh + PDF)
 * - Security headers (ẩn Server, X-Powered-By)
 * - Đặt tour + Khuyến mãi + Thanh toán VNPay Sandbox HMAC-SHA512
 * - Hủy đơn -> giải phóng chỗ + trạng thái Chờ hoàn tiền -> Admin cập nhật Đã hoàn tiền
 * - Báo cáo thống kê & xuất CSV
 */
import fs from 'node:fs';
import path from 'node:path';

const BASE_URL = (process.argv[2] || 'http://localhost:5000').replace(/\/$/, '');

async function req(p, opts = {}) {
  const res = await fetch(`${BASE_URL}${p}`, {
    ...opts,
    headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
  });
  const text = await res.text();
  let data = text;
  try { data = JSON.parse(text); } catch {}
  return { status: res.status, headers: res.headers, data };
}

function assert(cond, msg) {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
  console.log(`  [OK] ${msg}`);
}

async function main() {
  console.log(`\n=== KIEM THU E2E TOAN HE THONG ===`);

  // 1. Health & Security Headers (PI 4.1)
  const health = await req('/api/health');
  assert(health.status === 200, 'API /api/health hoat dong tot');
  assert(!health.headers.get('server'), 'Da an header Server (PI 4.1)');
  assert(!health.headers.get('x-powered-by'), 'Da an header X-Powered-By (PI 4.1)');
  assert(health.headers.get('x-content-type-options') === 'nosniff', 'Co header X-Content-Type-Options: nosniff');

  // 2. Admin login & verify 50 customer accounts (PI 4.2)
  const adminLogin = await req('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'admin@viettravel.vn', password: 'Admin@123' }),
  });
  assert(adminLogin.status === 200 && adminLogin.data.token, 'Dang nhap Admin JWT thanh cong');
  const adminToken = adminLogin.data.token;

  const usersRes = await req('/api/auth/users?role=CUSTOMER', {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert(usersRes.status === 200 && usersRes.data.length >= 50, `Co ${usersRes.data.length} tai khoan khach hang thu nghiem (>= 50 theo PI 4.2)`);

  // 3. Verify 50 files on disk (images + itinerary PDFs) & downloadable via HTTP
  const uploadsRoot = path.resolve('backend/TourBooking.Api/uploads');
  const imgFiles = fs.readdirSync(path.join(uploadsRoot, 'images'));
  const pdfFiles = fs.readdirSync(path.join(uploadsRoot, 'itineraries'));
  assert(imgFiles.length + pdfFiles.length >= 50, `Co ${imgFiles.length} anh tour + ${pdfFiles.length} file lich trinh PDF = ${imgFiles.length + pdfFiles.length} file (>= 50 theo PI 4.2)`);

  const pdfCheck = await fetch(`${BASE_URL}/uploads/itineraries/${pdfFiles[0]}`);
  const pdfBuf = await pdfCheck.arrayBuffer();
  const pdfHeader = new TextDecoder().decode(pdfBuf.slice(0, 5));
  assert(pdfCheck.status === 200 && pdfHeader === '%PDF-', `Tai file lich trinh PDF hop le (${pdfFiles[0]})`);

  // 4. Customer login -> Pick Tour -> Book with Promotion -> VNPay Sandbox Payment
  const custLogin = await req('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'khachhang01@test.vn', password: 'Customer@123' }),
  });
  assert(custLogin.status === 200, 'Dang nhap khachhang01@test.vn thanh cong');
  const custToken = custLogin.data.token;

  const toursRes = await req('/api/tours');
  assert(toursRes.data.length >= 16, `Co ${toursRes.data.length} tour dang hoat dong`);
  const tourDetail = await req(`/api/tours/${toursRes.data[0].slug}`);
  const dep = tourDetail.data.departures.find((d) => d.status === 'OPEN' && d.availableSeats >= 2);
  assert(!!dep, `Chon duoc lich khoi hanh #${dep.id} con ${dep.availableSeats} cho`);
  const seatsBefore = dep.availableSeats;

  const bookRes = await req('/api/bookings', {
    method: 'POST',
    headers: { Authorization: `Bearer ${custToken}` },
    body: JSON.stringify({
      departureId: dep.id,
      numGuests: 2,
      promotionCode: 'WELCOME10',
      contactName: 'Khach Hang Test E2E',
      contactPhone: '0988777666',
      contactEmail: 'khachhang01@test.vn',
    }),
  });
  assert(bookRes.status === 200 && bookRes.data.discountAmount > 0, `Dat tour thanh cong (${bookRes.data.bookingCode}), giam gia ${bookRes.data.discountAmount} VND`);
  const bookingId = bookRes.data.id;

  // Verify seats decreased
  const depAfterBook = (await req(`/api/departures?tourId=${tourDetail.data.id}`)).data.find((d) => d.id === dep.id);
  assert(depAfterBook.availableSeats === seatsBefore - 2, `So cho da giam chinh xac tu ${seatsBefore} -> ${depAfterBook.availableSeats}`);

  // Create VNPay Sandbox URL & complete payment
  const payUrlRes = await req(`/api/payments/vnpay/create/${bookingId}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${custToken}` },
  });
  assert(payUrlRes.status === 200 && payUrlRes.data.paymentUrl.includes('vnp_SecureHash='), 'Tao URL thanh toan VNPay Sandbox co chu ky HMAC-SHA512');

  const urlObj = new URL(payUrlRes.data.paymentUrl);
  const txnRef = urlObj.searchParams.get('vnp_TxnRef');

  // Endpoint gia lap bat buoc dang nhap: nguoi khac khong the tu xac nhan thanh toan
  const anonComplete = await req('/api/payments/vnpay/sandbox-complete', {
    method: 'POST',
    body: JSON.stringify({ vnpTxnRef: txnRef, responseCode: '00', bankCode: 'NCB' }),
  });
  assert(anonComplete.status === 401, 'Khong dang nhap thi KHONG the goi endpoint gia lap thanh toan (401)');

  const otherLogin = await req('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'khachhang02@test.vn', password: 'Customer@123' }),
  });
  const otherComplete = await req('/api/payments/vnpay/sandbox-complete', {
    method: 'POST',
    headers: { Authorization: `Bearer ${otherLogin.data.token}` },
    body: JSON.stringify({ vnpTxnRef: txnRef, responseCode: '00', bankCode: 'NCB' }),
  });
  assert(otherComplete.status === 403, 'Khach hang khac KHONG the xac nhan thanh toan don cua nguoi khac (403)');

  const payComplete = await req('/api/payments/vnpay/sandbox-complete', {
    method: 'POST',
    headers: { Authorization: `Bearer ${custToken}` },
    body: JSON.stringify({ vnpTxnRef: txnRef, responseCode: '00', bankCode: 'NCB' }),
  });
  assert(payComplete.status === 200 && payComplete.data.success === true, 'Xac thuc thanh toan VNPay Sandbox thanh cong -> don CONFIRMED');

  // Goi lai callback voi ma loi (F5 / IPN gui lai) khong duoc lam mat trang thai PAID
  const replay = await req('/api/payments/vnpay/sandbox-complete', {
    method: 'POST',
    headers: { Authorization: `Bearer ${custToken}` },
    body: JSON.stringify({ vnpTxnRef: txnRef, responseCode: '24', bankCode: 'NCB' }),
  });
  const afterReplay = await req(`/api/bookings/${bookingId}`, { headers: { Authorization: `Bearer ${custToken}` } });
  assert(replay.data.resultCode === '02' && afterReplay.data.isPaid === true && afterReplay.data.bookingStatus === 'CONFIRMED',
    'Callback lap lai khong doi PAID -> FAILED (idempotent)');

  // 5. Cancel paid booking -> seats released + RefundStatus = PENDING_REFUND -> Admin updates to REFUNDED
  const cancelRes = await req(`/api/bookings/${bookingId}/cancel`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${custToken}` },
    body: JSON.stringify({ reason: 'Kiem thu huy don & hoan tien' }),
  });
  assert(cancelRes.status === 200 && cancelRes.data.bookingStatus === 'CANCELLED' && cancelRes.data.refundStatus === 'PENDING_REFUND',
    'Huy don da thanh toan -> trang thai tu dong chuyen sang PENDING_REFUND');

  const depAfterCancel = (await req(`/api/departures?tourId=${tourDetail.data.id}`)).data.find((d) => d.id === dep.id);
  assert(depAfterCancel.availableSeats === seatsBefore, `Da giai phong dung 2 cho ve lai ${depAfterCancel.availableSeats}`);

  const refundRes = await req(`/api/bookings/${bookingId}/refund-status`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ refundStatus: 'REFUNDED' }),
  });
  assert(refundRes.status === 200 && refundRes.data.refundStatus === 'REFUNDED', 'Admin cap nhat trang thai hoan tien -> REFUNDED thanh cong');

  // 6. Reports & CSV export
  const dashRes = await req('/api/reports/dashboard', { headers: { Authorization: `Bearer ${adminToken}` } });
  assert(dashRes.status === 200 && dashRes.data.totalRevenue > 0, `Dashboard thong ke doanh thu: ${dashRes.data.totalRevenue} VND`);

  const csvRes = await fetch(`${BASE_URL}/api/reports/export-csv`, { headers: { Authorization: `Bearer ${adminToken}` } });
  const csvText = await csvRes.text();
  assert(csvRes.status === 200 && csvText.includes('MaDon,NgayDat'), 'Xuat bao cao CSV thanh cong');

  console.log('\n==> TAT CA KIEM THU E2E DEU PASS 100%!');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
