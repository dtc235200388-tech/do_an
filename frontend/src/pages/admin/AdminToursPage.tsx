import { useEffect, useState } from 'react';
import { Calendar, Check, FileText, Image as ImageIcon, Pencil, Plus, Star, Trash2, X } from 'lucide-react';
import { api, formatDate, formatVnd, getErrorMessage, resolveAssetUrl, toDateInput, todayInput } from '../../api/client';
import type { Departure, Destination, TourDetail, TourImage, TourListItem } from '../../types';

type Notice = { type: 'success' | 'error'; text: string } | null;
type ItineraryRow = { dayNumber: number; title: string; description: string };

const emptyTourForm = {
  destinationId: 0,
  code: '',
  title: '',
  durationDays: 3,
  durationNights: 2,
  basePrice: 3500000,
  departureLocation: 'Hà Nội',
  transport: 'Máy bay + Xe du lịch',
  summary: '',
  highlights: '',
  includedServices: '',
  excludedServices: '',
  policy: '',
  isFeatured: false,
  status: 'ACTIVE',
};

const DEP_STATUS_LABEL: Record<string, string> = {
  OPEN: 'Đang mở bán',
  FULL: 'Hết chỗ',
  CLOSED: 'Ngừng nhận khách',
  CANCELLED: 'Đã hủy',
};

const inputCls = 'w-full px-3 py-2 rounded-xl border border-slate-300 text-sm';
const labelCls = 'text-xs font-semibold text-slate-600 block mb-1';

export function AdminToursPage() {
  const [tours, setTours] = useState<TourListItem[]>([]);
  const [destinations, setDestinations] = useState<Destination[]>([]);
  const [notice, setNotice] = useState<Notice>(null);
  const [loading, setLoading] = useState(true);

  // Form tạo / sửa tour
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [tourForm, setTourForm] = useState(emptyTourForm);
  const [itineraries, setItineraries] = useState<ItineraryRow[]>([]);
  const [savingTour, setSavingTour] = useState(false);
  const [formError, setFormError] = useState('');

  // Panel chi tiết: lịch khởi hành hoặc ảnh
  const [panel, setPanel] = useState<{ tourId: number; kind: 'departures' | 'images' } | null>(null);
  const [departures, setDepartures] = useState<Departure[]>([]);
  const [images, setImages] = useState<TourImage[]>([]);
  const [uploadAsPrimary, setUploadAsPrimary] = useState(false);

  const [depForm, setDepForm] = useState({
    departureDate: todayInput(10),
    returnDate: todayInput(12),
    price: 3500000,
    maxSeats: 20,
  });
  const [editingDep, setEditingDep] = useState<{ id: number; price: number; maxSeats: number; status: string; departureDate: string; returnDate: string } | null>(null);

  const ok = (text: string) => setNotice({ type: 'success', text });
  const fail = (err: unknown) => setNotice({ type: 'error', text: getErrorMessage(err) });

  const loadAll = async () => {
    try {
      const [tRes, dRes] = await Promise.all([
        api.get<TourListItem[]>('/tours', { params: { includeInactive: true } }),
        api.get<Destination[]>('/destinations', { params: { includeInactive: true } }),
      ]);
      setTours(tRes.data);
      setDestinations(dRes.data);
    } catch (err) {
      fail(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const panelTour = panel ? tours.find((t) => t.id === panel.tourId) : undefined;

  // ---------- Tour form ----------
  const openCreate = () => {
    setEditingId(null);
    setTourForm({ ...emptyTourForm, destinationId: destinations.find((d) => d.isActive)?.id ?? destinations[0]?.id ?? 0 });
    setItineraries([
      { dayNumber: 1, title: 'Ngày 1: ', description: '' },
    ]);
    setFormError('');
    setFormOpen(true);
  };

  const openEdit = async (id: number) => {
    setFormError('');
    try {
      const res = await api.get<TourDetail>(`/tours/${id}`, { params: { includeInactive: true } });
      const t = res.data;
      setEditingId(id);
      setTourForm({
        destinationId: t.destinationId,
        code: t.code,
        title: t.title,
        durationDays: t.durationDays,
        durationNights: t.durationNights,
        basePrice: t.basePrice,
        departureLocation: t.departureLocation || '',
        transport: t.transport || '',
        summary: t.summary || '',
        highlights: t.highlights || '',
        includedServices: t.includedServices || '',
        excludedServices: t.excludedServices || '',
        policy: t.policy || '',
        isFeatured: t.isFeatured,
        status: t.status || 'ACTIVE',
      });
      setItineraries(
        [...t.itineraries]
          .sort((a, b) => a.dayNumber - b.dayNumber)
          .map((i) => ({ dayNumber: i.dayNumber, title: i.title, description: i.description })),
      );
      setFormOpen(true);
    } catch (err) {
      fail(err);
    }
  };

  const updateItinerary = (idx: number, patch: Partial<ItineraryRow>) =>
    setItineraries((rows) => rows.map((r, i) => (i === idx ? { ...r, ...patch } : r)));

  const addItineraryRow = () =>
    setItineraries((rows) => {
      const next = rows.length ? Math.max(...rows.map((r) => r.dayNumber)) + 1 : 1;
      return [...rows, { dayNumber: next, title: `Ngày ${next}: `, description: '' }];
    });

  const handleSaveTour = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (tourForm.durationNights > tourForm.durationDays) {
      setFormError('Số đêm không được lớn hơn số ngày.');
      return;
    }
    const days = itineraries.map((r) => r.dayNumber);
    if (new Set(days).size !== days.length) {
      setFormError('Lịch trình có ngày bị trùng số thứ tự.');
      return;
    }
    if (days.some((d) => d < 1 || d > tourForm.durationDays)) {
      setFormError(`Số thứ tự ngày trong lịch trình phải nằm trong khoảng 1 - ${tourForm.durationDays}.`);
      return;
    }
    setSavingTour(true);
    try {
      const payload = {
        ...tourForm,
        code: tourForm.code.trim().toUpperCase(),
        title: tourForm.title.trim(),
        itineraries: itineraries
          .filter((r) => r.title.trim())
          .map((r) => ({ dayNumber: r.dayNumber, title: r.title.trim(), description: r.description.trim() || r.title.trim() })),
      };
      if (editingId) {
        await api.put(`/tours/${editingId}`, payload);
        ok('Đã cập nhật tour.');
      } else {
        await api.post('/tours', payload);
        ok('Đã tạo tour mới. Hãy thêm ảnh và lịch khởi hành cho tour.');
      }
      setFormOpen(false);
      loadAll();
    } catch (err) {
      setFormError(getErrorMessage(err));
    } finally {
      setSavingTour(false);
    }
  };

  const handleDeleteTour = async (t: TourListItem) => {
    if (!window.confirm(`Xóa tour "${t.title}"?\nNếu tour đã có đơn đặt, hệ thống sẽ chuyển tour sang Ngừng hoạt động thay vì xóa.`)) return;
    try {
      await api.delete(`/tours/${t.id}`);
      ok('Đã xóa tour (hoặc chuyển sang Ngừng hoạt động nếu đã có đơn đặt).');
      if (panel?.tourId === t.id) setPanel(null);
      loadAll();
    } catch (err) {
      fail(err);
    }
  };

  // ---------- Departures ----------
  const loadDepartures = async (tourId: number) => {
    const res = await api.get<Departure[]>('/departures', { params: { tourId } });
    setDepartures([...res.data].sort((a, b) => a.departureDate.localeCompare(b.departureDate)));
  };

  const openDepartures = async (t: TourListItem) => {
    setPanel({ tourId: t.id, kind: 'departures' });
    setEditingDep(null);
    setDepForm((f) => ({ ...f, price: t.basePrice, returnDate: todayInput(10 + Math.max(0, t.durationDays - 1)) }));
    try {
      await loadDepartures(t.id);
    } catch (err) {
      fail(err);
    }
  };

  const handleCreateDeparture = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!panel) return;
    if (depForm.returnDate < depForm.departureDate) {
      setNotice({ type: 'error', text: 'Ngày về phải sau hoặc bằng ngày đi.' });
      return;
    }
    try {
      await api.post('/departures', { ...depForm, tourId: panel.tourId, status: 'OPEN' });
      ok('Đã thêm lịch khởi hành mới.');
      loadDepartures(panel.tourId);
      loadAll();
    } catch (err) {
      fail(err);
    }
  };

  const handleSaveDeparture = async () => {
    if (!panel || !editingDep) return;
    try {
      await api.put(`/departures/${editingDep.id}`, {
        tourId: panel.tourId,
        departureDate: editingDep.departureDate,
        returnDate: editingDep.returnDate,
        price: editingDep.price,
        maxSeats: editingDep.maxSeats,
        status: editingDep.status,
      });
      ok('Đã cập nhật lịch khởi hành.');
      setEditingDep(null);
      loadDepartures(panel.tourId);
      loadAll();
    } catch (err) {
      fail(err);
    }
  };

  const handleDeleteDeparture = async (d: Departure) => {
    if (!panel || !window.confirm(`Xóa lịch khởi hành ngày ${formatDate(d.departureDate)}?`)) return;
    try {
      await api.delete(`/departures/${d.id}`);
      ok('Đã xóa lịch khởi hành.');
      loadDepartures(panel.tourId);
      loadAll();
    } catch (err) {
      fail(err);
    }
  };

  // ---------- Images & PDF ----------
  const loadImages = async (tourId: number) => {
    const res = await api.get<TourDetail>(`/tours/${tourId}`, { params: { includeInactive: true } });
    setImages([...res.data.images].sort((a, b) => a.sortOrder - b.sortOrder));
  };

  const openImages = async (t: TourListItem) => {
    setPanel({ tourId: t.id, kind: 'images' });
    setUploadAsPrimary(false);
    try {
      await loadImages(t.id);
    } catch (err) {
      fail(err);
    }
  };

  const handleUploadImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // cho phép chọn lại cùng một file
    if (!file || !panel) return;
    const fd = new FormData();
    fd.append('file', file);
    fd.append('isPrimary', String(uploadAsPrimary || images.length === 0));
    try {
      await api.post(`/tours/${panel.tourId}/images`, fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      ok('Đã tải lên ảnh tour.');
      loadImages(panel.tourId);
      loadAll();
    } catch (err) {
      fail(err);
    }
  };

  const handleSetPrimary = async (imageId: number) => {
    if (!panel) return;
    try {
      await api.put(`/tours/${panel.tourId}/images/${imageId}/primary`);
      ok('Đã đặt ảnh đại diện.');
      loadImages(panel.tourId);
      loadAll();
    } catch (err) {
      fail(err);
    }
  };

  const handleDeleteImage = async (imageId: number) => {
    if (!panel || !window.confirm('Xóa ảnh này?')) return;
    try {
      await api.delete(`/tours/${panel.tourId}/images/${imageId}`);
      ok('Đã xóa ảnh.');
      loadImages(panel.tourId);
      loadAll();
    } catch (err) {
      fail(err);
    }
  };

  const handleUploadPdf = async (tourId: number, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const fd = new FormData();
    fd.append('file', file);
    try {
      await api.post(`/tours/${tourId}/itinerary-pdf`, fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      ok('Đã tải lên file lịch trình PDF.');
      loadAll();
    } catch (err) {
      fail(err);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">Quản lý Tour, Ảnh, File PDF &amp; Lịch khởi hành</h1>
          <p className="text-sm text-slate-500">Tổng số {tours.length} tour trong hệ thống</p>
        </div>
        <button
          onClick={openCreate}
          disabled={destinations.length === 0}
          className="px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center gap-1.5"
        >
          <Plus className="w-4 h-4" /> Thêm tour mới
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

      {/* Tours Table */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 text-xs text-slate-500 uppercase">
            <tr>
              <th className="px-4 py-3">Tour</th>
              <th className="px-4 py-3">Điểm đến</th>
              <th className="px-4 py-3">Giá từ</th>
              <th className="px-4 py-3">Chỗ trống</th>
              <th className="px-4 py-3">Trạng thái</th>
              <th className="px-4 py-3">PDF</th>
              <th className="px-4 py-3 text-right">Thao tác</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading && (
              <tr><td colSpan={7} className="px-4 py-8 text-center text-slate-400">Đang tải...</td></tr>
            )}
            {tours.map((t) => (
              <tr key={t.id} className={panel?.tourId === t.id ? 'bg-sky-50/60' : 'hover:bg-slate-50'}>
                <td className="px-4 py-3">
                  <div className="font-bold text-slate-900 flex items-center gap-1">
                    {t.isFeatured && <Star className="w-3.5 h-3.5 text-amber-400 fill-amber-400 shrink-0" />}
                    {t.title}
                  </div>
                  <div className="text-xs text-slate-500">{t.code} • {t.durationDays}N{t.durationNights}Đ</div>
                </td>
                <td className="px-4 py-3 text-slate-600">{t.destinationName}</td>
                <td className="px-4 py-3 font-semibold text-sky-700 whitespace-nowrap">{formatVnd(t.basePrice)}</td>
                <td className="px-4 py-3 font-medium whitespace-nowrap">{t.totalAvailableSeats} chỗ</td>
                <td className="px-4 py-3">
                  <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${
                    t.status === 'ACTIVE' ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'
                  }`}>
                    {t.status === 'ACTIVE' ? 'Hoạt động' : 'Ngừng'}
                  </span>
                </td>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2">
                    <label className="cursor-pointer px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-medium inline-flex items-center gap-1">
                      <FileText className="w-3.5 h-3.5" /> Tải lên
                      <input type="file" accept="application/pdf,.pdf" className="hidden" onChange={(e) => handleUploadPdf(t.id, e)} />
                    </label>
                    {t.itineraryPdfUrl && (
                      <a href={resolveAssetUrl(t.itineraryPdfUrl)} target="_blank" rel="noreferrer" className="text-xs text-sky-600 underline">Xem</a>
                    )}
                  </div>
                </td>
                <td className="px-4 py-3 text-right whitespace-nowrap space-x-1">
                  <button onClick={() => openDepartures(t)} className="px-2.5 py-1 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-700 text-xs font-semibold inline-flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5" /> Lịch đi
                  </button>
                  <button onClick={() => openImages(t)} className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold inline-flex items-center gap-1">
                    <ImageIcon className="w-3.5 h-3.5" /> Ảnh
                  </button>
                  <button onClick={() => openEdit(t.id)} className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100" title="Sửa tour">
                    <Pencil className="w-4 h-4 inline" />
                  </button>
                  <button onClick={() => handleDeleteTour(t)} className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50" title="Xóa / Ngừng hoạt động">
                    <Trash2 className="w-4 h-4 inline" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Departures panel */}
      {panel?.kind === 'departures' && (
        <div className="bg-white rounded-2xl border border-sky-200 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-bold text-slate-900">
              Lịch khởi hành: {panelTour?.title} ({departures.length} lịch)
            </h2>
            <button onClick={() => setPanel(null)} className="p-1.5 rounded-lg hover:bg-slate-100" aria-label="Đóng"><X className="w-4 h-4" /></button>
          </div>

          <form onSubmit={handleCreateDeparture} className="grid grid-cols-2 md:grid-cols-5 gap-3 items-end">
            <div>
              <label className={labelCls}>Ngày đi</label>
              <input type="date" required min={todayInput()} value={depForm.departureDate} onChange={(e) => setDepForm({ ...depForm, departureDate: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Ngày về</label>
              <input type="date" required min={depForm.departureDate} value={depForm.returnDate} onChange={(e) => setDepForm({ ...depForm, returnDate: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Giá (VNĐ)</label>
              <input type="number" min={0} step={1000} required value={depForm.price} onChange={(e) => setDepForm({ ...depForm, price: Number(e.target.value) })} className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Số chỗ</label>
              <input type="number" min={1} max={500} required value={depForm.maxSeats} onChange={(e) => setDepForm({ ...depForm, maxSeats: Number(e.target.value) })} className={inputCls} />
            </div>
            <button type="submit" className="py-2 px-4 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold">
              + Thêm lịch
            </button>
          </form>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {departures.length === 0 && <p className="text-sm text-slate-400">Tour chưa có lịch khởi hành.</p>}
            {departures.map((d) => {
              const booked = d.maxSeats - d.availableSeats;
              if (editingDep?.id === d.id) {
                return (
                  <div key={d.id} className="p-3 rounded-xl border border-sky-300 bg-sky-50/50 space-y-2 text-sm">
                    <div className="font-bold">{formatDate(d.departureDate)} → {formatDate(d.returnDate)} <span className="text-xs font-normal text-slate-500">(đã đặt {booked} chỗ)</span></div>
                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <label className={labelCls}>Giá</label>
                        <input type="number" min={0} step={1000} value={editingDep.price} onChange={(e) => setEditingDep({ ...editingDep, price: Number(e.target.value) })} className={inputCls} />
                      </div>
                      <div>
                        <label className={labelCls}>Tổng chỗ (≥ {booked})</label>
                        <input type="number" min={Math.max(1, booked)} max={500} value={editingDep.maxSeats} onChange={(e) => setEditingDep({ ...editingDep, maxSeats: Number(e.target.value) })} className={inputCls} />
                      </div>
                      <div>
                        <label className={labelCls}>Trạng thái</label>
                        <select value={editingDep.status} onChange={(e) => setEditingDep({ ...editingDep, status: e.target.value })} className={inputCls}>
                          <option value="OPEN">Mở bán</option>
                          <option value="CLOSED">Ngừng nhận khách</option>
                          <option value="CANCELLED" disabled={booked > 0}>Hủy lịch{booked > 0 ? ' (đã có khách)' : ''}</option>
                        </select>
                      </div>
                    </div>
                    <div className="flex justify-end gap-2">
                      <button onClick={() => setEditingDep(null)} className="px-3 py-1.5 rounded-lg bg-slate-100 text-xs font-medium">Hủy</button>
                      <button onClick={handleSaveDeparture} className="px-3 py-1.5 rounded-lg bg-sky-600 text-white text-xs font-semibold inline-flex items-center gap-1"><Check className="w-3.5 h-3.5" /> Lưu</button>
                    </div>
                  </div>
                );
              }
              return (
                <div key={d.id} className="p-3 rounded-xl border border-slate-200 flex items-center justify-between text-sm">
                  <div>
                    <div className="font-bold">{formatDate(d.departureDate)} → {formatDate(d.returnDate)}</div>
                    <div className="text-xs text-slate-500">
                      {formatVnd(d.price)} • Còn <strong>{d.availableSeats}/{d.maxSeats}</strong> chỗ •{' '}
                      <span className={d.status === 'OPEN' ? 'text-emerald-700' : 'text-rose-600'}>{DEP_STATUS_LABEL[d.status] || d.status}</span>
                    </div>
                  </div>
                  <div className="flex gap-1">
                    <button
                      onClick={() => setEditingDep({
                        id: d.id,
                        price: d.price,
                        maxSeats: d.maxSeats,
                        status: d.status === 'FULL' ? 'OPEN' : d.status,
                        departureDate: toDateInput(d.departureDate),
                        returnDate: toDateInput(d.returnDate),
                      })}
                      className="text-slate-600 hover:bg-slate-100 p-1.5 rounded-lg"
                      title="Sửa lịch"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button onClick={() => handleDeleteDeparture(d)} className="text-rose-600 hover:bg-rose-50 p-1.5 rounded-lg" title="Xóa lịch">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Images panel */}
      {panel?.kind === 'images' && (
        <div className="bg-white rounded-2xl border border-sky-200 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-bold text-slate-900">Ảnh tour: {panelTour?.title} ({images.length} ảnh)</h2>
            <button onClick={() => setPanel(null)} className="p-1.5 rounded-lg hover:bg-slate-100" aria-label="Đóng"><X className="w-4 h-4" /></button>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <label className="cursor-pointer px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold inline-flex items-center gap-1.5">
              <ImageIcon className="w-4 h-4" /> Tải ảnh lên (JPG, PNG, WEBP)
              <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={handleUploadImage} />
            </label>
            <label className="inline-flex items-center gap-2 text-sm text-slate-600">
              <input type="checkbox" checked={uploadAsPrimary} onChange={(e) => setUploadAsPrimary(e.target.checked)} />
              Đặt làm ảnh đại diện
            </label>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
            {images.length === 0 && <p className="text-sm text-slate-400 col-span-full">Tour chưa có ảnh.</p>}
            {images.map((img) => (
              <div key={img.id} className={`rounded-xl overflow-hidden border-2 ${img.isPrimary ? 'border-amber-400' : 'border-slate-200'}`}>
                <img src={resolveAssetUrl(img.imageUrl)} alt={img.caption || ''} className="w-full h-28 object-cover bg-slate-100" />
                <div className="p-2 flex items-center justify-between text-xs">
                  {img.isPrimary ? (
                    <span className="font-semibold text-amber-700 inline-flex items-center gap-1"><Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" /> Đại diện</span>
                  ) : (
                    <button onClick={() => handleSetPrimary(img.id)} className="text-sky-700 font-semibold hover:underline">Đặt đại diện</button>
                  )}
                  <button onClick={() => handleDeleteImage(img.id)} className="text-rose-600 hover:bg-rose-50 p-1 rounded" title="Xóa ảnh">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Create / Edit tour modal */}
      {formOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-start justify-center overflow-y-auto p-4">
          <form onSubmit={handleSaveTour} className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl my-8 p-6 space-y-5">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">{editingId ? 'Sửa tour' : 'Thêm tour mới'}</h2>
              <button type="button" onClick={() => setFormOpen(false)} className="p-1.5 rounded-lg hover:bg-slate-100" aria-label="Đóng"><X className="w-5 h-5" /></button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className={labelCls}>Mã tour *</label>
                <input required maxLength={40} value={tourForm.code} onChange={(e) => setTourForm({ ...tourForm, code: e.target.value })} placeholder="VD: TOUR-QN01" className={inputCls} />
              </div>
              <div className="md:col-span-2">
                <label className={labelCls}>Tên tour *</label>
                <input required maxLength={255} value={tourForm.title} onChange={(e) => setTourForm({ ...tourForm, title: e.target.value })} placeholder="VD: Quy Nhơn - Kỳ Co - Eo Gió 3N2Đ" className={inputCls} />
              </div>
              <div>
                <label className={labelCls}>Điểm đến *</label>
                <select required value={tourForm.destinationId} onChange={(e) => setTourForm({ ...tourForm, destinationId: Number(e.target.value) })} className={inputCls}>
                  {destinations.map((d) => <option key={d.id} value={d.id}>{d.name}{d.isActive ? '' : ' (ngừng)'}</option>)}
                </select>
              </div>
              <div>
                <label className={labelCls}>Giá cơ bản (VNĐ) *</label>
                <input type="number" min={0} step={1000} required value={tourForm.basePrice} onChange={(e) => setTourForm({ ...tourForm, basePrice: Number(e.target.value) })} className={inputCls} />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className={labelCls}>Số ngày</label>
                  <input type="number" min={1} max={60} required value={tourForm.durationDays} onChange={(e) => setTourForm({ ...tourForm, durationDays: Number(e.target.value) })} className={inputCls} />
                </div>
                <div>
                  <label className={labelCls}>Số đêm</label>
                  <input type="number" min={0} max={tourForm.durationDays} required value={tourForm.durationNights} onChange={(e) => setTourForm({ ...tourForm, durationNights: Number(e.target.value) })} className={inputCls} />
                </div>
              </div>
              <div>
                <label className={labelCls}>Nơi khởi hành</label>
                <input maxLength={120} value={tourForm.departureLocation} onChange={(e) => setTourForm({ ...tourForm, departureLocation: e.target.value })} className={inputCls} />
              </div>
              <div>
                <label className={labelCls}>Phương tiện</label>
                <input maxLength={120} value={tourForm.transport} onChange={(e) => setTourForm({ ...tourForm, transport: e.target.value })} className={inputCls} />
              </div>
              <div className="flex items-end gap-4">
                <div className="flex-1">
                  <label className={labelCls}>Trạng thái</label>
                  <select value={tourForm.status} onChange={(e) => setTourForm({ ...tourForm, status: e.target.value })} className={inputCls}>
                    <option value="ACTIVE">Hoạt động</option>
                    <option value="INACTIVE">Ngừng hoạt động</option>
                  </select>
                </div>
                <label className="inline-flex items-center gap-2 text-sm text-slate-700 pb-2">
                  <input type="checkbox" checked={tourForm.isFeatured} onChange={(e) => setTourForm({ ...tourForm, isFeatured: e.target.checked })} />
                  Nổi bật
                </label>
              </div>
              <div className="md:col-span-3">
                <label className={labelCls}>Mô tả ngắn</label>
                <textarea rows={2} value={tourForm.summary} onChange={(e) => setTourForm({ ...tourForm, summary: e.target.value })} className={inputCls} />
              </div>
              <div className="md:col-span-3">
                <label className={labelCls}>Điểm nổi bật</label>
                <textarea rows={2} value={tourForm.highlights} onChange={(e) => setTourForm({ ...tourForm, highlights: e.target.value })} className={inputCls} />
              </div>
              <div className="md:col-span-3 grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className={labelCls}>Dịch vụ bao gồm</label>
                  <textarea rows={3} value={tourForm.includedServices} onChange={(e) => setTourForm({ ...tourForm, includedServices: e.target.value })} className={inputCls} />
                </div>
                <div>
                  <label className={labelCls}>Không bao gồm</label>
                  <textarea rows={3} value={tourForm.excludedServices} onChange={(e) => setTourForm({ ...tourForm, excludedServices: e.target.value })} className={inputCls} />
                </div>
              </div>
              <div className="md:col-span-3">
                <label className={labelCls}>Chính sách tour</label>
                <textarea rows={2} value={tourForm.policy} onChange={(e) => setTourForm({ ...tourForm, policy: e.target.value })} className={inputCls} />
              </div>
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-slate-900 text-sm">Lịch trình từng ngày ({itineraries.length})</h3>
                <button type="button" onClick={addItineraryRow} className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold">+ Thêm ngày</button>
              </div>
              {itineraries.map((row, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-start">
                  <input
                    type="number"
                    min={1}
                    max={tourForm.durationDays}
                    value={row.dayNumber}
                    onChange={(e) => updateItinerary(idx, { dayNumber: Number(e.target.value) })}
                    className={`${inputCls} col-span-2 md:col-span-1`}
                    title="Ngày thứ"
                  />
                  <input
                    maxLength={255}
                    value={row.title}
                    onChange={(e) => updateItinerary(idx, { title: e.target.value })}
                    placeholder="Tiêu đề ngày"
                    className={`${inputCls} col-span-10 md:col-span-4`}
                  />
                  <textarea
                    rows={1}
                    value={row.description}
                    onChange={(e) => updateItinerary(idx, { description: e.target.value })}
                    placeholder="Mô tả hoạt động trong ngày"
                    className={`${inputCls} col-span-11 md:col-span-6`}
                  />
                  <button type="button" onClick={() => setItineraries((rows) => rows.filter((_, i) => i !== idx))} className="col-span-1 p-2 text-rose-600 hover:bg-rose-50 rounded-lg" title="Xóa ngày">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>

            {formError && <div className="p-3 rounded-xl bg-rose-50 text-rose-700 text-sm font-medium">{formError}</div>}

            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setFormOpen(false)} className="px-4 py-2 rounded-xl bg-slate-100 text-sm font-medium">Hủy</button>
              <button type="submit" disabled={savingTour} className="px-5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white text-sm font-semibold">
                {savingTour ? 'Đang lưu...' : editingId ? 'Lưu thay đổi' : 'Tạo tour'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
