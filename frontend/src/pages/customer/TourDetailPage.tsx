import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Bus, Calendar, CheckCircle2, Clock, FileDown, MapPin, Star, Trash2, Users } from 'lucide-react';
import { api, formatDate, formatVnd, getErrorMessage, resolveAssetUrl } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import type { Departure, TourDetail } from '../../types';

export function TourDetailPage() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [tour, setTour] = useState<TourDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeImage, setActiveImage] = useState<string>('');
  const [selectedDeparture, setSelectedDeparture] = useState<Departure | null>(null);
  const [guests, setGuests] = useState(2);

  const [loadError, setLoadError] = useState('');
  const [reviewMsg, setReviewMsg] = useState('');

  const loadTour = async () => {
    if (!slug) return;
    setLoading(true);
    setLoadError('');
    try {
      const res = await api.get<TourDetail>(`/tours/${slug}`);
      setTour(res.data);
      const primary = res.data.images.find((i) => i.isPrimary) ?? res.data.images[0];
      setActiveImage(primary?.imageUrl || '');
      // Chỉ chọn sẵn lịch còn mở bán, không chọn lịch đã đóng/hết chỗ
      const openDep = res.data.departures.find((d) => d.status === 'OPEN' && d.availableSeats > 0) ?? null;
      setSelectedDeparture(openDep);
      if (openDep) setGuests((g) => Math.min(Math.max(1, g), openDep.availableSeats));
    } catch (err) {
      setTour(null);
      setLoadError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadTour();
  }, [slug]);

  const handleBookNow = () => {
    if (!tour || !selectedDeparture) return;
    if (!user) {
      navigate(`/login?redirect=${encodeURIComponent(`/tours/${tour.slug}`)}`);
      return;
    }
    navigate(`/checkout?tourId=${tour.id}&departureId=${selectedDeparture.id}&guests=${guests}`);
  };

  const handleDeleteReview = async (reviewId: number) => {
    if (!tour || !window.confirm('Xóa đánh giá này?')) return;
    try {
      await api.delete(`/tours/${tour.id}/reviews/${reviewId}`);
      setReviewMsg('');
      loadTour();
    } catch (err) {
      setReviewMsg(getErrorMessage(err));
    }
  };

  if (loading) {
    return <div className="max-w-7xl mx-auto px-4 py-16 text-center text-slate-500">Đang tải thông tin tour...</div>;
  }

  if (!tour) {
    return (
      <div className="max-w-7xl mx-auto px-4 py-16 text-center text-slate-600 space-y-4">
        <p>{loadError || 'Không tìm thấy tour du lịch.'}</p>
        <Link to="/tours" className="inline-block px-4 py-2 rounded-xl bg-sky-600 text-white text-sm font-semibold">Xem các tour khác</Link>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
      {/* Header */}
      <div className="mb-6">
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mb-2">
          <span className="px-2.5 py-1 rounded-full bg-sky-50 text-sky-700 font-semibold">{tour.code}</span>
          <span className="inline-flex items-center gap-1"><MapPin className="w-3.5 h-3.5 text-sky-600" /> {tour.destinationName} • {tour.region}</span>
          <span className="inline-flex items-center gap-1"><Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500" /> {tour.averageRating.toFixed(1)} ({tour.reviewCount} đánh giá)</span>
        </div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900">{tour.title}</h1>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Main Content */}
        <div className="lg:col-span-2 space-y-8">
          {/* Gallery */}
          <div className="space-y-3">
            <div className="aspect-[16/10] rounded-2xl overflow-hidden bg-slate-100 border border-slate-200">
              {activeImage && (
                <img src={resolveAssetUrl(activeImage)} alt={tour.title} className="w-full h-full object-cover" />
              )}
            </div>
            {tour.images.length > 1 && (
              <div className="flex gap-3 overflow-x-auto pb-1">
                {tour.images.map((img) => (
                  <button
                    key={img.id}
                    onClick={() => setActiveImage(img.imageUrl)}
                    className={`w-28 h-20 rounded-xl overflow-hidden border-2 shrink-0 ${
                      activeImage === img.imageUrl ? 'border-sky-600' : 'border-transparent opacity-80 hover:opacity-100'
                    }`}
                  >
                    <img src={resolveAssetUrl(img.imageUrl)} alt={img.caption || ''} className="w-full h-full object-cover" />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Overview & PDF download */}
          <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-lg font-bold text-slate-900">Tổng quan hành trình</h2>
              {tour.itineraryPdfUrl && (
                <a
                  href={resolveAssetUrl(tour.itineraryPdfUrl)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 text-xs font-semibold transition"
                >
                  <FileDown className="w-4 h-4" /> Tải file lịch trình PDF
                </a>
              )}
            </div>
            <p className="text-sm text-slate-600 leading-relaxed whitespace-pre-line">{tour.summary}</p>
            {tour.highlights && (
              <div className="p-4 rounded-xl bg-sky-50/70 border border-sky-100">
                <div className="text-xs font-bold text-sky-800 uppercase tracking-wide mb-1">Điểm nổi bật</div>
                <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">{tour.highlights}</p>
              </div>
            )}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-2 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 flex items-center gap-2">
                <Clock className="w-4 h-4 text-sky-600" />
                <div><div className="text-slate-400">Thời lượng</div><div className="font-semibold">{tour.durationDays} ngày {tour.durationNights} đêm</div></div>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 flex items-center gap-2">
                <MapPin className="w-4 h-4 text-sky-600" />
                <div><div className="text-slate-400">Khởi hành từ</div><div className="font-semibold">{tour.departureLocation}</div></div>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 flex items-center gap-2">
                <Bus className="w-4 h-4 text-sky-600" />
                <div><div className="text-slate-400">Phương tiện</div><div className="font-semibold">{tour.transport}</div></div>
              </div>
            </div>
          </div>

          {/* Day-by-day Itinerary */}
          <div className="bg-white rounded-2xl border border-slate-200 p-6">
            <h2 className="text-lg font-bold text-slate-900 mb-4">Lịch trình chi tiết</h2>
            <div className="space-y-4">
              {tour.itineraries.map((item) => (
                <div key={item.id} className="relative pl-6 border-l-2 border-sky-200 pb-2">
                  <div className="w-3 h-3 rounded-full bg-sky-600 absolute -left-[7px] top-1.5" />
                  <h3 className="font-bold text-slate-900 text-sm">{item.title}</h3>
                  <p className="text-sm text-slate-600 mt-1 leading-relaxed">{item.description}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Included / Excluded / Policy */}
          <div className="bg-white rounded-2xl border border-slate-200 p-6 grid grid-cols-1 md:grid-cols-2 gap-6 text-sm">
            <div>
              <h3 className="font-bold text-emerald-700 mb-2 flex items-center gap-1.5"><CheckCircle2 className="w-4 h-4" /> Dịch vụ bao gồm</h3>
              <p className="text-slate-600 leading-relaxed">{tour.includedServices}</p>
            </div>
            <div>
              <h3 className="font-bold text-slate-800 mb-2">Không bao gồm &amp; Chính sách hủy</h3>
              <p className="text-slate-600 leading-relaxed mb-2">{tour.excludedServices}</p>
              <p className="text-xs text-amber-800 bg-amber-50 p-3 rounded-xl border border-amber-200">{tour.policy}</p>
            </div>
          </div>

          {/* Reviews */}
          <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-5">
            <h2 className="text-lg font-bold text-slate-900">Đánh giá từ khách hàng ({tour.reviewCount})</h2>

            <p className="text-xs text-slate-500 p-3 rounded-xl bg-slate-50 border border-slate-200">
              Chỉ khách đã hoàn thành chuyến đi mới có thể đánh giá. Sau chuyến đi, bạn vào{' '}
              <Link to="/my-bookings" className="text-sky-700 font-semibold hover:underline">Lịch sử đặt tour</Link> để gửi đánh giá.
            </p>
            {reviewMsg && <p className="text-xs text-rose-600 font-medium">{reviewMsg}</p>}

            <div className="space-y-3">
              {tour.reviews.length === 0 ? (
                <p className="text-sm text-slate-400">Chưa có đánh giá nào cho tour này.</p>
              ) : (
                tour.reviews.map((r) => (
                  <div key={r.id} className="p-4 rounded-xl border border-slate-100 bg-slate-50/70">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-sm text-slate-900">{r.userName}</span>
                      <span className="flex items-center gap-2 text-xs text-slate-400">
                        {formatDate(r.createdAt)}
                        {user?.role === 'ADMIN' && (
                          <button onClick={() => handleDeleteReview(r.id)} title="Xóa đánh giá" className="text-rose-500 hover:text-rose-700">
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </span>
                    </div>
                    <div className="flex gap-0.5 my-1">
                      {Array.from({ length: r.rating }).map((_, idx) => (
                        <Star key={idx} className="w-3.5 h-3.5 text-amber-400 fill-amber-400" />
                      ))}
                    </div>
                    <p className="text-sm text-slate-600">{r.comment}</p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Sticky Booking Box */}
        <aside className="lg:col-span-1">
          <div className="sticky top-24 bg-white rounded-2xl border border-slate-200 shadow-lg p-6 space-y-5">
            <div>
              <div className="text-xs text-slate-500">Giá mỗi khách</div>
              <div className="text-3xl font-extrabold text-sky-700">
                {formatVnd(selectedDeparture?.price ?? tour.basePrice)}
              </div>
            </div>

            <div>
              <label className="text-xs font-bold text-slate-700 uppercase tracking-wide block mb-2">
                Chọn ngày khởi hành ({tour.departures.length} lịch)
              </label>
              {tour.departures.length === 0 && (
                <p className="text-sm text-slate-500">Tour hiện chưa có lịch khởi hành sắp tới. Vui lòng quay lại sau hoặc hỏi Chatbot tư vấn.</p>
              )}
              <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                {tour.departures.map((d) => {
                  const disabled = d.status !== 'OPEN' || d.availableSeats <= 0;
                  const active = selectedDeparture?.id === d.id;
                  return (
                    <button
                      type="button"
                      key={d.id}
                      disabled={disabled}
                      onClick={() => {
                        setSelectedDeparture(d);
                        if (guests > d.availableSeats) setGuests(Math.max(1, d.availableSeats));
                      }}
                      className={`w-full text-left p-3 rounded-xl border transition flex items-center justify-between ${
                        active
                          ? 'border-sky-600 bg-sky-50 ring-2 ring-sky-200'
                          : disabled
                            ? 'border-slate-200 bg-slate-100 opacity-50 cursor-not-allowed'
                            : 'border-slate-200 hover:border-sky-400'
                      }`}
                    >
                      <div>
                        <div className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                          <Calendar className="w-4 h-4 text-sky-600" /> {formatDate(d.departureDate)}
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5">Về: {formatDate(d.returnDate)}</div>
                      </div>
                      <div className="text-right">
                        <div className="text-sm font-bold text-sky-700">{formatVnd(d.price)}</div>
                        <div className={`text-xs font-medium ${d.availableSeats <= 5 ? 'text-rose-600' : 'text-emerald-600'}`}>
                          {d.status === 'CLOSED' ? 'Ngừng nhận khách' : disabled ? 'Hết chỗ' : `Còn ${d.availableSeats}/${d.maxSeats} chỗ`}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="text-xs font-bold text-slate-700 uppercase tracking-wide block mb-2">
                Số lượng khách
              </label>
              <div className="flex items-center gap-3">
                <Users className="w-4 h-4 text-slate-500" />
                <input
                  type="number"
                  min={1}
                  max={selectedDeparture?.availableSeats || 1}
                  value={guests}
                  onChange={(e) => setGuests(Math.max(1, Math.min(selectedDeparture?.availableSeats || 1, Number(e.target.value) || 1)))}
                  className="w-24 px-3 py-2 rounded-xl border border-slate-300 text-sm font-semibold text-center"
                />
                <span className="text-xs text-slate-500">
                  Tối đa {selectedDeparture?.availableSeats ?? 0} chỗ trống
                </span>
              </div>
            </div>

            <div className="pt-4 border-t border-slate-200 flex items-center justify-between">
              <span className="text-sm text-slate-600 font-medium">Tạm tính</span>
              <span className="text-xl font-extrabold text-slate-900">
                {formatVnd((selectedDeparture?.price ?? tour.basePrice) * guests)}
              </span>
            </div>

            <button
              onClick={handleBookNow}
              disabled={!selectedDeparture || selectedDeparture.availableSeats < guests}
              className="w-full py-3.5 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white font-bold text-sm shadow-md transition"
            >
              {user ? 'Tiếp tục đặt tour' : 'Đăng nhập để đặt tour'}
            </button>
          </div>
        </aside>
      </div>
    </div>
  );
}
