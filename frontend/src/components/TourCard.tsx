import { Link } from 'react-router-dom';
import { Calendar, Clock, MapPin, Star, Users } from 'lucide-react';
import { formatDate, formatVnd, resolveAssetUrl } from '../api/client';
import type { TourListItem } from '../types';

export function TourCard({ tour }: { tour: TourListItem }) {
  const displayPrice = tour.minDeparturePrice ?? tour.basePrice;
  return (
    <Link
      to={`/tours/${tour.slug}`}
      className="group bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm hover:shadow-lg hover:-translate-y-0.5 transition flex flex-col"
    >
      <div className="relative aspect-[16/10] bg-slate-100 overflow-hidden">
        {tour.primaryImageUrl ? (
          <img
            src={resolveAssetUrl(tour.primaryImageUrl)}
            alt={tour.title}
            className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
          />
        ) : (
          <div className="w-full h-full bg-gradient-to-br from-sky-500 to-cyan-600" />
        )}
        <div className="absolute top-3 left-3 flex items-center gap-1.5">
          <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-white/95 text-slate-800 shadow-sm inline-flex items-center gap-1">
            <MapPin className="w-3.5 h-3.5 text-sky-600" /> {tour.destinationName}
          </span>
          {tour.isFeatured && (
            <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-500 text-white shadow-sm">
              Nổi bật
            </span>
          )}
        </div>
        <div className="absolute bottom-3 right-3 px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-900/75 text-white inline-flex items-center gap-1">
          <Star className="w-3.5 h-3.5 text-amber-400 fill-amber-400" />
          {tour.averageRating.toFixed(1)} ({tour.reviewCount})
        </div>
      </div>

      <div className="p-4 flex-1 flex flex-col justify-between gap-3">
        <div>
          <h3 className="font-bold text-slate-900 group-hover:text-sky-700 line-clamp-2 leading-snug mb-2">
            {tour.title}
          </h3>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
            <span className="inline-flex items-center gap-1">
              <Clock className="w-3.5 h-3.5 text-sky-600" /> {tour.durationDays}N{tour.durationNights}Đ
            </span>
            <span className="inline-flex items-center gap-1">
              <Calendar className="w-3.5 h-3.5 text-sky-600" /> {tour.nextDepartureDate ? formatDate(tour.nextDepartureDate) : 'Chưa mở lịch'}
            </span>
            <span className="inline-flex items-center gap-1">
              <Users className="w-3.5 h-3.5 text-emerald-600" />{' '}
              {tour.totalMaxSeats > 0
                ? `Còn ${tour.totalAvailableSeats}/${tour.totalMaxSeats} chỗ`
                : tour.departureCount === 0
                  ? 'Chưa có lịch'
                  : `Còn ${tour.totalAvailableSeats} chỗ`}
            </span>
          </div>
        </div>

        <div className="pt-3 border-t border-slate-100 flex items-end justify-between">
          <div>
            <div className="text-[11px] text-slate-400">Giá từ</div>
            <div className="text-lg font-extrabold text-sky-700">{formatVnd(displayPrice)}</div>
          </div>
          <span className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-sky-50 text-sky-700 group-hover:bg-sky-600 group-hover:text-white transition">
            Xem chi tiết
          </span>
        </div>
      </div>
    </Link>
  );
}
