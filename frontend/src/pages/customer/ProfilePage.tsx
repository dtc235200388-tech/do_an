import { useState } from 'react';
import { KeyRound, UserCircle } from 'lucide-react';
import { api, getErrorMessage, PHONE_PATTERN } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import type { User } from '../../types';

type Msg = { type: 'success' | 'error'; text: string } | null;

function Notice({ msg }: { msg: Msg }) {
  if (!msg) return null;
  return (
    <div className={`p-3 rounded-xl text-xs font-medium ${msg.type === 'success' ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>
      {msg.text}
    </div>
  );
}

export function ProfilePage() {
  const { user, setCurrentUser } = useAuth();
  const [fullName, setFullName] = useState(user?.fullName ?? '');
  const [phone, setPhone] = useState(user?.phone ?? '');
  const [address, setAddress] = useState(user?.address ?? '');
  const [profileMsg, setProfileMsg] = useState<Msg>(null);
  const [savingProfile, setSavingProfile] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwdMsg, setPwdMsg] = useState<Msg>(null);
  const [savingPwd, setSavingPwd] = useState(false);

  if (!user) return null;

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileMsg(null);
    setSavingProfile(true);
    try {
      const res = await api.put<User>('/auth/me', { fullName: fullName.trim(), phone, address: address.trim() || null });
      setCurrentUser(res.data);
      setProfileMsg({ type: 'success', text: 'Đã cập nhật thông tin cá nhân.' });
    } catch (err) {
      setProfileMsg({ type: 'error', text: getErrorMessage(err) });
    } finally {
      setSavingProfile(false);
    }
  };

  const changePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdMsg(null);
    if (newPassword !== confirmPassword) {
      setPwdMsg({ type: 'error', text: 'Mật khẩu nhập lại không khớp.' });
      return;
    }
    setSavingPwd(true);
    try {
      await api.put('/auth/me/password', { currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPwdMsg({ type: 'success', text: 'Đổi mật khẩu thành công.' });
    } catch (err) {
      setPwdMsg({ type: 'error', text: getErrorMessage(err) });
    } finally {
      setSavingPwd(false);
    }
  };

  const inputCls = 'w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm';

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-10 space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900">Tài khoản của tôi</h1>
        <p className="text-sm text-slate-500 mt-1">{user.email} · {user.role === 'ADMIN' ? 'Quản trị viên' : 'Khách hàng'}</p>
      </div>

      <div className="grid md:grid-cols-2 gap-6">
        <form onSubmit={saveProfile} className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
          <h2 className="font-bold text-slate-900 flex items-center gap-2"><UserCircle className="w-5 h-5 text-sky-600" /> Thông tin cá nhân</h2>
          <div>
            <label className="text-xs font-semibold text-slate-600 block mb-1">Họ và tên *</label>
            <input required maxLength={100} value={fullName} onChange={(e) => setFullName(e.target.value)} className={inputCls} />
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
              className={inputCls}
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-600 block mb-1">Địa chỉ</label>
            <input maxLength={255} value={address} onChange={(e) => setAddress(e.target.value)} className={inputCls} />
          </div>
          <Notice msg={profileMsg} />
          <button disabled={savingProfile} className="w-full py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white font-bold text-sm">
            {savingProfile ? 'Đang lưu...' : 'Lưu thông tin'}
          </button>
        </form>

        <form onSubmit={changePassword} className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
          <h2 className="font-bold text-slate-900 flex items-center gap-2"><KeyRound className="w-5 h-5 text-sky-600" /> Đổi mật khẩu</h2>
          <div>
            <label className="text-xs font-semibold text-slate-600 block mb-1">Mật khẩu hiện tại</label>
            <input required type="password" autoComplete="current-password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} className={inputCls} />
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-600 block mb-1">Mật khẩu mới (tối thiểu 6 ký tự)</label>
            <input required minLength={6} type="password" autoComplete="new-password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className={inputCls} />
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-600 block mb-1">Nhập lại mật khẩu mới</label>
            <input required minLength={6} type="password" autoComplete="new-password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} className={inputCls} />
          </div>
          <Notice msg={pwdMsg} />
          <button disabled={savingPwd} className="w-full py-2.5 rounded-xl bg-slate-800 hover:bg-slate-900 disabled:opacity-60 text-white font-bold text-sm">
            {savingPwd ? 'Đang xử lý...' : 'Đổi mật khẩu'}
          </button>
        </form>
      </div>
    </div>
  );
}
