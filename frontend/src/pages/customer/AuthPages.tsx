import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api, getErrorMessage, PHONE_PATTERN, safeRedirectPath } from '../../api/client';
import { useAuth } from '../../context/AuthContext';

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const user = await login(email, password);
      const redirect = params.get('redirect');
      if (redirect) navigate(safeRedirectPath(redirect), { replace: true });
      else navigate(user.role === 'ADMIN' ? '/admin' : '/', { replace: true });
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-md mx-auto px-4 py-14">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-lg p-7 space-y-5">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">Đăng nhập VietTravel</h1>
          <p className="text-sm text-slate-500 mt-1">Đăng nhập để đặt tour, theo dõi đơn hoặc vào trang quản trị.</p>
        </div>

        <form onSubmit={submit} className="space-y-4">
          <div>
            <label className="text-xs font-semibold text-slate-600 block mb-1">Email</label>
            <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm" />
          </div>
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-semibold text-slate-600">Mật khẩu</label>
              <Link to="/forgot-password" className="text-xs text-sky-700 font-semibold hover:underline">Quên mật khẩu?</Link>
            </div>
            <input required type="password" value={password} onChange={(e) => setPassword(e.target.value)} className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm" />
          </div>
          {error && <div className="p-3 rounded-xl bg-rose-50 text-rose-700 text-xs font-medium">{error}</div>}
          <button disabled={loading} className="w-full py-3 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-bold text-sm">
            {loading ? 'Đang đăng nhập...' : 'Đăng nhập'}
          </button>
        </form>

        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 space-y-1">
          <div className="font-bold text-slate-800">Tài khoản thử nghiệm (Seeder PI 4.2):</div>
          <div>• Quản trị viên: <code className="text-sky-700">admin@viettravel.vn</code> / <code>Admin@123</code></div>
          <div>• Khách hàng (01..50): <code className="text-sky-700">khachhang01@test.vn</code> / <code>Customer@123</code></div>
        </div>

        <p className="text-center text-sm text-slate-500">
          Chưa có tài khoản? <Link to={params.get('redirect') ? `/register?redirect=${encodeURIComponent(params.get('redirect')!)}` : '/register'} className="text-sky-700 font-semibold hover:underline">Đăng ký ngay</Link>
        </p>
      </div>
    </div>
  );
}

export function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await register({ fullName: fullName.trim(), email: email.trim(), phone: phone.replace(/[\s.-]/g, ''), address: address.trim(), password });
      navigate(safeRedirectPath(params.get('redirect')), { replace: true });
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-md mx-auto px-4 py-12">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-lg p-7 space-y-5">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">Tạo tài khoản khách hàng</h1>
          <p className="text-sm text-slate-500 mt-1">Đăng ký miễn phí để nhận ưu đãi và quản lý lịch trình tour.</p>
        </div>

        <form onSubmit={submit} className="space-y-3.5">
          <div>
            <label className="text-xs font-semibold text-slate-600 block mb-1">Họ và tên *</label>
            <input required value={fullName} onChange={(e) => setFullName(e.target.value)} className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm" />
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-600 block mb-1">Email *</label>
            <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm" />
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-600 block mb-1">Số điện thoại *</label>
            <input
              required
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value.replace(/[\s.-]/g, ''))}
              pattern={PHONE_PATTERN}
              title="Số điện thoại gồm 10 chữ số, bắt đầu bằng 0 hoặc +84"
              placeholder="0912345678"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm" />
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-600 block mb-1">Địa chỉ</label>
            <input value={address} onChange={(e) => setAddress(e.target.value)} className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm" />
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-600 block mb-1">Mật khẩu (tối thiểu 6 ký tự) *</label>
            <input required minLength={6} type="password" value={password} onChange={(e) => setPassword(e.target.value)} className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm" />
          </div>
          {error && <div className="p-3 rounded-xl bg-rose-50 text-rose-700 text-xs font-medium">{error}</div>}
          <button disabled={loading} className="w-full py-3 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-bold text-sm">
            {loading ? 'Đang xử lý...' : 'Đăng ký tài khoản'}
          </button>
        </form>

        <p className="text-center text-sm text-slate-500">
          Đã có tài khoản? <Link to="/login" className="text-sky-700 font-semibold hover:underline">Đăng nhập</Link>
        </p>
      </div>
    </div>
  );
}

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await api.post('/auth/forgot-password', { email: email.trim() });
      setSent(true);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-md mx-auto px-4 py-14">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-lg p-7 space-y-5">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">Quên mật khẩu</h1>
          <p className="text-sm text-slate-500 mt-1">Nhập email đã đăng ký, chúng tôi sẽ gửi đường dẫn đặt lại mật khẩu (hiệu lực 30 phút).</p>
        </div>
        {sent ? (
          <div className="p-4 rounded-xl bg-emerald-50 text-emerald-800 text-sm">
            Nếu email <b>{email}</b> tồn tại trong hệ thống, đường dẫn đặt lại mật khẩu đã được gửi. Vui lòng kiểm tra hộp thư.
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-4">
            <div>
              <label className="text-xs font-semibold text-slate-600 block mb-1">Email</label>
              <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm" />
            </div>
            {error && <div className="p-3 rounded-xl bg-rose-50 text-rose-700 text-xs font-medium">{error}</div>}
            <button disabled={loading} className="w-full py-3 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white font-bold text-sm">
              {loading ? 'Đang gửi...' : 'Gửi đường dẫn đặt lại'}
            </button>
          </form>
        )}
        <p className="text-center text-sm text-slate-500">
          <Link to="/login" className="text-sky-700 font-semibold hover:underline">Quay lại đăng nhập</Link>
        </p>
      </div>
    </div>
  );
}

export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const token = params.get('token') || '';
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const [loading, setLoading] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (password !== confirm) {
      setError('Mật khẩu nhập lại không khớp.');
      return;
    }
    setLoading(true);
    try {
      await api.post('/auth/reset-password', { token, newPassword: password });
      setDone(true);
      setTimeout(() => navigate('/login', { replace: true }), 2500);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-md mx-auto px-4 py-14">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-lg p-7 space-y-5">
        <h1 className="text-2xl font-extrabold text-slate-900">Đặt lại mật khẩu</h1>
        {!token ? (
          <div className="p-4 rounded-xl bg-rose-50 text-rose-700 text-sm">
            Đường dẫn không hợp lệ. Vui lòng <Link to="/forgot-password" className="font-semibold underline">yêu cầu lại</Link>.
          </div>
        ) : done ? (
          <div className="p-4 rounded-xl bg-emerald-50 text-emerald-800 text-sm">Đổi mật khẩu thành công! Đang chuyển tới trang đăng nhập...</div>
        ) : (
          <form onSubmit={submit} className="space-y-4">
            <div>
              <label className="text-xs font-semibold text-slate-600 block mb-1">Mật khẩu mới (tối thiểu 6 ký tự)</label>
              <input required minLength={6} type="password" value={password} onChange={(e) => setPassword(e.target.value)} className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm" />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600 block mb-1">Nhập lại mật khẩu mới</label>
              <input required minLength={6} type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm" />
            </div>
            {error && <div className="p-3 rounded-xl bg-rose-50 text-rose-700 text-xs font-medium">{error}</div>}
            <button disabled={loading} className="w-full py-3 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white font-bold text-sm">
              {loading ? 'Đang xử lý...' : 'Đặt lại mật khẩu'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
