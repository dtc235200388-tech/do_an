import { useEffect, useState } from 'react';
import { Pencil, Plus, Search, Shield, Trash2, X } from 'lucide-react';
import { api, formatDate, formatVnd, getErrorMessage, toDateInput, todayInput } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import type { Promotion, User } from '../../types';

type Notice = { type: 'success' | 'error'; text: string } | null;

function NoticeBar({ notice, onClose }: { notice: Notice; onClose: () => void }) {
  if (!notice) return null;
  return (
    <div className={`p-3.5 rounded-xl border text-sm font-medium flex justify-between gap-3 ${
      notice.type === 'success' ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-rose-50 border-rose-200 text-rose-700'
    }`}>
      <span>{notice.text}</span>
      <button onClick={onClose} aria-label="Đóng"><X className="w-4 h-4" /></button>
    </div>
  );
}

const emptyPromo = () => ({
  code: '',
  name: '',
  description: '',
  discountType: 'PERCENT' as 'PERCENT' | 'FIXED',
  discountValue: 10,
  maxDiscountAmount: 500000 as number | '',
  minOrderAmount: 2000000,
  startDate: todayInput(),
  endDate: todayInput(60),
  usageLimit: 100,
  isActive: true,
});

const inputCls = 'w-full px-3 py-2 rounded-xl border border-slate-300 text-sm';
const labelCls = 'text-xs font-semibold text-slate-600 block mb-1';

function promoState(p: Promotion): { label: string; cls: string } {
  const today = todayInput();
  if (!p.isActive) return { label: 'Ngừng áp dụng', cls: 'bg-slate-200 text-slate-600' };
  if (toDateInput(p.endDate) < today) return { label: 'Hết hạn', cls: 'bg-rose-100 text-rose-700' };
  if (toDateInput(p.startDate) > today) return { label: 'Chưa bắt đầu', cls: 'bg-sky-100 text-sky-700' };
  if (p.usedCount >= p.usageLimit) return { label: 'Hết lượt', cls: 'bg-amber-100 text-amber-800' };
  return { label: 'Đang áp dụng', cls: 'bg-emerald-100 text-emerald-800' };
}

export function AdminPromotionsPage() {
  const [promos, setPromos] = useState<Promotion[]>([]);
  const [notice, setNotice] = useState<Notice>(null);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState(emptyPromo);
  const [saving, setSaving] = useState(false);

  const load = async () => {
    try {
      const res = await api.get<Promotion[]>('/promotions');
      setPromos(res.data);
    } catch (err) {
      setNotice({ type: 'error', text: getErrorMessage(err) });
    }
  };

  useEffect(() => {
    load();
  }, []);

  const toPayload = (f: ReturnType<typeof emptyPromo>) => ({
    ...f,
    code: f.code.trim().toUpperCase(),
    name: f.name.trim(),
    description: f.description.trim() || null,
    maxDiscountAmount: f.discountType === 'PERCENT' && f.maxDiscountAmount !== '' ? Number(f.maxDiscountAmount) : null,
  });

  const savePromo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.endDate < form.startDate) {
      setNotice({ type: 'error', text: 'Ngày kết thúc phải sau hoặc bằng ngày bắt đầu.' });
      return;
    }
    setSaving(true);
    try {
      if (editingId) {
        await api.put(`/promotions/${editingId}`, toPayload(form));
        setNotice({ type: 'success', text: `Đã cập nhật mã ${form.code}.` });
      } else {
        await api.post('/promotions', toPayload(form));
        setNotice({ type: 'success', text: `Đã tạo mã khuyến mãi ${form.code}.` });
      }
      setEditingId(null);
      setForm(emptyPromo());
      load();
    } catch (err) {
      setNotice({ type: 'error', text: getErrorMessage(err) });
    } finally {
      setSaving(false);
    }
  };

  const startEdit = (p: Promotion) => {
    setEditingId(p.id);
    setForm({
      code: p.code,
      name: p.name,
      description: p.description || '',
      discountType: p.discountType,
      discountValue: p.discountValue,
      maxDiscountAmount: p.maxDiscountAmount ?? '',
      minOrderAmount: p.minOrderAmount,
      startDate: toDateInput(p.startDate),
      endDate: toDateInput(p.endDate),
      usageLimit: p.usageLimit,
      isActive: p.isActive,
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const toggleActive = async (p: Promotion) => {
    try {
      await api.put(`/promotions/${p.id}`, {
        code: p.code,
        name: p.name,
        description: p.description,
        discountType: p.discountType,
        discountValue: p.discountValue,
        maxDiscountAmount: p.maxDiscountAmount,
        minOrderAmount: p.minOrderAmount,
        startDate: toDateInput(p.startDate),
        endDate: toDateInput(p.endDate),
        usageLimit: p.usageLimit,
        isActive: !p.isActive,
      });
      setNotice({ type: 'success', text: `${p.isActive ? 'Đã ngừng' : 'Đã bật lại'} mã ${p.code}.` });
      load();
    } catch (err) {
      setNotice({ type: 'error', text: getErrorMessage(err) });
    }
  };

  const deletePromo = async (p: Promotion) => {
    if (!window.confirm(`Xóa mã ${p.code}?\nNếu mã đã được dùng trong đơn đặt tour, hệ thống sẽ chuyển sang Ngừng áp dụng thay vì xóa.`)) return;
    try {
      const res = await api.delete<{ message?: string }>(`/promotions/${p.id}`);
      setNotice({ type: 'success', text: res.data?.message || 'Đã xóa mã khuyến mãi.' });
      if (editingId === p.id) {
        setEditingId(null);
        setForm(emptyPromo());
      }
      load();
    } catch (err) {
      setNotice({ type: 'error', text: getErrorMessage(err) });
    }
  };

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-extrabold text-slate-900">Quản lý Khuyến mãi</h1>
      <NoticeBar notice={notice} onClose={() => setNotice(null)} />

      <form onSubmit={savePromo} className={`bg-white rounded-2xl border p-5 grid grid-cols-1 md:grid-cols-4 gap-3 ${editingId ? 'border-sky-300' : 'border-slate-200'}`}>
        <div className="md:col-span-4 font-bold text-slate-900 text-sm">{editingId ? `Sửa mã ${form.code}` : 'Tạo mã khuyến mãi mới'}</div>
        <div>
          <label className={labelCls}>Mã *</label>
          <input
            required
            maxLength={40}
            pattern="[A-Za-z0-9_\-]+"
            title="Chỉ gồm chữ, số, gạch ngang hoặc gạch dưới"
            placeholder="VD: TET2027"
            value={form.code}
            onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
            className={`${inputCls} font-mono uppercase`}
          />
        </div>
        <div className="md:col-span-3">
          <label className={labelCls}>Tên chương trình *</label>
          <input required maxLength={150} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputCls} />
        </div>
        <div className="md:col-span-4">
          <label className={labelCls}>Mô tả</label>
          <input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className={inputCls} />
        </div>
        <div>
          <label className={labelCls}>Loại giảm</label>
          <select value={form.discountType} onChange={(e) => setForm({ ...form, discountType: e.target.value as 'PERCENT' | 'FIXED' })} className={inputCls}>
            <option value="PERCENT">Giảm theo %</option>
            <option value="FIXED">Giảm số tiền cố định</option>
          </select>
        </div>
        <div>
          <label className={labelCls}>{form.discountType === 'PERCENT' ? 'Phần trăm giảm (1-100) *' : 'Số tiền giảm (VNĐ) *'}</label>
          <input
            type="number"
            required
            min={1}
            max={form.discountType === 'PERCENT' ? 100 : undefined}
            step={form.discountType === 'PERCENT' ? 1 : 1000}
            value={form.discountValue}
            onChange={(e) => setForm({ ...form, discountValue: Number(e.target.value) })}
            className={inputCls}
          />
        </div>
        <div>
          <label className={labelCls}>Giảm tối đa (VNĐ)</label>
          <input
            type="number"
            min={1}
            step={1000}
            disabled={form.discountType !== 'PERCENT'}
            placeholder={form.discountType === 'PERCENT' ? 'Không giới hạn' : 'Chỉ áp dụng cho %'}
            value={form.discountType === 'PERCENT' ? form.maxDiscountAmount : ''}
            onChange={(e) => setForm({ ...form, maxDiscountAmount: e.target.value === '' ? '' : Number(e.target.value) })}
            className={`${inputCls} disabled:bg-slate-100`}
          />
        </div>
        <div>
          <label className={labelCls}>Đơn tối thiểu (VNĐ)</label>
          <input type="number" required min={0} step={1000} value={form.minOrderAmount} onChange={(e) => setForm({ ...form, minOrderAmount: Number(e.target.value) })} className={inputCls} />
        </div>
        <div>
          <label className={labelCls}>Ngày bắt đầu *</label>
          <input type="date" required value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} className={inputCls} />
        </div>
        <div>
          <label className={labelCls}>Ngày kết thúc (hết ngày) *</label>
          <input type="date" required min={form.startDate} value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} className={inputCls} />
        </div>
        <div>
          <label className={labelCls}>Số lượt dùng tối đa *</label>
          <input type="number" required min={1} value={form.usageLimit} onChange={(e) => setForm({ ...form, usageLimit: Number(e.target.value) })} className={inputCls} />
        </div>
        <label className="inline-flex items-center gap-2 text-sm text-slate-700 self-end pb-2">
          <input type="checkbox" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} />
          Đang áp dụng
        </label>
        <div className="md:col-span-4 flex justify-end gap-2">
          {editingId && (
            <button type="button" onClick={() => { setEditingId(null); setForm(emptyPromo()); }} className="px-4 py-2 rounded-xl bg-slate-100 text-sm font-medium">
              Hủy sửa
            </button>
          )}
          <button type="submit" disabled={saving} className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5">
            {editingId ? <Pencil className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
            {saving ? 'Đang lưu...' : editingId ? 'Lưu thay đổi' : 'Thêm khuyến mãi'}
          </button>
        </div>
      </form>

      <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 text-xs text-slate-500 uppercase">
            <tr>
              <th className="px-4 py-3">Mã</th>
              <th className="px-4 py-3">Chương trình</th>
              <th className="px-4 py-3">Mức giảm</th>
              <th className="px-4 py-3">Hiệu lực</th>
              <th className="px-4 py-3">Lượt dùng</th>
              <th className="px-4 py-3">Trạng thái</th>
              <th className="px-4 py-3 text-right">Thao tác</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {promos.map((p) => {
              const st = promoState(p);
              return (
                <tr key={p.id} className={editingId === p.id ? 'bg-sky-50/60' : ''}>
                  <td className="px-4 py-3 font-mono font-bold text-amber-700">{p.code}</td>
                  <td className="px-4 py-3">
                    <div className="font-medium text-slate-900">{p.name}</div>
                    <div className="text-xs text-slate-500">Đơn từ {formatVnd(p.minOrderAmount)}</div>
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    {p.discountType === 'PERCENT' ? `${p.discountValue}%` : formatVnd(p.discountValue)}
                    {p.discountType === 'PERCENT' && p.maxDiscountAmount ? (
                      <div className="text-xs text-slate-500">tối đa {formatVnd(p.maxDiscountAmount)}</div>
                    ) : null}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-500 whitespace-nowrap">{formatDate(p.startDate)} – {formatDate(p.endDate)}</td>
                  <td className="px-4 py-3">{p.usedCount}/{p.usageLimit}</td>
                  <td className="px-4 py-3"><span className={`px-2 py-0.5 rounded-full text-xs font-semibold whitespace-nowrap ${st.cls}`}>{st.label}</span></td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    <button onClick={() => toggleActive(p)} className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold mr-1">
                      {p.isActive ? 'Ngừng' : 'Bật lại'}
                    </button>
                    <button onClick={() => startEdit(p)} className="text-slate-600 p-1.5 hover:bg-slate-100 rounded-lg" title="Sửa">
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button onClick={() => deletePromo(p)} className="text-rose-600 p-1.5 hover:bg-rose-50 rounded-lg" title="Xóa">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function AdminUsersPage() {
  const { user: me } = useAuth();
  const [users, setUsers] = useState<User[]>([]);
  const [keyword, setKeyword] = useState('');
  const [debouncedKeyword, setDebouncedKeyword] = useState('');
  const [notice, setNotice] = useState<Notice>(null);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedKeyword(keyword.trim()), 350);
    return () => clearTimeout(t);
  }, [keyword]);

  const load = async (kw: string) => {
    try {
      const res = await api.get<User[]>('/auth/users', { params: { keyword: kw || undefined } });
      setUsers(res.data);
    } catch (err) {
      setNotice({ type: 'error', text: getErrorMessage(err) });
    }
  };

  useEffect(() => {
    load(debouncedKeyword);
  }, [debouncedKeyword]);

  const updateUser = async (u: User, role: 'CUSTOMER' | 'ADMIN', isActive: boolean) => {
    const action = role !== u.role ? `đổi vai trò ${u.email} sang ${role}` : `${isActive ? 'mở khóa' : 'khóa'} tài khoản ${u.email}`;
    if (!window.confirm(`Xác nhận ${action}?`)) return;
    try {
      await api.put(`/auth/users/${u.id}`, { role, isActive });
      setNotice({ type: 'success', text: `Đã ${action}.` });
      load(debouncedKeyword);
    } catch (err) {
      setNotice({ type: 'error', text: getErrorMessage(err) });
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900">Quản lý Khách hàng &amp; Phân quyền</h1>
        <p className="text-sm text-slate-500">Tổng số {users.length} tài khoản</p>
      </div>

      <div className="relative max-w-md">
        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
        <input
          value={keyword}
          onChange={(e) => setKeyword(e.target.value)}
          placeholder="Tìm họ tên, email, số điện thoại..."
          className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 bg-white text-sm"
        />
      </div>

      <NoticeBar notice={notice} onClose={() => setNotice(null)} />

      <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 text-xs text-slate-500 uppercase">
            <tr>
              <th className="px-4 py-3">Họ tên / Email</th>
              <th className="px-4 py-3">SĐT / Địa chỉ</th>
              <th className="px-4 py-3">Vai trò</th>
              <th className="px-4 py-3">Trạng thái</th>
              <th className="px-4 py-3 text-right">Phân quyền</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {users.map((u) => {
              const isMe = u.id === me?.id;
              return (
                <tr key={u.id}>
                  <td className="px-4 py-3">
                    <div className="font-semibold text-slate-900">{u.fullName}{isMe && <span className="ml-1.5 text-xs text-sky-600">(bạn)</span>}</div>
                    <div className="text-xs text-slate-500">{u.email}</div>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600">
                    <div>{u.phone}</div>
                    <div>{u.address || '—'}</div>
                  </td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${u.role === 'ADMIN' ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-700'}`}>
                      {u.role === 'ADMIN' ? 'Quản trị' : 'Khách hàng'}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <span className={`text-xs font-semibold ${u.isActive ? 'text-emerald-700' : 'text-rose-600'}`}>
                      {u.isActive ? 'Hoạt động' : 'Đã khóa'}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                    {isMe ? (
                      <span className="text-xs text-slate-400">Không thể tự đổi quyền / khóa</span>
                    ) : (
                      <>
                        <button
                          onClick={() => updateUser(u, u.role === 'ADMIN' ? 'CUSTOMER' : 'ADMIN', u.isActive)}
                          className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold inline-flex items-center gap-1"
                        >
                          <Shield className="w-3.5 h-3.5" /> Đổi sang {u.role === 'ADMIN' ? 'Khách hàng' : 'Quản trị'}
                        </button>
                        <button
                          onClick={() => updateUser(u, u.role, !u.isActive)}
                          className={`px-2.5 py-1 rounded-lg text-xs font-semibold ${u.isActive ? 'bg-rose-50 text-rose-700' : 'bg-emerald-50 text-emerald-700'}`}
                        >
                          {u.isActive ? 'Khóa' : 'Mở khóa'}
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
