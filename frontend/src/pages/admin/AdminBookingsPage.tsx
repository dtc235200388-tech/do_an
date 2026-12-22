import { useEffect, useState } from 'react';
import { Check, RefreshCw, Search, X } from 'lucide-react';
import { api, formatDate, formatVnd, getErrorMessage } from '../../api/client';
import type { Booking } from '../../types';

const STATUS_LABEL: Record<string, string> = {
  PENDING: 'Chờ thanh toán',
  CONFIRMED: 'Đã xác nhận',
  CANCELLED: 'Đã hủy',
  COMPLETED: 'Hoàn thành',
};

const STATUS_BADGE: Record<string, string> = {
  PENDING: 'bg-amber-100 text-amber-800',
  CONFIRMED: 'bg-emerald-100 text-emerald-800',
  CANCELLED: 'bg-rose-100 text-rose-800',
  COMPLETED: 'bg-sky-100 text-sky-800',
};

export function AdminBookingsPage() {
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [status, setStatus] = useState('');
  const [refundStatus, setRefundStatus] = useState('');
  const [keyword, setKeyword] = useState('');
  const [debouncedKeyword, setDebouncedKeyword] = useState('');
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedKeyword(keyword.trim()), 350);
    return () => clearTimeout(t);
  }, [keyword]);

  const loadBookings = async () => {
    try {
      const res = await api.get<Booking[]>('/bookings', {
        params: {
          status: status || undefined,
          refundStatus: refundStatus || undefined,
          keyword: debouncedKeyword || undefined,
        },
      });
      setBookings(res.data);
    } catch (err) {
      setNotice({ type: 'error', text: getErrorMessage(err) });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadBookings();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, refundStatus, debouncedKeyword]);

  /** Chạy một thao tác trên đơn, hiển thị kết quả và tải lại danh sách. */
  const run = async (id: number, action: () => Promise<unknown>, successText: string) => {
    setBusyId(id);
    try {
      await action();
      setNotice({ type: 'success', text: successText });
      await loadBookings();
    } catch (err) {
      setNotice({ type: 'error', text: getErrorMessage(err) });
    } finally {
      setBusyId(null);
    }
  };

  const confirmBooking = (b: Booking) => {
    if (!window.confirm(`Xác nhận đơn ${b.bookingCode} khi khách CHƯA thanh toán?`)) return;
    run(b.id, () => api.post(`/bookings/${b.id}/confirm`), `Đã xác nhận đơn ${b.bookingCode} và gửi email cho khách hàng.`);
  };

  const cancelBooking = (b: Booking) => {
    const reason = window.prompt(`Lý do hủy đơn ${b.bookingCode}:${b.isPaid ? '\n(Đơn đã thanh toán, khách được hoàn 100% khi quản trị viên hủy)' : ''}`);
    if (reason === null) return;
    run(
      b.id,
      () => api.post(`/bookings/${b.id}/cancel`, { reason: reason.trim().slice(0, 300) || null }),
      'Đã hủy đơn, giải phóng chỗ và cập nhật trạng thái hoàn tiền (nếu đã thanh toán).',
    );
  };

  const markRefunded = (b: Booking) => {
    if (!window.confirm(`Xác nhận đã hoàn tiền ${formatVnd(b.finalAmount)} cho đơn ${b.bookingCode}?`)) return;
    run(b.id, () => api.put(`/bookings/${b.id}/refund-status`, { refundStatus: 'REFUNDED' }), 'Đã cập nhật trạng thái hoàn tiền thành: Đã hoàn tiền.');
  };

  const markPaid = (b: Booking) => {
    if (!window.confirm(`Xác nhận đã thu ${formatVnd(b.finalAmount)} cho đơn ${b.bookingCode} (tiền mặt / chuyển khoản)?`)) return;
    run(b.id, () => api.put(`/bookings/${b.id}/payment-status`, { paymentStatus: 'PAID' }), 'Đã ghi nhận thanh toán cho đơn.');
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900">Quản lý Đơn đặt tour &amp; Hoàn tiền</h1>
        <p className="text-sm text-slate-500">Xác nhận đơn, hủy đơn (tự động giải phóng chỗ) và cập nhật trạng thái hoàn tiền.</p>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder="Tìm mã đơn, tên khách, SĐT, email, tên tour..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 text-sm"
          />
        </div>
        <select value={status} onChange={(e) => setStatus(e.target.value)} className="px-3 py-2 rounded-xl border border-slate-300 text-sm">
          <option value="">Tất cả trạng thái đơn</option>
          <option value="PENDING">Chờ thanh toán</option>
          <option value="CONFIRMED">Đã xác nhận</option>
          <option value="CANCELLED">Đã hủy</option>
          <option value="COMPLETED">Hoàn thành</option>
        </select>
        <select value={refundStatus} onChange={(e) => setRefundStatus(e.target.value)} className="px-3 py-2 rounded-xl border border-slate-300 text-sm">
          <option value="">Tất cả hoàn tiền</option>
          <option value="PENDING_REFUND">Chờ hoàn tiền</option>
          <option value="REFUNDED">Đã hoàn tiền</option>
        </select>
      </div>

      {notice && (
        <div className={`p-3.5 rounded-xl border text-sm font-medium flex justify-between gap-3 ${
          notice.type === 'success' ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-rose-50 border-rose-200 text-rose-700'
        }`}>
          <span>{notice.text}</span>
          <button onClick={() => setNotice(null)} aria-label="Đóng"><X className="w-4 h-4" /></button>
        </div>
      )}

      <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 text-xs text-slate-500 uppercase">
            <tr>
              <th className="px-4 py-3">Mã đơn / Khách</th>
              <th className="px-4 py-3">Tour &amp; Ngày đi</th>
              <th className="px-4 py-3">Thành tiền</th>
              <th className="px-4 py-3">Trạng thái</th>
              <th className="px-4 py-3 text-right">Xử lý</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading && <tr><td colSpan={5} className="px-4 py-8 text-center text-slate-400">Đang tải...</td></tr>}
            {!loading && bookings.length === 0 && <tr><td colSpan={5} className="px-4 py-8 text-center text-slate-400">Không có đơn nào phù hợp.</td></tr>}
            {bookings.map((b) => (
              <tr key={b.id} className="hover:bg-slate-50">
                <td className="px-4 py-3">
                  <div className="font-mono text-xs font-bold text-slate-700">{b.bookingCode}</div>
                  <div className="font-semibold text-slate-900">{b.contactName}</div>
                  <div className="text-xs text-slate-500">{b.contactPhone}</div>
                </td>
                <td className="px-4 py-3">
                  <div className="font-medium text-slate-900 max-w-xs truncate">{b.tourTitle}</div>
                  <div className="text-xs text-slate-500">{formatDate(b.departureDate)} • {b.numGuests} khách</div>
                </td>
                <td className="px-4 py-3">
                  <div className="font-bold text-sky-700">{formatVnd(b.finalAmount)}</div>
                  <div className={`text-xs font-semibold ${b.isPaid ? 'text-emerald-700' : 'text-slate-500'}`}>
                    {b.isPaid ? `Đã thanh toán${b.latestPayment?.paymentMethod ? ` (${b.latestPayment.paymentMethod})` : ''}` : 'Chưa thanh toán'}
                  </div>
                </td>
                <td className="px-4 py-3 space-y-1">
                  <span className={`inline-block px-2 py-0.5 rounded-full text-xs font-semibold ${STATUS_BADGE[b.bookingStatus] || 'bg-slate-100'}`}>
                    {STATUS_LABEL[b.bookingStatus] || b.bookingStatus}
                  </span>
                  {b.refundStatus !== 'NONE' && (
                    <div className={`text-xs font-semibold ${b.refundStatus === 'REFUNDED' ? 'text-teal-700' : 'text-orange-600'}`}>
                      {b.refundStatus === 'REFUNDED' ? 'Đã hoàn tiền' : 'Chờ hoàn tiền'}
                    </div>
                  )}
                  {b.cancelReason && <div className="text-[11px] text-slate-500 max-w-[220px] whitespace-normal">{b.cancelReason}</div>}
                </td>
                <td className="px-4 py-3 text-right space-x-1.5 whitespace-nowrap">
                  {b.bookingStatus === 'PENDING' && (
                    <button disabled={busyId === b.id} onClick={() => confirmBooking(b)} className="px-2.5 py-1 rounded-lg bg-emerald-600 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1">
                      <Check className="w-3.5 h-3.5" /> Xác nhận
                    </button>
                  )}
                  {(b.bookingStatus === 'PENDING' || b.bookingStatus === 'CONFIRMED' || b.bookingStatus === 'COMPLETED') && !b.isPaid && (
                    <button disabled={busyId === b.id} onClick={() => markPaid(b)} className="px-2.5 py-1 rounded-lg bg-sky-50 disabled:opacity-60 text-sky-700 text-xs font-semibold">
                      Đã thu tiền
                    </button>
                  )}
                  {(b.bookingStatus === 'PENDING' || b.bookingStatus === 'CONFIRMED') && (
                    <button disabled={busyId === b.id} onClick={() => cancelBooking(b)} className="px-2.5 py-1 rounded-lg bg-rose-50 disabled:opacity-60 text-rose-700 text-xs font-semibold inline-flex items-center gap-1">
                      <X className="w-3.5 h-3.5" /> Hủy
                    </button>
                  )}
                  {b.refundStatus === 'PENDING_REFUND' && (
                    <button disabled={busyId === b.id} onClick={() => markRefunded(b)} className="px-2.5 py-1 rounded-lg bg-orange-600 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1">
                      <RefreshCw className="w-3.5 h-3.5" /> Đã hoàn tiền
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
