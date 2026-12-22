import { useEffect, useState } from 'react';
import { Pencil, Plus, Trash2, X } from 'lucide-react';
import { api, getErrorMessage, resolveAssetUrl } from '../../api/client';
import type { Destination } from '../../types';

const REGIONS = ['Miền Bắc', 'Miền Trung', 'Miền Nam'];
const emptyForm = { name: '', region: REGIONS[0], description: '', imageUrl: '', isActive: true };
const inputCls = 'w-full px-3 py-2 rounded-xl border border-slate-300 text-sm';
const labelCls = 'text-xs font-semibold text-slate-600 block mb-1';

export function AdminDestinationsPage() {
  const [items, setItems] = useState<Destination[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);

  const load = async () => {
    try {
      const res = await api.get<Destination[]>('/destinations', { params: { includeInactive: true } });
      setItems(res.data);
    } catch (err) {
      setNotice({ type: 'error', text: getErrorMessage(err) });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const openCreate = () => {
    setEditingId(null);
    setForm(emptyForm);
    setFormOpen(true);
  };

  const openEdit = (d: Destination) => {
    setEditingId(d.id);
    setForm({ name: d.name, region: d.region, description: d.description || '', imageUrl: d.imageUrl || '', isActive: d.isActive });
    setFormOpen(true);
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        region: form.region,
        description: form.description.trim() || null,
        imageUrl: form.imageUrl.trim() || null,
        isActive: form.isActive,
      };
      if (editingId) await api.put(`/destinations/${editingId}`, payload);
      else await api.post('/destinations', payload);
      setNotice({ type: 'success', text: editingId ? 'Đã cập nhật điểm đến.' : 'Đã thêm điểm đến mới.' });
      setFormOpen(false);
      load();
    } catch (err) {
      setNotice({ type: 'error', text: getErrorMessage(err) });
    } finally {
      setSaving(false);
    }
  };

  const remove = async (d: Destination) => {
    if (!window.confirm(`Xóa điểm đến "${d.name}"?`)) return;
    try {
      await api.delete(`/destinations/${d.id}`);
      setNotice({ type: 'success', text: 'Đã xóa điểm đến.' });
      load();
    } catch (err) {
      setNotice({ type: 'error', text: getErrorMessage(err) });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">Quản lý điểm đến</h1>
          <p className="text-sm text-slate-500">{items.length} điểm đến. Điểm đến đang có tour chỉ có thể chuyển sang ngừng hoạt động, không xóa được.</p>
        </div>
        <button onClick={openCreate} className="px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold inline-flex items-center gap-1.5">
          <Plus className="w-4 h-4" /> Thêm điểm đến
        </button>
      </div>

      {notice && (
        <div className={`p-3.5 rounded-xl border text-sm font-medium flex justify-between gap-3 ${
          notice.type === 'success' ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-rose-50 border-rose-200 text-rose-700'
        }`}>
          <span>{notice.text}</span>
          <button onClick={() => setNotice(null)} aria-label="Đóng"><X className="w-4 h-4" /></button>
        </div>
      )}

      {formOpen && (
        <form onSubmit={save} className="bg-white rounded-2xl border border-sky-200 p-5 grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className={labelCls}>Tên điểm đến *</label>
            <input required maxLength={120} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputCls} />
          </div>
          <div>
            <label className={labelCls}>Vùng miền *</label>
            <select value={form.region} onChange={(e) => setForm({ ...form, region: e.target.value })} className={inputCls}>
              {REGIONS.map((r) => <option key={r} value={r}>{r}</option>)}
            </select>
          </div>
          <div className="md:col-span-2">
            <label className={labelCls}>Mô tả</label>
            <textarea rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className={inputCls} />
          </div>
          <div>
            <label className={labelCls}>Đường dẫn ảnh (VD: /uploads/images/...)</label>
            <input value={form.imageUrl} onChange={(e) => setForm({ ...form, imageUrl: e.target.value })} className={inputCls} />
          </div>
          <label className="inline-flex items-center gap-2 text-sm text-slate-700 self-end pb-2">
            <input type="checkbox" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} />
            Đang hoạt động (hiển thị cho khách)
          </label>
          <div className="md:col-span-2 flex justify-end gap-2">
            <button type="button" onClick={() => setFormOpen(false)} className="px-4 py-2 rounded-xl bg-slate-100 text-sm font-medium">Hủy</button>
            <button type="submit" disabled={saving} className="px-5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white text-sm font-semibold">
              {saving ? 'Đang lưu...' : 'Lưu'}
            </button>
          </div>
        </form>
      )}

      <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 text-xs text-slate-500 uppercase">
            <tr>
              <th className="px-4 py-3">Điểm đến</th>
              <th className="px-4 py-3">Vùng</th>
              <th className="px-4 py-3">Số tour</th>
              <th className="px-4 py-3">Trạng thái</th>
              <th className="px-4 py-3 text-right">Thao tác</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading && <tr><td colSpan={5} className="px-4 py-8 text-center text-slate-400">Đang tải...</td></tr>}
            {items.map((d) => (
              <tr key={d.id} className="hover:bg-slate-50">
                <td className="px-4 py-3">
                  <div className="flex items-center gap-3">
                    {d.imageUrl && <img src={resolveAssetUrl(d.imageUrl)} alt="" className="w-12 h-9 rounded-lg object-cover bg-slate-100" />}
                    <div>
                      <div className="font-bold text-slate-900">{d.name}</div>
                      <div className="text-xs text-slate-500 line-clamp-1 max-w-md">{d.description}</div>
                    </div>
                  </div>
                </td>
                <td className="px-4 py-3 text-slate-600">{d.region}</td>
                <td className="px-4 py-3 font-medium">{d.tourCount}</td>
                <td className="px-4 py-3">
                  <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${d.isActive ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'}`}>
                    {d.isActive ? 'Hoạt động' : 'Ngừng'}
                  </span>
                </td>
                <td className="px-4 py-3 text-right whitespace-nowrap">
                  <button onClick={() => openEdit(d)} className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100" title="Sửa"><Pencil className="w-4 h-4 inline" /></button>
                  <button
                    onClick={() => remove(d)}
                    disabled={d.tourCount > 0}
                    className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 disabled:opacity-30 disabled:cursor-not-allowed"
                    title={d.tourCount > 0 ? 'Đang có tour, không thể xóa' : 'Xóa'}
                  >
                    <Trash2 className="w-4 h-4 inline" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
