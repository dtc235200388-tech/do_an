import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { CreditCard, ShieldCheck, Tag } from 'lucide-react';
import { api, formatDate, formatVnd, getErrorMessage, PHONE_PATTERN } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import type { Booking, TourDetail } from '../../types';

export function CheckoutPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { user } = useAuth();

  const tourId = params.get('tourId');
  const departureId = Number(params.get('departureId'));
  const initialGuests = Math.max(1, Number(params.get('guests') || 1));

  const [tour, setTour] = useState<TourDetail | null>(null);
  const [guests, setGuests] = useState(initialGuests);
  const [contactName, setContactName] = useState(user?.fullName || '');
  const [contactPhone, setContactPhone] = useState(user?.phone || '');
  const [contactEmail, setContactEmail] = useState(user?.email || '');
  const [note, setNote] = useState('');

  const [promoCode, setPromoCode] = useState('');
  const [discountAmount, setDiscountAmount] = useState(0);
  const [promoFeedback, setPromoFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [loadingTour, setLoadingTour] = useState(true);
  // Đơn đã tạo nhưng chưa chuyển sang cổng thanh toán được (lỗi mạng...): thử lại sẽ dùng lại đơn này thay vì tạo đơn mới
  const [createdBooking, setCreatedBooking] = useState<Booking | null>(null);

  useEffect(() => {
    if (!tourId) {
      setLoadingTour(false);
      return;
    }
    setLoadingTour(true);
    api.get<TourDetail>(`/tours/${tourId}`)
      .then((r) => setTour(r.data))
      .catch((err) => setError(getErrorMessage(err)))
      .finally(() => setLoadingTour(false));
  }, [tourId]);

  useEffect(() => {
    if (user) {
      setContactName((v) => v || user.fullName);
      setContactPhone((v) => v || user.phone);
      setContactEmail((v) => v || user.email);
    }
  }, [user]);

  const departure = tour?.departures.find((d) => d.id === departureId);
  const totalAmount = (departure?.price || 0) * guests;
  const finalAmount = Math.max(0, totalAmount - discountAmount);

  const applyPromo = async () => {
    if (!promoCode.trim() || totalAmount <= 0) return;
    try {
      const res = await api.get('/promotions/validate', {
        params: { code: promoCode.trim(), orderAmount: totalAmount },
      });
      if (res.data.isValid) {
        setDiscountAmount(res.data.discountAmount);
        setPromoFeedback({ ok: true, msg: res.data.message });
      } else {
        setDiscountAmount(0);
        setPromoFeedback({ ok: false, msg: res.data.message });
      }
    } catch (err) {
      setDiscountAmount(0);
      setPromoFeedback({ ok: false, msg: getErrorMessage(err) });
    }
  };

  const handleCreateAndPay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!departure) return;
    setError('');
    setSubmitting(true);
    try {
      let booking = createdBooking;
      if (!booking) {
        const bookingRes = await api.post<Booking>('/bookings', {
          departureId: departure.id,
          numGuests: guests,
          promotionCode: promoFeedback?.ok ? promoCode.trim() : null,
          contactName: contactName.trim(),
          contactPhone: contactPhone.replace(/[\s.-]/g, ''),
          contactEmail: contactEmail.trim(),
          note: note.trim() || null,
        });
        booking = bookingRes.data;
        setCreatedBooking(booking);
      }

      const payRes = await api.post<{ paymentUrl: string }>(`/payments/vnpay/create/${booking.id}`, null, {
        params: { frontendBaseUrl: window.location.origin },
      });

      window.location.href = payRes.data.paymentUrl;
    } catch (err) {
      setError(getErrorMessage(err));
      setSubmitting(false);
    }
  };

  if (loadingTour) {
    return <div className="p-16 text-center text-slate-500">Đang tải thông tin tour...</div>;
  }

  if (!tour || !departure) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 text-center">
        <p className="text-slate-600">{error || 'Không tìm thấy lịch khởi hành để đặt tour (lịch có thể đã khởi hành hoặc đã đóng).'}</p>
        <button onClick={() => navigate('/tours')} className="mt-4 px-4 py-2 rounded-xl bg-sky-600 text-white text-sm font-semibold">
          Quay lại danh sách tour
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8">
      <h1 className="text-2xl font-extrabold text-slate-900 mb-6">Xác nhận đặt tour &amp; Thanh toán VNPay Sandbox</h1>

      <form onSubmit={handleCreateAndPay} className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-6 space-y-5">
          <h2 className="font-bold text-slate-900 text-base">Thông tin liên hệ</h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="text-xs font-semibold text-slate-600 block mb-1">Họ và tên *</label>
              <input required maxLength={100} disabled={!!createdBooking} value={contactName} onChange={(e) => setContactName(e.target.value)} className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm" />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600 block mb-1">Số điện thoại *</label>
              <input
                required
                type="tel"
                value={contactPhone}
                onChange={(e) => setContactPhone(e.target.value.replace(/[\s.-]/g, ''))}
                pattern={PHONE_PATTERN}
                title="Số điện thoại gồm 10 chữ số, bắt đầu bằng 0 hoặc +84"
                disabled={!!createdBooking}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm" />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="text-xs font-semibold text-slate-600 block mb-1">Email nhận xác nhận *</label>
              <input required type="email" disabled={!!createdBooking} value={contactEmail} onChange={(e) => setContactEmail(e.target.value)} className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm" />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600 block mb-1">Số khách (còn {departure.availableSeats} chỗ)</label>
              <input
                type="number"
                min={1}
                max={departure.availableSeats}
                disabled={!!createdBooking}
                value={guests}
                onChange={(e) => {
                  setGuests(Math.max(1, Math.min(departure.availableSeats, Number(e.target.value))));
                  setDiscountAmount(0);
                  setPromoFeedback(null);
                }}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold"
              />
            </div>
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-600 block mb-1">Ghi chú cho đơn vị lữ hành</label>
            <textarea rows={3} maxLength={1000} disabled={!!createdBooking} value={note} onChange={(e) => setNote(e.target.value)} placeholder="VD: Yêu cầu ăn chay, đón tại sân bay..." className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm" />
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-600 block mb-1">Mã khuyến mãi (VD: WELCOME10, FLASH200K)</label>
            <div className="flex gap-2">
              <input
                value={promoCode}
                onChange={(e) => {
                  setPromoCode(e.target.value.toUpperCase());
                  // Đổi mã thì phải áp dụng lại
                  setDiscountAmount(0);
                  setPromoFeedback(null);
                }}
                disabled={!!createdBooking}
                placeholder="Nhập mã giảm giá..."
                className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-mono uppercase"
              />
              <button
                type="button"
                onClick={applyPromo}
                disabled={!!createdBooking || !promoCode.trim()}
                className="px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold inline-flex items-center gap-1.5"
              >
                <Tag className="w-4 h-4" /> Áp dụng
              </button>
            </div>
            {promoFeedback && (
              <p className={`text-xs mt-1.5 font-medium ${promoFeedback.ok ? 'text-emerald-700' : 'text-rose-600'}`}>
                {promoFeedback.msg}
              </p>
            )}
          </div>

          {error && (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm font-medium">
              {error}
            </div>
          )}
          {createdBooking && (
            <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-sm">
              Đơn <b>{createdBooking.bookingCode}</b> đã được tạo và đang giữ chỗ. Bấm nút thanh toán để thử lại, hoặc xem đơn tại{' '}
              <Link to="/my-bookings" className="font-semibold underline">Lịch sử đặt tour</Link>.
            </div>
          )}
        </div>

        {/* Summary */}
        <aside className="bg-white rounded-2xl border border-slate-200 p-6 h-fit space-y-4">
          <h2 className="font-bold text-slate-900">Tóm tắt đơn đặt tour</h2>
          <div className="text-sm font-bold text-sky-800">{tour.title}</div>
          <div className="text-xs text-slate-500 space-y-1">
            <div>Khởi hành: <strong>{formatDate(departure.departureDate)}</strong> — Về: <strong>{formatDate(departure.returnDate)}</strong></div>
            <div>Đơn giá: <strong>{formatVnd(departure.price)}</strong> × {guests} khách</div>
          </div>

          <div className="pt-3 border-t border-slate-200 space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-slate-500">Tổng tiền tour</span>
              <span className="font-semibold">{formatVnd(totalAmount)}</span>
            </div>
            <div className="flex justify-between text-emerald-700">
              <span>Giảm giá khuyến mãi</span>
              <span className="font-semibold">-{formatVnd(discountAmount)}</span>
            </div>
            <div className="flex justify-between text-base font-extrabold text-slate-900 pt-2 border-t border-slate-200">
              <span>Thành tiền</span>
              <span className="text-sky-700">{formatVnd(finalAmount)}</span>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-3.5 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white font-bold text-sm shadow-md transition inline-flex items-center justify-center gap-2"
          >
            <CreditCard className="w-4 h-4" />
            {submitting ? 'Đang giữ chỗ & chuyển cổng...' : createdBooking ? 'Thử thanh toán lại' : 'Đặt tour & Thanh toán VNPay'}
          </button>

          <p className="text-[11px] text-slate-500 flex items-start gap-1.5">
            <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            Hệ thống giữ chỗ tối đa 15 phút và sử dụng cổng thanh toán thử nghiệm VNPay Sandbox (không thu tiền thật).
          </p>
        </aside>
      </form>
    </div>
  );
}
