import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, Calendar, Check, FileText, Image as ImageIcon, Pencil, Plus, Star, Trash2, Upload, X } from 'lucide-react';
import { api, formatDate, formatVnd, getErrorMessage, resolveAssetUrl, toDateInput, todayInput } from '../../api/client';
import type { Departure, Destination, TourDetail, TourImage, TourListItem } from '../../types';

type Notice = { type: 'success' | 'error'; text: string } | null;
type ItineraryRow = { dayNumber: number; title: string; description: string };

type InitialDepState = {
  enabled: boolean;
  departureDate: string;
  returnDate: string;
  returnAuto: boolean;
  price: number;
  priceSynced: boolean;
  maxSeats: number;
  availableSeats: number;
  availableSynced: boolean;
  status: string;
};

type EditingDepState = {
  id: number;
  departureDate: string;
  returnDate: string;
  price: number;
  maxSeats: number;
  availableSeats: number;
  status: string;
};

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Cộng thêm số ngày vào chuỗi yyyy-MM-dd mà không bị lệch múi giờ. */
function addDaysToDateInput(dateStr: string, offsetDays: number): string {
  if (!DATE_RE.test(dateStr)) return dateStr;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d + offsetDays);
  const yy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

function isValidDateInput(dateStr: string): boolean {
  if (!DATE_RE.test(dateStr)) return false;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

function validateDepartureFields(params: {
  departureDate: string;
  returnDate: string;
  price: number;
  maxSeats: number;
  availableSeats: number;
  bookedSeats?: number;
  checkNotPast?: boolean;
}): string | null {
  const { departureDate, returnDate, price, maxSeats, availableSeats, bookedSeats = 0, checkNotPast = false } = params;
  if (!isValidDateInput(departureDate)) return 'Ngày khởi hành không hợp lệ.';
  if (!isValidDateInput(returnDate)) return 'Ngày kết thúc không hợp lệ.';
  if (checkNotPast && departureDate < todayInput()) return 'Ngày khởi hành không được ở trong quá khứ.';
  if (returnDate < departureDate) return 'Ngày kết thúc không được nhỏ hơn ngày khởi hành.';
  if (!Number.isFinite(price) || price <= 0) return 'Giá lịch khởi hành phải lớn hơn 0 VNĐ.';
  if (!Number.isInteger(maxSeats) || maxSeats < 1 || maxSeats > 500) return 'Tổng số chỗ phải là số nguyên từ 1 đến 500.';
  if (maxSeats < bookedSeats) return `Lịch đã có ${bookedSeats} chỗ được đặt, tổng số chỗ không được nhỏ hơn ${bookedSeats}.`;
  if (!Number.isInteger(availableSeats) || availableSeats < 0) return 'Số chỗ còn trống không được âm.';
  if (availableSeats > maxSeats) return `Số chỗ còn trống (${availableSeats}) không được lớn hơn tổng số chỗ (${maxSeats}).`;
  const maxAllowedAvailable = maxSeats - bookedSeats;
  if (availableSeats > maxAllowedAvailable) {
    return `Lịch đã có ${bookedSeats} chỗ được đặt, số chỗ còn trống tối đa chỉ có thể là ${maxAllowedAvailable}.`;
  }
  return null;
}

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

function createInitialDepState(basePrice: number, durationDays: number): InitialDepState {
  const start = todayInput(7);
  return {
    enabled: true,
    departureDate: start,
    returnDate: addDaysToDateInput(start, Math.max(0, durationDays - 1)),
    returnAuto: true,
    price: basePrice,
    priceSynced: true,
    maxSeats: 20,
    availableSeats: 20,
    availableSynced: true,
    status: 'OPEN',
  };
}

const DEP_STATUS_LABEL: Record<string, string> = {
  OPEN: 'Đang mở bán',
  FULL: 'Hết chỗ',
  CLOSED: 'Ngừng nhận khách',
  CANCELLED: 'Đã hủy',
};

const inputCls = 'w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500';
const labelCls = 'text-xs font-semibold text-slate-600 block mb-1';

export function AdminToursPage() {
  const [tours, setTours] = useState<TourListItem[]>([]);
  const [destinations, setDestinations] = useState<Destination[]>([]);
  const [notice, setNotice] = useState<Notice>(null);
  const [loading, setLoading] = useState(true);

  // Form tạo / sửa tour
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editingPdfUrl, setEditingPdfUrl] = useState<string | null>(null);
  const [tourForm, setTourForm] = useState(emptyTourForm);
  const [initialDep, setInitialDep] = useState<InitialDepState>(() => createInitialDepState(emptyTourForm.basePrice, emptyTourForm.durationDays));
  const [pendingImageFile, setPendingImageFile] = useState<File | null>(null);
  const [pendingPdfFile, setPendingPdfFile] = useState<File | null>(null);
  const [itineraries, setItineraries] = useState<ItineraryRow[]>([]);
  const [savingTour, setSavingTour] = useState(false);
  const [formError, setFormError] = useState('');

  // Panel chi tiết: lịch khởi hành hoặc ảnh
  const [panel, setPanel] = useState<{ tourId: number; kind: 'departures' | 'images' } | null>(null);
  const [departures, setDepartures] = useState<Departure[]>([]);
  const [images, setImages] = useState<TourImage[]>([]);
  const [uploadAsPrimary, setUploadAsPrimary] = useState(false);
  const [depError, setDepError] = useState('');

  const [depForm, setDepForm] = useState({
    departureDate: todayInput(10),
    returnDate: todayInput(12),
    returnAuto: true,
    price: 3500000,
    maxSeats: 20,
    availableSeats: 20,
    availableSynced: true,
  });
  const [editingDep, setEditingDep] = useState<EditingDepState | null>(null);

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
    setEditingPdfUrl(null);
    const defaultDestId = destinations.find((d) => d.isActive)?.id ?? destinations[0]?.id ?? 0;
    setTourForm({ ...emptyTourForm, destinationId: defaultDestId });
    setInitialDep(createInitialDepState(emptyTourForm.basePrice, emptyTourForm.durationDays));
    setPendingImageFile(null);
    setPendingPdfFile(null);
    setItineraries([{ dayNumber: 1, title: 'Ngày 1: ', description: '' }]);
    setFormError('');
    setFormOpen(true);
  };

  const openEdit = async (id: number) => {
    setFormError('');
    setPendingImageFile(null);
    setPendingPdfFile(null);
    try {
      const res = await api.get<TourDetail>(`/tours/${id}`, { params: { includeInactive: true } });
      const t = res.data;
      setEditingId(id);
      setEditingPdfUrl(t.itineraryPdfUrl || null);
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

  const handleDurationDaysChange = (days: number) => {
    const safeDays = Number.isFinite(days) ? days : 1;
    setTourForm((prev) => {
      const wasDefaultNights = prev.durationNights === Math.max(0, prev.durationDays - 1);
      const nextNights = wasDefaultNights
        ? Math.max(0, safeDays - 1)
        : Math.min(prev.durationNights, Math.max(0, safeDays));
      return { ...prev, durationDays: safeDays, durationNights: nextNights };
    });
    setInitialDep((prev) =>
      prev.returnAuto && isValidDateInput(prev.departureDate)
        ? { ...prev, returnDate: addDaysToDateInput(prev.departureDate, Math.max(0, safeDays - 1)) }
        : prev,
    );
  };

  const handleBasePriceChange = (price: number) => {
    setTourForm((prev) => ({ ...prev, basePrice: price }));
    setInitialDep((prev) => (prev.priceSynced ? { ...prev, price } : prev));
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

    if (!tourForm.code.trim()) {
      setFormError('Vui lòng nhập mã tour.');
      return;
    }
    if (!tourForm.title.trim()) {
      setFormError('Vui lòng nhập tên tour.');
      return;
    }
    if (!tourForm.destinationId) {
      setFormError('Vui lòng chọn điểm đến (nếu chưa có, hãy tạo ở mục Điểm đến trước).');
      return;
    }
    if (!Number.isFinite(tourForm.basePrice) || tourForm.basePrice <= 0) {
      setFormError('Giá cơ bản phải lớn hơn 0 VNĐ.');
      return;
    }
    if (!Number.isInteger(tourForm.durationDays) || tourForm.durationDays < 1 || tourForm.durationDays > 60) {
      setFormError('Số ngày phải là số nguyên từ 1 đến 60.');
      return;
    }
    if (!Number.isInteger(tourForm.durationNights) || tourForm.durationNights < 0 || tourForm.durationNights > tourForm.durationDays) {
      setFormError('Số đêm phải từ 0 trở lên và không được lớn hơn số ngày.');
      return;
    }

    const activeItineraries = itineraries.filter((r) => r.title.trim() || r.description.trim());
    const days = activeItineraries.map((r) => r.dayNumber);
    if (new Set(days).size !== days.length) {
      setFormError('Lịch trình có ngày bị trùng số thứ tự.');
      return;
    }
    if (days.some((d) => !Number.isInteger(d) || d < 1 || d > tourForm.durationDays)) {
      setFormError(`Số thứ tự ngày trong lịch trình phải nằm trong khoảng 1 - ${tourForm.durationDays}.`);
      return;
    }
    if (activeItineraries.some((r) => !r.title.trim())) {
      setFormError('Mỗi ngày lịch trình đã nhập cần có tiêu đề.');
      return;
    }

    if (!editingId && initialDep.enabled) {
      const depValidationError = validateDepartureFields({
        departureDate: initialDep.departureDate,
        returnDate: initialDep.returnDate,
        price: initialDep.price,
        maxSeats: initialDep.maxSeats,
        availableSeats: initialDep.availableSeats,
        checkNotPast: true,
      });
      if (depValidationError) {
        setFormError(`Lịch khởi hành đầu tiên: ${depValidationError}`);
        return;
      }
    }

    setSavingTour(true);
    try {
      const payload = {
        ...tourForm,
        code: tourForm.code.trim().toUpperCase(),
        title: tourForm.title.trim(),
        departureLocation: tourForm.departureLocation.trim() || 'Hà Nội',
        transport: tourForm.transport.trim() || 'Máy bay / Xe du lịch',
        itineraries: activeItineraries.map((r) => ({
          dayNumber: r.dayNumber,
          title: r.title.trim(),
          description: r.description.trim() || r.title.trim(),
        })),
        initialDeparture:
          !editingId && initialDep.enabled
            ? {
                departureDate: initialDep.departureDate,
                returnDate: initialDep.returnDate,
                price: initialDep.price,
                maxSeats: initialDep.maxSeats,
                availableSeats: initialDep.availableSeats,
                status: initialDep.status,
              }
            : null,
      };

      let savedTourId: number;
      if (editingId) {
        await api.put<TourDetail>(`/tours/${editingId}`, payload);
        savedTourId = editingId;
      } else {
        const res = await api.post<TourDetail>('/tours', payload);
        savedTourId = res.data.id;
      }

      const uploadWarnings: string[] = [];
      if (pendingImageFile) {
        try {
          const fd = new FormData();
          fd.append('file', pendingImageFile);
          fd.append('isPrimary', 'true');
          await api.post(`/tours/${savedTourId}/images`, fd, { headers: { 'Content-Type': 'multipart/form-data' } });
        } catch (err) {
          uploadWarnings.push(`tải ảnh thất bại (${getErrorMessage(err)})`);
        }
      }
      if (pendingPdfFile) {
        try {
          const fd = new FormData();
          fd.append('file', pendingPdfFile);
          await api.post(`/tours/${savedTourId}/itinerary-pdf`, fd, { headers: { 'Content-Type': 'multipart/form-data' } });
        } catch (err) {
          uploadWarnings.push(`tải PDF thất bại (${getErrorMessage(err)})`);
        }
      }

      if (uploadWarnings.length > 0) {
        setNotice({
          type: 'error',
          text: `${editingId ? 'Đã lưu thay đổi tour' : 'Đã tạo tour mới'} nhưng ${uploadWarnings.join('; ')}. Bạn có thể tải lại ở bảng bên dưới.`,
        });
      } else if (editingId) {
        ok('Đã cập nhật thông tin tour thành công.');
      } else {
        ok(
          initialDep.enabled
            ? 'Đã tạo tour mới kèm lịch khởi hành đầu tiên thành công.'
            : 'Đã tạo tour mới. Hãy bấm "Lịch đi" để thêm lịch khởi hành cho tour.',
        );
      }

      setFormOpen(false);
      setPendingImageFile(null);
      setPendingPdfFile(null);
      await loadAll();
      if (panel?.tourId === savedTourId && panel.kind === 'departures') await loadDepartures(savedTourId);
      if (panel?.tourId === savedTourId && panel.kind === 'images') await loadImages(savedTourId);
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
    setDepError('');
    const start = todayInput(7);
    setDepForm({
      departureDate: start,
      returnDate: addDaysToDateInput(start, Math.max(0, t.durationDays - 1)),
      returnAuto: true,
      price: t.basePrice,
      maxSeats: 20,
      availableSeats: 20,
      availableSynced: true,
    });
    try {
      await loadDepartures(t.id);
    } catch (err) {
      fail(err);
    }
  };

  const handleCreateDeparture = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!panel) return;
    setDepError('');

    const errMsg = validateDepartureFields({
      departureDate: depForm.departureDate,
      returnDate: depForm.returnDate,
      price: depForm.price,
      maxSeats: depForm.maxSeats,
      availableSeats: depForm.availableSeats,
      checkNotPast: true,
    });
    if (errMsg) {
      setDepError(errMsg);
      return;
    }

    try {
      await api.post('/departures', {
        tourId: panel.tourId,
        departureDate: depForm.departureDate,
        returnDate: depForm.returnDate,
        price: depForm.price,
        maxSeats: depForm.maxSeats,
        availableSeats: depForm.availableSeats,
        status: 'OPEN',
      });
      ok('Đã thêm lịch khởi hành mới.');
      await loadDepartures(panel.tourId);
      await loadAll();
    } catch (err) {
      setDepError(getErrorMessage(err));
    }
  };

  const handleSaveDeparture = async (bookedSeats: number) => {
    if (!panel || !editingDep) return;
    setDepError('');

    const errMsg = validateDepartureFields({
      departureDate: editingDep.departureDate,
      returnDate: editingDep.returnDate,
      price: editingDep.price,
      maxSeats: editingDep.maxSeats,
      availableSeats: editingDep.availableSeats,
      bookedSeats,
      checkNotPast: false,
    });
    if (errMsg) {
      setDepError(errMsg);
      return;
    }

    try {
      await api.put(`/departures/${editingDep.id}`, {
        tourId: panel.tourId,
        departureDate: editingDep.departureDate,
        returnDate: editingDep.returnDate,
        price: editingDep.price,
        maxSeats: editingDep.maxSeats,
        availableSeats: editingDep.availableSeats,
        status: editingDep.status,
      });
      ok('Đã cập nhật lịch khởi hành.');
      setEditingDep(null);
      await loadDepartures(panel.tourId);
      await loadAll();
    } catch (err) {
      setDepError(getErrorMessage(err));
    }
  };

  const handleDeleteDeparture = async (d: Departure) => {
    if (!panel || !window.confirm(`Xóa lịch khởi hành ngày ${formatDate(d.departureDate)}?`)) return;
    setDepError('');
    try {
      await api.delete(`/departures/${d.id}`);
      ok('Đã xóa lịch khởi hành.');
      await loadDepartures(panel.tourId);
      await loadAll();
    } catch (err) {
      setDepError(getErrorMessage(err));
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
    e.target.value = '';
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

      {!loading && destinations.length === 0 && (
        <div className="p-4 rounded-xl border border-amber-200 bg-amber-50 text-amber-900 text-sm flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>Chưa có điểm đến nào trong cơ sở dữ liệu. Hãy tạo ít nhất 1 điểm đến trước khi thêm tour mới.</span>
          </div>
          <Link to="/admin/destinations" className="px-3.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold">
            Đi tới mục Điểm đến
          </Link>
        </div>
      )}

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
              <th className="px-4 py-3">Lịch gần nhất</th>
              <th className="px-4 py-3">Giá từ</th>
              <th className="px-4 py-3">Chỗ trống</th>
              <th className="px-4 py-3">Trạng thái</th>
              <th className="px-4 py-3">PDF</th>
              <th className="px-4 py-3 text-right">Thao tác</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading && (
              <tr><td colSpan={8} className="px-4 py-8 text-center text-slate-400">Đang tải...</td></tr>
            )}
            {!loading && tours.length === 0 && (
              <tr><td colSpan={8} className="px-4 py-8 text-center text-slate-400">Chưa có tour nào. Bấm &quot;Thêm tour mới&quot; để bắt đầu.</td></tr>
            )}
            {tours.map((t) => (
              <tr key={t.id} className={panel?.tourId === t.id ? 'bg-sky-50/60' : 'hover:bg-slate-50'}>
                <td className="px-4 py-3">
                  <div className="font-bold text-slate-900 flex items-center gap-1">
                    {t.isFeatured && <Star className="w-3.5 h-3.5 text-amber-400 fill-amber-400 shrink-0" />}
                    {t.title}
                  </div>
                  <div className="text-xs text-slate-500">{t.code} • {t.durationDays}N{t.durationNights}Đ • {t.departureLocation}</div>
                </td>
                <td className="px-4 py-3 text-slate-600">{t.destinationName}</td>
                <td className="px-4 py-3 whitespace-nowrap text-xs">
                  {t.nextDepartureDate ? (
                    <div>
                      <div className="font-semibold text-slate-800">
                        {formatDate(t.nextDepartureDate)} → {formatDate(t.nextReturnDate)}
                      </div>
                      <div className="text-slate-500">{t.departureCount} đợt khởi hành</div>
                    </div>
                  ) : (
                    <span className="text-amber-700 font-medium">Chưa mở lịch ({t.departureCount})</span>
                  )}
                </td>
                <td className="px-4 py-3 font-semibold text-sky-700 whitespace-nowrap">
                  <div>{formatVnd(t.minDeparturePrice ?? t.basePrice)}</div>
                  {t.minDeparturePrice && t.minDeparturePrice !== t.basePrice && (
                    <div className="text-[11px] font-normal text-slate-400">Gốc: {formatVnd(t.basePrice)}</div>
                  )}
                </td>
                <td className="px-4 py-3 font-medium whitespace-nowrap">
                  {t.totalMaxSeats > 0 ? (
                    <span className={t.totalAvailableSeats <= 5 ? 'text-rose-600 font-semibold' : 'text-emerald-700 font-semibold'}>
                      {t.totalAvailableSeats}/{t.totalMaxSeats} chỗ
                    </span>
                  ) : (
                    <span className="text-slate-400">0 chỗ</span>
                  )}
                </td>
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
            <div>
              <h2 className="font-bold text-slate-900">
                Lịch khởi hành: {panelTour?.title} ({departures.length} lịch)
              </h2>
              {panelTour && (
                <p className="text-xs text-slate-500">
                  Thời lượng tour: {panelTour.durationDays}N{panelTour.durationNights}Đ — chọn ngày khởi hành sẽ tự gợi ý ngày kết thúc (+{Math.max(0, panelTour.durationDays - 1)} ngày).
                </p>
              )}
            </div>
            <button onClick={() => setPanel(null)} className="p-1.5 rounded-lg hover:bg-slate-100" aria-label="Đóng"><X className="w-4 h-4" /></button>
          </div>

          <form onSubmit={handleCreateDeparture} className="grid grid-cols-2 md:grid-cols-6 gap-3 items-end">
            <div>
              <label className={labelCls}>Ngày khởi hành *</label>
              <input
                type="date"
                required
                min={todayInput()}
                value={depForm.departureDate}
                onChange={(e) => {
                  const nextStart = e.target.value;
                  const daysOffset = Math.max(0, (panelTour?.durationDays ?? 1) - 1);
                  setDepForm((prev) => ({
                    ...prev,
                    departureDate: nextStart,
                    returnDate: prev.returnAuto && isValidDateInput(nextStart)
                      ? addDaysToDateInput(nextStart, daysOffset)
                      : prev.returnDate,
                  }));
                }}
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Ngày kết thúc *</label>
              <input
                type="date"
                required
                min={depForm.departureDate}
                value={depForm.returnDate}
                onChange={(e) => setDepForm({ ...depForm, returnDate: e.target.value, returnAuto: false })}
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Giá (VNĐ) *</label>
              <input
                type="number"
                min={1000}
                step={1000}
                required
                value={depForm.price}
                onChange={(e) => setDepForm({ ...depForm, price: Number(e.target.value) })}
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Tổng số chỗ *</label>
              <input
                type="number"
                min={1}
                max={500}
                required
                value={depForm.maxSeats}
                onChange={(e) => {
                  const nextMax = Number(e.target.value);
                  setDepForm((prev) => ({
                    ...prev,
                    maxSeats: nextMax,
                    availableSeats: prev.availableSynced ? nextMax : Math.min(prev.availableSeats, Math.max(0, nextMax)),
                  }));
                }}
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Chỗ còn trống *</label>
              <input
                type="number"
                min={0}
                max={depForm.maxSeats}
                required
                value={depForm.availableSeats}
                onChange={(e) => setDepForm({ ...depForm, availableSeats: Number(e.target.value), availableSynced: false })}
                className={inputCls}
              />
            </div>
            <button type="submit" className="py-2 px-4 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold">
              + Thêm lịch
            </button>
          </form>

          {depError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
              {depError}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {departures.length === 0 && <p className="text-sm text-slate-400">Tour chưa có lịch khởi hành.</p>}
            {departures.map((d) => {
              const booked = d.maxSeats - d.availableSeats;
              if (editingDep?.id === d.id) {
                const maxAllowedAvailable = Math.max(0, editingDep.maxSeats - booked);
                return (
                  <div key={d.id} className="p-3.5 rounded-xl border border-sky-300 bg-sky-50/50 space-y-3 text-sm">
                    <div className="font-bold text-slate-900">
                      Sửa lịch khởi hành <span className="text-xs font-normal text-slate-500">(đã đặt {booked} chỗ)</span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      <div>
                        <label className={labelCls}>Ngày khởi hành *</label>
                        <input
                          type="date"
                          value={editingDep.departureDate}
                          onChange={(e) => {
                            const nextStart = e.target.value;
                            const daysOffset = Math.max(0, (panelTour?.durationDays ?? 1) - 1);
                            setEditingDep({
                              ...editingDep,
                              departureDate: nextStart,
                              returnDate: isValidDateInput(nextStart) ? addDaysToDateInput(nextStart, daysOffset) : editingDep.returnDate,
                            });
                          }}
                          className={inputCls}
                        />
                      </div>
                      <div>
                        <label className={labelCls}>Ngày kết thúc *</label>
                        <input
                          type="date"
                          min={editingDep.departureDate}
                          value={editingDep.returnDate}
                          onChange={(e) => setEditingDep({ ...editingDep, returnDate: e.target.value })}
                          className={inputCls}
                        />
                      </div>
                      <div>
                        <label className={labelCls}>Giá (VNĐ) *</label>
                        <input
                          type="number"
                          min={1000}
                          step={1000}
                          value={editingDep.price}
                          onChange={(e) => setEditingDep({ ...editingDep, price: Number(e.target.value) })}
                          className={inputCls}
                        />
                      </div>
                      <div>
                        <label className={labelCls}>Tổng chỗ (≥ {Math.max(1, booked)})</label>
                        <input
                          type="number"
                          min={Math.max(1, booked)}
                          max={500}
                          value={editingDep.maxSeats}
                          onChange={(e) => {
                            const nextMax = Number(e.target.value);
                            setEditingDep({
                              ...editingDep,
                              maxSeats: nextMax,
                              availableSeats: Math.max(0, nextMax - booked),
                            });
                          }}
                          className={inputCls}
                        />
                      </div>
                      <div>
                        <label className={labelCls}>Chỗ trống (0–{maxAllowedAvailable})</label>
                        <input
                          type="number"
                          min={0}
                          max={maxAllowedAvailable}
                          value={editingDep.availableSeats}
                          onChange={(e) => setEditingDep({ ...editingDep, availableSeats: Number(e.target.value) })}
                          className={inputCls}
                        />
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
                      <button onClick={() => { setEditingDep(null); setDepError(''); }} className="px-3 py-1.5 rounded-lg bg-slate-100 text-xs font-medium">Hủy</button>
                      <button onClick={() => handleSaveDeparture(booked)} className="px-3 py-1.5 rounded-lg bg-sky-600 text-white text-xs font-semibold inline-flex items-center gap-1"><Check className="w-3.5 h-3.5" /> Lưu</button>
                    </div>
                  </div>
                );
              }
              return (
                <div key={d.id} className="p-3 rounded-xl border border-slate-200 flex items-center justify-between text-sm">
                  <div>
                    <div className="font-bold">{formatDate(d.departureDate)} → {formatDate(d.returnDate)}</div>
                    <div className="text-xs text-slate-500">
                      {formatVnd(d.price)} • Còn <strong>{d.availableSeats}/{d.maxSeats}</strong> chỗ (đã đặt {booked}) •{' '}
                      <span className={d.status === 'OPEN' ? 'text-emerald-700' : 'text-rose-600'}>{DEP_STATUS_LABEL[d.status] || d.status}</span>
                    </div>
                  </div>
                  <div className="flex gap-1">
                    <button
                      onClick={() => {
                        setDepError('');
                        setEditingDep({
                          id: d.id,
                          price: d.price,
                          maxSeats: d.maxSeats,
                          availableSeats: d.availableSeats,
                          status: d.status === 'FULL' ? 'OPEN' : d.status,
                          departureDate: toDateInput(d.departureDate),
                          returnDate: toDateInput(d.returnDate),
                        });
                      }}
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
              <h2 className="text-lg font-bold text-slate-900">{editingId ? 'Sửa thông tin tour' : 'Thêm tour mới'}</h2>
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
                <input
                  type="number"
                  min={1000}
                  step={1000}
                  required
                  value={tourForm.basePrice}
                  onChange={(e) => handleBasePriceChange(Number(e.target.value))}
                  className={inputCls}
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className={labelCls}>Số ngày *</label>
                  <input
                    type="number"
                    min={1}
                    max={60}
                    required
                    value={tourForm.durationDays}
                    onChange={(e) => handleDurationDaysChange(Number(e.target.value))}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>Số đêm *</label>
                  <input
                    type="number"
                    min={0}
                    max={tourForm.durationDays}
                    required
                    value={tourForm.durationNights}
                    onChange={(e) => setTourForm({ ...tourForm, durationNights: Number(e.target.value) })}
                    className={inputCls}
                  />
                </div>
              </div>
              <div>
                <label className={labelCls}>Nơi khởi hành</label>
                <input maxLength={120} value={tourForm.departureLocation} onChange={(e) => setTourForm({ ...tourForm, departureLocation: e.target.value })} placeholder="VD: Hà Nội" className={inputCls} />
              </div>
              <div>
                <label className={labelCls}>Phương tiện</label>
                <input maxLength={120} value={tourForm.transport} onChange={(e) => setTourForm({ ...tourForm, transport: e.target.value })} placeholder="VD: Máy bay + Xe du lịch" className={inputCls} />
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
                <textarea rows={2} value={tourForm.summary} onChange={(e) => setTourForm({ ...tourForm, summary: e.target.value })} placeholder="Giới thiệu tổng quan về tour..." className={inputCls} />
              </div>
              <div className="md:col-span-3">
                <label className={labelCls}>Điểm nổi bật</label>
                <textarea rows={2} value={tourForm.highlights} onChange={(e) => setTourForm({ ...tourForm, highlights: e.target.value })} placeholder="Những trải nghiệm đặc sắc nhất của hành trình..." className={inputCls} />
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

            {/* Initial departure section on Create */}
            {!editingId && (
              <div className="p-4 rounded-xl border border-sky-200 bg-sky-50/50 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-2 font-bold text-sm text-slate-900 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={initialDep.enabled}
                      onChange={(e) => setInitialDep({ ...initialDep, enabled: e.target.checked })}
                    />
                    <Calendar className="w-4 h-4 text-sky-600" />
                    Tạo sẵn lịch khởi hành đầu tiên (ngày đi – ngày về, số chỗ)
                  </label>
                  <span className="text-xs text-slate-500">
                    Ngày kết thúc tự gợi ý = ngày đi + {Math.max(0, tourForm.durationDays - 1)} ngày
                  </span>
                </div>

                {initialDep.enabled && (
                  <div className="grid grid-cols-2 md:grid-cols-6 gap-3">
                    <div>
                      <label className={labelCls}>Ngày khởi hành *</label>
                      <input
                        type="date"
                        required
                        min={todayInput()}
                        value={initialDep.departureDate}
                        onChange={(e) => {
                          const nextStart = e.target.value;
                          setInitialDep((prev) => ({
                            ...prev,
                            departureDate: nextStart,
                            returnDate: prev.returnAuto && isValidDateInput(nextStart)
                              ? addDaysToDateInput(nextStart, Math.max(0, tourForm.durationDays - 1))
                              : prev.returnDate,
                          }));
                        }}
                        className={inputCls}
                      />
                    </div>
                    <div>
                      <label className={labelCls}>Ngày kết thúc *</label>
                      <input
                        type="date"
                        required
                        min={initialDep.departureDate}
                        value={initialDep.returnDate}
                        onChange={(e) => setInitialDep({ ...initialDep, returnDate: e.target.value, returnAuto: false })}
                        className={inputCls}
                      />
                    </div>
                    <div>
                      <label className={labelCls}>Giá đợt (VNĐ) *</label>
                      <input
                        type="number"
                        min={1000}
                        step={1000}
                        required
                        value={initialDep.price}
                        onChange={(e) => setInitialDep({ ...initialDep, price: Number(e.target.value), priceSynced: false })}
                        className={inputCls}
                      />
                    </div>
                    <div>
                      <label className={labelCls}>Tổng số chỗ *</label>
                      <input
                        type="number"
                        min={1}
                        max={500}
                        required
                        value={initialDep.maxSeats}
                        onChange={(e) => {
                          const nextMax = Number(e.target.value);
                          setInitialDep((prev) => ({
                            ...prev,
                            maxSeats: nextMax,
                            availableSeats: prev.availableSynced ? nextMax : Math.min(prev.availableSeats, Math.max(0, nextMax)),
                          }));
                        }}
                        className={inputCls}
                      />
                    </div>
                    <div>
                      <label className={labelCls}>Chỗ còn trống *</label>
                      <input
                        type="number"
                        min={0}
                        max={initialDep.maxSeats}
                        required
                        value={initialDep.availableSeats}
                        onChange={(e) => setInitialDep({ ...initialDep, availableSeats: Number(e.target.value), availableSynced: false })}
                        className={inputCls}
                      />
                    </div>
                    <div>
                      <label className={labelCls}>Trạng thái</label>
                      <select value={initialDep.status} onChange={(e) => setInitialDep({ ...initialDep, status: e.target.value })} className={inputCls}>
                        <option value="OPEN">Mở bán</option>
                        <option value="CLOSED">Ngừng nhận</option>
                      </select>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Quick Image & PDF attachment right in the modal */}
            <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className={labelCls}>
                  {editingId ? 'Tải thêm ảnh đại diện mới (tùy chọn)' : 'Ảnh đại diện tour (JPG, PNG, WEBP — tối đa 5MB)'}
                </label>
                <label className="cursor-pointer flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-dashed border-slate-300 bg-white hover:border-sky-400 text-xs text-slate-600">
                  <span className="truncate inline-flex items-center gap-1.5">
                    <Upload className="w-4 h-4 text-sky-600 shrink-0" />
                    {pendingImageFile ? pendingImageFile.name : 'Chọn file ảnh...'}
                  </span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={(e) => setPendingImageFile(e.target.files?.[0] ?? null)}
                  />
                  {pendingImageFile && (
                    <button
                      type="button"
                      onClick={(e) => { e.preventDefault(); setPendingImageFile(null); }}
                      className="text-rose-600 hover:underline shrink-0"
                    >
                      Bỏ
                    </button>
                  )}
                </label>
              </div>
              <div>
                <label className={labelCls}>
                  File lịch trình PDF (tối đa 10MB)
                  {editingPdfUrl && (
                    <a href={resolveAssetUrl(editingPdfUrl)} target="_blank" rel="noreferrer" className="ml-2 text-sky-600 underline font-normal">
                      Xem file hiện tại
                    </a>
                  )}
                </label>
                <label className="cursor-pointer flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-dashed border-slate-300 bg-white hover:border-emerald-400 text-xs text-slate-600">
                  <span className="truncate inline-flex items-center gap-1.5">
                    <FileText className="w-4 h-4 text-emerald-600 shrink-0" />
                    {pendingPdfFile ? pendingPdfFile.name : 'Chọn file .pdf...'}
                  </span>
                  <input
                    type="file"
                    accept="application/pdf,.pdf"
                    className="hidden"
                    onChange={(e) => setPendingPdfFile(e.target.files?.[0] ?? null)}
                  />
                  {pendingPdfFile && (
                    <button
                      type="button"
                      onClick={(e) => { e.preventDefault(); setPendingPdfFile(null); }}
                      className="text-rose-600 hover:underline shrink-0"
                    >
                      Bỏ
                    </button>
                  )}
                </label>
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

            {formError && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm font-medium">{formError}</div>}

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
