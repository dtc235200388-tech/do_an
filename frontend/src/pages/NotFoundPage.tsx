import { Link } from 'react-router-dom';

export function NotFoundPage() {
  return (
    <div className="max-w-lg mx-auto px-4 py-24 text-center">
      <div className="text-6xl font-extrabold text-sky-600">404</div>
      <h1 className="mt-3 text-xl font-bold text-slate-900">Không tìm thấy trang</h1>
      <p className="mt-2 text-sm text-slate-500">Đường dẫn bạn truy cập không tồn tại hoặc đã bị thay đổi.</p>
      <div className="mt-6 flex justify-center gap-3">
        <Link to="/" className="px-5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold">Về trang chủ</Link>
        <Link to="/tours" className="px-5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-semibold">Khám phá tour</Link>
      </div>
    </div>
  );
}
