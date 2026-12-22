import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Calendar, Clock, CreditCard, FileDown, Star, XCircle } from 'lucide-react';
import { api, formatDate, formatVnd, getErrorMessage, resolveAssetUrl } from '../../api/client';
import type { Booking } from '../../types';

const STATUS_BADGE: Record<string, string> = {
  PENDING: 'bg-amber-100 text-amber-800',
  CONFIRMED: 'bg-emerald-100 text-emerald-800',
  CANCELLED: 'bg-rose-100 text-rose-800',
  COMPLETED: 'bg-sky-100 text-sky-800',
};

const STATUS_LABEL: Record<string, string> = {
  PENDING: 'Chờ thanh toán',
  CONFIRMED: 'Đã xác nhận',
  CANCELLED: 'Đã hủy',
  COMPLETED: 'Hoàn thành',
};

const REFUND_LABEL: Record<string, string> = {
  NONE: '',
  PENDING_REFUND: 'Chờ hoàn tiền',
  REFUNDED: 'Đã hoàn tiền',
};

type Msg = { type: 'success' | 'error'; text: string } | null;

/** Đếm ngược thời gian giữ chỗ của đơn PENDING. */
function HoldCountdown({ expiresAt, onExpired }: { expiresAt: string; onExpired: () => void }) {
  const calc = () => Math.max(0, Math.floor((new Date(expiresAt).getTime() - Date.now()) / 1000));
  const [left, setLeft] = useState(calc);

  useEffect(() => {
    const t = setInterval(() => {
      const v = calc();
      setLeft(v);
      if (v === 0) {
        clearInterval(t);
        onExpired();
      }
    }, 1000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expiresAt]);

  if (left === 0) return <span className="text-rose-600 font-semibold">Đã hết thời gian giữ chỗ</span>;
  const m = Math.floor(left / 60);
  const s = String(left % 60).padStart(2, '0');
  return (
    <span className={`inline-flex items-center gap-1 font-semibold ${left < 120 ? 'text-rose-600' : 'text-amber-700'}`}>
      <Clock className="w-3.5 h-3.5" /> Giữ chỗ còn {m}:{s}
    </span>
  );
}

function ReviewForm({ booking, onDone }: { booking: Booking; onDone: (msg: Msg) => void }) {
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await api.post(`/tours/${booking.tourId}/reviews`, {
        tourId: booking.tourId,
        bookingId: booking.id,
        rating,
        comment: comment.trim() || null,
      });
      onDone({ type: 'success', text: `Cảm ơn bạn đã đánh giá tour "${booking.tourTitle}"!` });
    } catch (err) {
      setError(getErrorMessage(err));
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={submit} className="mt-3 p-4 rounded-xl bg-amber-50/60 border border-amber-200 space-y-3">
      <div className="flex items-center gap-1">
        {[1, 2, 3, 4, 5].map((n) => (
          <button type="button" key={n} onClick={() => setRating(n)} aria-label={`${n} sao`}>
            <Star className={`w-6 h-6 ${n <= rating ? 'fill-amber-400 text-amber-400' : 'text-slate-300'}`} />
          </button>
        ))}
        <span className="ml-2 text-xs text-slate-600">{rating}/5</span>
      </div>
      <textarea
        rows={3}
        maxLength={1000}
        value={comment}
        onChange={(e) => setComment(e.target.value)}
        placeholder="Chia sẻ trải nghiệm chuyến đi của bạn..."
        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
      />
      {error && <div className="text-xs text-rose-600 font-medium">{error}</div>}
      <button disabled={submitting} className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-600 disabled:opacity-60 text-white text-xs font-bold">
        {submitting ? 'Đang gửi...' : 'Gửi đánh giá'}
      </button>
    </form>
  );
}

export function MyBookingsPage() {
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [message, setMessage] = useState<Msg>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [reviewingId, setReviewingId] = useState<number | null>(null);

  const loadBookings = useCallback(async () => {
    setLoadError('');
    try {
      const res = await api.get<Booking[]>('/bookings/my');
      setBookings(res.data);
    } catch (err) {
      setLoadError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadBookings();
  }, [loadBookings]);

  const handlePayNow = async (bookingId: number) => {
    setBusyId(bookingId);
    try {
      const res = await api.post<{ paymentUrl: string }>(`/payments/vnpay/create/${bookingId}`, null, {
        params: { frontendBaseUrl: window.location.origin },
      });
      window.location.href = res.data.paymentUrl;
    } catch (err) {
      setMessage({ type: 'error', text: getErrorMessage(err) });
      setBusyId(null);
      loadBookings();
    }
  };

  const handleCancel = async (b: Booking) => {
    const policy = b.isPaid
      ? '\n\nLưu ý: đơn đã thanh toán sẽ được hoàn tiền theo chính sách (100% nếu hủy trước ngày khởi hành từ 7 ngày trở lên, muộn hơn hoàn một phần).'
      : '';
    const reason = window.prompt(`Nhập lý do hủy đơn ${b.bookingCode}:${policy}`);
    if (reason === null) return;
    setBusyId(b.id);
    try {
      await api.post(`/bookings/${b.id}/cancel`, { reason: reason.trim().slice(0, 300) || null });
      setMessage({
        type: 'success',
        text: b.isPaid
          ? 'Đã hủy đơn. Yêu cầu hoàn tiền đang chờ xử lý, chi tiết xem ở mục lý do hủy.'
          : 'Đã hủy đơn đặt tour và giải phóng số chỗ thành công.',
      });
      await loadBookings();
    } catch (err) {
      setMessage({ type: 'error', text: getErrorMessage(err) });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8">
      <h1 className="text-2xl font-extrabold text-slate-900 mb-2">Lịch sử đặt tour của tôi</h1>
      <p className="text-sm text-slate-500 mb-6">Theo dõi trạng thái đơn, thanh toán VNPay, tải lịch trình PDF, hủy tour và đánh giá sau chuyến đi.</p>

      {message && (
        <div className={`mb-5 p-3.5 rounded-xl border text-sm font-medium flex justify-between gap-3 ${
          message.type === 'success' ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-rose-50 border-rose-200 text-rose-700'
        }`}>
          <span>{message.text}</span>
          <button onClick={() => setMessage(null)} aria-label="Đóng" className="opacity-60 hover:opacity-100">×</button>
        </div>
      )}

      {loading ? (
        <div className="text-center py-12 text-slate-500">Đang tải danh sách đơn đặt tour...</div>
      ) : loadError ? (
        <div className="bg-white rounded-2xl border border-rose-200 p-10 text-center space-y-3">
          <p className="text-rose-700 text-sm">{loadError}</p>
          <button onClick={() => { setLoading(true); loadBookings(); }} className="px-4 py-2 rounded-xl bg-sky-600 text-white text-sm font-semibold">
            Thử lại
          </button>
        </div>
      ) : bookings.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center">
          <p className="text-slate-600 mb-4">Bạn chưa có đơn đặt tour nào.</p>
          <Link to="/tours" className="px-5 py-2.5 rounded-xl bg-sky-600 text-white text-sm font-semibold">
            Khám phá tour ngay
          </Link>
        </div>
      ) : (
        <div className="space-y-4">
          {bookings.map((b) => {
            const pendingActive = b.bookingStatus === 'PENDING' && (!b.expiresAt || new Date(b.expiresAt).getTime() > Date.now());
            return (
              <div key={b.id} className="bg-white rounded-2xl border border-slate-200 p-5">
                <div className="flex flex-col md:flex-row gap-4 justify-between">
                  <div className="flex gap-4">
                    {b.tourImageUrl && (
                      <img src={resolveAssetUrl(b.tourImageUrl)} alt={b.tourTitle} className="w-28 h-24 rounded-xl object-cover shrink-0 hidden sm:block" />
                    )}
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold text-slate-500">{b.bookingCode}</span>
                        <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${STATUS_BADGE[b.bookingStatus] || 'bg-slate-100'}`}>
                          {STATUS_LABEL[b.bookingStatus] || b.bookingStatus}
                        </span>
                        {b.refundStatus !== 'NONE' && (
                          <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                            b.refundStatus === 'REFUNDED' ? 'bg-teal-100 text-teal-800' : 'bg-orange-100 text-orange-800'
                          }`}>
                            {REFUND_LABEL[b.refundStatus]}
                          </span>
                        )}
                      </div>
                      <Link to={`/tours/${b.tourSlug}`} className="font-bold text-slate-900 hover:text-sky-700 block">
                        {b.tourTitle}
                      </Link>
                      <div className="text-xs text-slate-500 flex flex-wrap gap-x-4 gap-y-1">
                        <span className="inline-flex items-center gap-1"><Calendar className="w-3.5 h-3.5 text-sky-600" /> {formatDate(b.departureDate)} → {formatDate(b.returnDate)}</span>
                        <span>Số khách: <strong>{b.numGuests}</strong></span>
                        <span>Thanh toán: <strong className={b.isPaid ? 'text-emerald-700' : ''}>{b.isPaid ? 'Đã thanh toán' : 'Chưa thanh toán'}</strong></span>
                        {b.bookingStatus === 'PENDING' && b.expiresAt && (
                          <HoldCountdown expiresAt={b.expiresAt} onExpired={loadBookings} />
                        )}
                      </div>
                      {b.cancelReason && (
                        <div className="text-xs text-rose-600">Lý do hủy: {b.cancelReason}</div>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col items-start md:items-end justify-between gap-3 shrink-0">
                    <div className="text-left md:text-right">
                      <div className="text-xs text-slate-400">Tổng thanh toán</div>
                      <div className="text-lg font-extrabold text-sky-700">{formatVnd(b.finalAmount)}</div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {b.itineraryPdfUrl && (
                        <a
                          href={resolveAssetUrl(b.itineraryPdfUrl)}
                          target="_blank"
                          rel="noreferrer"
                          className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold inline-flex items-center gap-1"
                        >
                          <FileDown className="w-3.5 h-3.5" /> Lịch trình PDF
                        </a>
                      )}
                      {pendingActive && (
                        <button
                          disabled={busyId === b.id}
                          onClick={() => handlePayNow(b.id)}
                          className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1"
                        >
                          <CreditCard className="w-3.5 h-3.5" /> Thanh toán VNPay
                        </button>
                      )}
                      {(b.bookingStatus === 'PENDING' || b.bookingStatus === 'CONFIRMED') && new Date(b.departureDate) > new Date() && (
                        <button
                          disabled={busyId === b.id}
                          onClick={() => handleCancel(b)}
                          className="px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 disabled:opacity-60 text-rose-700 border border-rose-200 text-xs font-semibold inline-flex items-center gap-1"
                        >
                          <XCircle className="w-3.5 h-3.5" /> Hủy đơn
                        </button>
                      )}
                      {b.canReview && (
                        <button
                          onClick={() => setReviewingId(reviewingId === b.id ? null : b.id)}
                          className="px-3 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-xs font-semibold inline-flex items-center gap-1"
                        >
                          <Star className="w-3.5 h-3.5" /> Đánh giá tour
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {reviewingId === b.id && b.canReview && (
                  <ReviewForm
                    booking={b}
                    onDone={(msg) => {
                      setMessage(msg);
                      setReviewingId(null);
                      loadBookings();
                    }}
                  />
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
