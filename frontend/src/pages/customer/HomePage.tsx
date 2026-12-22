import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Bot, CreditCard, MapPin, Search, ShieldCheck, Tag } from 'lucide-react';
import { api, formatVnd, resolveAssetUrl } from '../../api/client';
import { TourCard } from '../../components/TourCard';
import type { Destination, Promotion, TourListItem } from '../../types';

export function HomePage() {
  const navigate = useNavigate();
  const [destinations, setDestinations] = useState<Destination[]>([]);
  const [featuredTours, setFeaturedTours] = useState<TourListItem[]>([]);
  const [promotions, setPromotions] = useState<Promotion[]>([]);
  const [keyword, setKeyword] = useState('');
  const [destId, setDestId] = useState('');
  const [maxPrice, setMaxPrice] = useState('');

  useEffect(() => {
    Promise.all([
      api.get<Destination[]>('/destinations'),
      api.get<TourListItem[]>('/tours', { params: { featuredOnly: true } }),
      api.get<Promotion[]>('/promotions', { params: { activeOnly: true } }),
    ]).then(([dRes, tRes, pRes]) => {
      setDestinations(dRes.data);
      setFeaturedTours(tRes.data.slice(0, 6));
      setPromotions(pRes.data.slice(0, 3));
    }).catch(() => {});
  }, []);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const params = new URLSearchParams();
    if (keyword.trim()) params.set('keyword', keyword.trim());
    if (destId) params.set('destinationId', destId);
    if (maxPrice) params.set('maxPrice', maxPrice);
    navigate(`/tours?${params.toString()}`);
  };

  return (
    <div>
      {/* Hero */}
      <section className="relative bg-gradient-to-br from-sky-900 via-sky-800 to-cyan-700 text-white overflow-hidden">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-16 lg:py-24 relative z-10">
          <div className="max-w-3xl">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-white/15 text-sky-100 mb-4">
              <Bot className="w-3.5 h-3.5" /> Tích hợp Chatbot tư vấn &amp; Thanh toán VNPay Sandbox
            </span>
            <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight leading-tight">
              Khám phá Việt Nam trọn vẹn với hành trình dành riêng cho bạn
            </h1>
            <p className="mt-4 text-sky-100 text-base sm:text-lg leading-relaxed">
              Tìm kiếm lịch khởi hành thực tế, kiểm tra số chỗ trống tức thì, nhận tư vấn tự động từ Chatbot và đặt tour an toàn trong vài phút.
            </p>
          </div>

          <form
            onSubmit={handleSearch}
            className="mt-8 bg-white rounded-2xl p-3 shadow-xl grid grid-cols-1 md:grid-cols-4 gap-3 text-slate-800"
          >
            <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200">
              <Search className="w-4 h-4 text-slate-400 shrink-0" />
              <input
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                placeholder="Tìm tên tour, địa danh..."
                className="w-full bg-transparent text-sm focus:outline-none"
              />
            </div>

            <select
              value={destId}
              onChange={(e) => setDestId(e.target.value)}
              className="px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm focus:outline-none"
            >
              <option value="">Tất cả điểm đến</option>
              {destinations.map((d) => (
                <option key={d.id} value={d.id}>{d.name} ({d.region})</option>
              ))}
            </select>

            <select
              value={maxPrice}
              onChange={(e) => setMaxPrice(e.target.value)}
              className="px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm focus:outline-none"
            >
              <option value="">Mọi mức giá</option>
              <option value="3000000">Dưới 3.000.000 VNĐ</option>
              <option value="5000000">Dưới 5.000.000 VNĐ</option>
              <option value="7000000">Dưới 7.000.000 VNĐ</option>
            </select>

            <button
              type="submit"
              className="bg-sky-600 hover:bg-sky-700 text-white font-semibold text-sm rounded-xl px-5 py-2.5 shadow-sm transition inline-flex items-center justify-center gap-2"
            >
              <Search className="w-4 h-4" /> Tìm tour ngay
            </button>
          </form>
        </div>
      </section>

      {/* Value Props */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 -mt-6 relative z-20">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[
            { icon: Bot, title: 'Chatbot tư vấn 24/7', desc: 'Hiểu điểm đến, ngân sách, thời gian và truy vấn số chỗ trống thực tế từ CSDL.' },
            { icon: ShieldCheck, title: 'Chống đặt vượt số chỗ', desc: 'Khóa giao dịch cấp cơ sở dữ liệu đảm bảo giữ chỗ chính xác khi nhiều khách đặt cùng lúc.' },
            { icon: CreditCard, title: 'Thanh toán VNPay & Hoàn tiền rõ ràng', desc: 'Cổng thanh toán Sandbox an toàn, email xác nhận và nhắc lịch khởi hành tự động.' },
          ].map((item) => (
            <div key={item.title} className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm flex items-start gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center shrink-0">
                <item.icon className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-bold text-slate-900 text-sm">{item.title}</h3>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">{item.desc}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Promotions */}
      {promotions.length > 0 && (
        <section className="max-w-7xl mx-auto px-4 sm:px-6 mt-12">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
              <Tag className="w-5 h-5 text-amber-500" /> Ưu đãi khuyến mãi đang áp dụng
            </h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {promotions.map((p) => (
              <div key={p.id} className="bg-gradient-to-r from-amber-50 to-orange-50 border border-amber-200 rounded-2xl p-4 flex flex-col justify-between">
                <div>
                  <div className="inline-block px-2.5 py-0.5 rounded-md bg-amber-600 text-white font-mono text-xs font-bold tracking-wider">
                    {p.code}
                  </div>
                  <h3 className="font-bold text-slate-900 mt-2">{p.name}</h3>
                  <p className="text-xs text-slate-600 mt-1">{p.description}</p>
                </div>
                <div className="mt-3 pt-2 border-t border-amber-200/70 text-xs text-amber-900 font-medium">
                  Đơn tối thiểu: {formatVnd(p.minOrderAmount)}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Featured Tours */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 mt-14">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h2 className="text-2xl font-extrabold text-slate-900">Tour du lịch nổi bật</h2>
            <p className="text-sm text-slate-500 mt-0.5">Các hành trình được khách hàng yêu thích và đánh giá cao nhất</p>
          </div>
          <Link to="/tours" className="text-sm font-semibold text-sky-700 hover:text-sky-800 inline-flex items-center gap-1">
            Xem tất cả <ArrowRight className="w-4 h-4" />
          </Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {featuredTours.map((tour) => (
            <TourCard key={tour.id} tour={tour} />
          ))}
        </div>
      </section>

      {/* Destinations */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 mt-16">
        <h2 className="text-2xl font-extrabold text-slate-900 mb-6">Điểm đến yêu thích</h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
          {destinations.slice(0, 10).map((d) => (
            <Link
              key={d.id}
              to={`/tours?destinationId=${d.id}`}
              className="group relative rounded-2xl overflow-hidden aspect-[4/3] bg-slate-200 shadow-sm"
            >
              {d.imageUrl && (
                <img src={resolveAssetUrl(d.imageUrl)} alt={d.name} className="w-full h-full object-cover group-hover:scale-105 transition duration-300" />
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-slate-950/20 to-transparent" />
              <div className="absolute bottom-3 left-3 right-3 text-white">
                <div className="font-bold text-sm flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-sky-400" /> {d.name}
                </div>
                <div className="text-[11px] text-slate-300">{d.tourCount} tour đang mở</div>
              </div>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
