import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { CheckCircle2, CreditCard, ShieldCheck, XCircle } from 'lucide-react';
import { api, formatVnd, getErrorMessage } from '../../api/client';

export function VnPaySandboxPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [bankCode, setBankCode] = useState('NCB');
  const [cardNumber, setCardNumber] = useState('9704198526191432198');
  const [cardHolder, setCardHolder] = useState('NGUYEN VAN A');
  const [processing, setProcessing] = useState(false);

  const amount = Number(params.get('vnp_Amount') || 0) / 100;
  const orderInfo = params.get('vnp_OrderInfo') || '';
  const txnRef = params.get('vnp_TxnRef') || '';

  const completeSandbox = async (responseCode: string) => {
    setProcessing(true);
    try {
      // Máy chủ tự dựng & ký lại tham số từ dữ liệu giao dịch trong CSDL, chỉ cần gửi mã giao dịch + kết quả mô phỏng
      const res = await api.post('/payments/vnpay/sandbox-complete', {
        vnpTxnRef: txnRef,
        responseCode,
        bankCode,
      });
      navigate('/payment/vnpay-return', { state: { result: res.data } });
    } catch (err) {
      navigate('/payment/vnpay-return', {
        state: { result: { success: false, message: getErrorMessage(err), amount } },
      });
    }
  };

  return (
    <div className="max-w-lg mx-auto px-4 py-12">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xl overflow-hidden">
        <div className="bg-gradient-to-r from-blue-700 to-sky-600 text-white p-6">
          <div className="flex items-center justify-between">
            <span className="font-extrabold text-xl tracking-tight">VNPAY SANDBOX</span>
            <span className="px-2.5 py-0.5 rounded-full bg-white/20 text-xs font-semibold">Môi trường thử nghiệm</span>
          </div>
          <p className="text-xs text-blue-100 mt-1">Không dùng tiền thật — Xác thực chữ ký HMAC-SHA512 chuẩn VNPay v2.1.0</p>
        </div>

        <div className="p-6 space-y-5">
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-sm space-y-1.5">
            <div className="flex justify-between"><span className="text-slate-500">Mã giao dịch</span><span className="font-mono font-semibold text-xs">{txnRef}</span></div>
            <div className="flex justify-between"><span className="text-slate-500">Nội dung</span><span className="font-medium">{orderInfo}</span></div>
            <div className="flex justify-between pt-2 border-t border-slate-200">
              <span className="text-slate-600 font-semibold">Số tiền thanh toán</span>
              <span className="text-lg font-extrabold text-blue-700">{formatVnd(amount)}</span>
            </div>
          </div>

          <div className="space-y-3">
            <div>
              <label className="text-xs font-semibold text-slate-600 block mb-1">Ngân hàng thử nghiệm</label>
              <select value={bankCode} onChange={(e) => setBankCode(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm">
                <option value="NCB">Ngân hàng NCB (Thẻ test mặc định VNPay)</option>
                <option value="VCB">Vietcombank Sandbox</option>
                <option value="VNPAYQR">VNPay QR Sandbox</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600 block mb-1">Số thẻ test VNPay</label>
              <input value={cardNumber} onChange={(e) => setCardNumber(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-mono" />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600 block mb-1">Tên chủ thẻ</label>
              <input value={cardHolder} onChange={(e) => setCardHolder(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm" />
            </div>
          </div>

          <div className="space-y-2.5 pt-2">
            <button
              disabled={processing}
              onClick={() => completeSandbox('00')}
              className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold text-sm inline-flex items-center justify-center gap-2"
            >
              <CreditCard className="w-4 h-4" /> Xác nhận thanh toán thành công (Mã 00)
            </button>
            <div className="grid grid-cols-2 gap-2">
              <button
                disabled={processing}
                onClick={() => completeSandbox('51')}
                className="py-2.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 font-semibold text-xs"
              >
                Giả lập không đủ số dư (51)
              </button>
              <button
                disabled={processing}
                onClick={() => completeSandbox('24')}
                className="py-2.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-semibold text-xs"
              >
                Hủy giao dịch (24)
              </button>
            </div>
          </div>

          <div className="text-[11px] text-slate-400 flex items-center gap-1.5 justify-center">
            <ShieldCheck className="w-4 h-4 text-sky-600" /> Kết quả sẽ được xác thực chữ ký bởi PaymentService
          </div>
        </div>
      </div>
    </div>
  );
}

export function PaymentResultPage() {
  const [params] = useSearchParams();
  const [result, setResult] = useState<{
    success: boolean;
    message: string;
    bookingCode?: string;
    vnpTransactionNo?: string;
    amount?: number;
  } | null>(() => (window.history.state?.usr?.result ? window.history.state.usr.result : null));
  const [loading, setLoading] = useState(!result);

  useEffect(() => {
    if (result) return;
    const query = params.toString();
    if (!query) {
      setLoading(false);
      return;
    }
    api
      .get(`/payments/vnpay/return?${query}`)
      .then((res) => setResult(res.data))
      .catch((err) => setResult({ success: false, message: getErrorMessage(err) }))
      .finally(() => setLoading(false));
  }, [params, result]);

  if (loading) {
    return <div className="max-w-lg mx-auto px-4 py-20 text-center text-slate-500">Đang xác thực kết quả thanh toán VNPay...</div>;
  }

  return (
    <div className="max-w-lg mx-auto px-4 py-14">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-lg p-8 text-center space-y-4">
        {result?.success ? (
          <CheckCircle2 className="w-16 h-16 text-emerald-500 mx-auto" />
        ) : (
          <XCircle className="w-16 h-16 text-rose-500 mx-auto" />
        )}
        <h1 className="text-2xl font-extrabold text-slate-900">
          {result?.success ? 'Thanh toán thành công!' : 'Thanh toán chưa hoàn tất'}
        </h1>
        <p className="text-sm text-slate-600 leading-relaxed">{result?.message || 'Không có dữ liệu giao dịch.'}</p>

        {result?.bookingCode && (
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-sm text-left space-y-1">
            <div className="flex justify-between"><span className="text-slate-500">Mã đơn tour:</span><strong className="font-mono">{result.bookingCode}</strong></div>
            {result.vnpTransactionNo && (
              <div className="flex justify-between"><span className="text-slate-500">Mã GD VNPay:</span><strong className="font-mono">{result.vnpTransactionNo}</strong></div>
            )}
            {typeof result.amount === 'number' && result.amount > 0 && (
              <div className="flex justify-between"><span className="text-slate-500">Số tiền:</span><strong className="text-sky-700">{formatVnd(result.amount)}</strong></div>
            )}
          </div>
        )}

        <div className="pt-3 flex items-center justify-center gap-3">
          <Link to="/my-bookings" className="px-5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold">
            Xem lịch sử đặt tour
          </Link>
          <Link to="/tours" className="px-5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-semibold">
            Khám phá thêm tour
          </Link>
        </div>
      </div>
    </div>
  );
}
