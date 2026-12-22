import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Filter, RotateCcw, Search } from 'lucide-react';
import { api, getErrorMessage } from '../../api/client';
import { TourCard } from '../../components/TourCard';
import type { Destination, TourListItem } from '../../types';

export function ToursPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [destinations, setDestinations] = useState<Destination[]>([]);
  const [tours, setTours] = useState<TourListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [keyword, setKeyword] = useState(searchParams.get('keyword') || '');
  const [destinationId, setDestinationId] = useState(searchParams.get('destinationId') || '');
  const [region, setRegion] = useState(searchParams.get('region') || '');
  const [minPrice, setMinPrice] = useState(searchParams.get('minPrice') || '');
  const [maxPrice, setMaxPrice] = useState(searchParams.get('maxPrice') || '');
  const [month, setMonth] = useState(searchParams.get('month') || '');
  const [durationDays, setDurationDays] = useState(searchParams.get('durationDays') || '');
  const [sortBy, setSortBy] = useState(searchParams.get('sortBy') || 'featured');

  useEffect(() => {
    api.get<Destination[]>('/destinations').then((r) => setDestinations(r.data)).catch(() => {});
  }, []);

  // Ô nhập chữ/số được debounce 400ms để không gọi API mỗi lần gõ phím
  const [debouncedText, setDebouncedText] = useState({ keyword, minPrice, maxPrice });
  useEffect(() => {
    const t = setTimeout(() => setDebouncedText({ keyword, minPrice, maxPrice }), 400);
    return () => clearTimeout(t);
  }, [keyword, minPrice, maxPrice]);

  useEffect(() => {
    const filters: Record<string, string> = {
      keyword: debouncedText.keyword.trim(),
      destinationId,
      region,
      minPrice: debouncedText.minPrice,
      maxPrice: debouncedText.maxPrice,
      month,
      durationDays,
      sortBy: sortBy === 'featured' ? '' : sortBy,
    };
    const params = Object.fromEntries(Object.entries(filters).filter(([, v]) => v));

    // Đồng bộ bộ lọc lên URL để có thể chia sẻ link / bấm Back không mất bộ lọc
    setSearchParams(params, { replace: true });

    // Hủy request cũ khi bộ lọc đổi, tránh kết quả cũ về sau ghi đè kết quả mới
    const controller = new AbortController();
    setLoading(true);
    setError('');
    api.get<TourListItem[]>('/tours', { params, signal: controller.signal })
      .then((res) => setTours(res.data))
      .catch((err) => {
        if (controller.signal.aborted) return;
        setTours([]);
        setError(getErrorMessage(err));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [debouncedText, destinationId, region, month, durationDays, sortBy, setSearchParams]);

  const resetFilters = () => {
    setKeyword('');
    setDestinationId('');
    setRegion('');
    setMinPrice('');
    setMaxPrice('');
    setMonth('');
    setDurationDays('');
    setSortBy('featured');
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900">Danh sách Tour du lịch</h1>
          <p className="text-sm text-slate-500 mt-1">Tìm thấy <strong>{tours.length}</strong> tour phù hợp với tiêu chí của bạn</p>
        </div>
        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value)}
          className="px-3.5 py-2 rounded-xl bg-white border border-slate-300 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-sky-500"
        >
          <option value="featured">Sắp xếp: Nổi bật nhất</option>
          <option value="price_asc">Giá: Thấp đến cao</option>
          <option value="price_desc">Giá: Cao đến thấp</option>
          <option value="soonest">Ngày khởi hành sớm nhất</option>
          <option value="rating">Đánh giá cao nhất</option>
        </select>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
        {/* Sidebar Filters */}
        <aside className="bg-white rounded-2xl border border-slate-200 p-5 h-fit space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-bold text-slate-900 flex items-center gap-2 text-sm">
              <Filter className="w-4 h-4 text-sky-600" /> Bộ lọc tìm kiếm
            </h2>
            <button onClick={resetFilters} className="text-xs text-sky-600 hover:underline inline-flex items-center gap-1">
              <RotateCcw className="w-3.5 h-3.5" /> Đặt lại
            </button>
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-600 block mb-1">Từ khóa</label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                placeholder="Đà Nẵng, Phú Quốc..."
                className="w-full pl-9 pr-3 py-2 text-sm rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-600 block mb-1">Điểm đến</label>
            <select value={destinationId} onChange={(e) => setDestinationId(e.target.value)} className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300">
              <option value="">Tất cả điểm đến</option>
              {destinations.map((d) => (
                <option key={d.id} value={d.id}>{d.name}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-600 block mb-1">Khu vực</label>
            <select value={region} onChange={(e) => setRegion(e.target.value)} className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300">
              <option value="">Toàn quốc</option>
              <option value="Miền Bắc">Miền Bắc</option>
              <option value="Miền Trung">Miền Trung</option>
              <option value="Miền Nam">Miền Nam</option>
            </select>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-xs font-semibold text-slate-600 block mb-1">Giá từ (VNĐ)</label>
              <input type="number" step={500000} value={minPrice} onChange={(e) => setMinPrice(e.target.value)} placeholder="0" className="w-full px-2.5 py-2 text-sm rounded-xl border border-slate-300" />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600 block mb-1">Giá đến (VNĐ)</label>
              <input type="number" step={500000} value={maxPrice} onChange={(e) => setMaxPrice(e.target.value)} placeholder="10000000" className="w-full px-2.5 py-2 text-sm rounded-xl border border-slate-300" />
            </div>
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-600 block mb-1">Tháng khởi hành</label>
            <select value={month} onChange={(e) => setMonth(e.target.value)} className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300">
              <option value="">Mọi tháng</option>
              {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                <option key={m} value={m}>Tháng {m}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-600 block mb-1">Thời lượng</label>
            <select value={durationDays} onChange={(e) => setDurationDays(e.target.value)} className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300">
              <option value="">Tất cả</option>
              <option value="2">2 ngày 1 đêm</option>
              <option value="3">3 ngày 2 đêm</option>
              <option value="4">4 ngày 3 đêm</option>
              <option value="5">5 ngày 4 đêm</option>
            </select>
          </div>
        </aside>

        {/* Tour Grid */}
        <div className="lg:col-span-3">
          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {[1, 2, 3, 4, 5, 6].map((i) => (
                <div key={i} className="h-80 rounded-2xl bg-slate-200 animate-pulse" />
              ))}
            </div>
          ) : tours.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center">
              <p className={`font-medium ${error ? 'text-rose-600' : 'text-slate-600'}`}>
                {error || 'Không tìm thấy tour nào phù hợp với bộ lọc hiện tại.'}
              </p>
              <button onClick={resetFilters} className="mt-4 px-4 py-2 rounded-xl bg-sky-600 text-white text-sm font-semibold">
                Xóa bộ lọc
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5">
              {tours.map((t) => (
                <TourCard key={t.id} tour={t} />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
