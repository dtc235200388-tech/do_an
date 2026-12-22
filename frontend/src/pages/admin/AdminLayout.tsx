import { Link, Navigate, Outlet, useLocation } from 'react-router-dom';
import { BarChart3, Compass, Map, MapPin, Tag, Ticket, Users } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

export function AdminLayout() {
  const { user, loading } = useAuth();
  const { pathname } = useLocation();

  if (loading) return <div className="p-10 text-center text-slate-500">Đang kiểm tra quyền quản trị...</div>;
  if (!user) return <Navigate to={`/login?redirect=${encodeURIComponent(pathname)}`} replace />;
  if (user.role !== 'ADMIN') {
    return (
      <div className="max-w-lg mx-auto px-4 py-20 text-center">
        <h1 className="text-xl font-bold text-slate-900">Bạn không có quyền truy cập trang quản trị</h1>
        <p className="mt-2 text-sm text-slate-500">Tài khoản {user.email} là tài khoản khách hàng.</p>
      </div>
    );
  }

  const navItems = [
    { to: '/admin', label: 'Thống kê báo cáo', icon: BarChart3, exact: true },
    { to: '/admin/tours', label: 'Tour & Lịch khởi hành', icon: Map },
    { to: '/admin/destinations', label: 'Điểm đến', icon: MapPin },
    { to: '/admin/bookings', label: 'Đơn đặt tour & Hoàn tiền', icon: Ticket },
    { to: '/admin/promotions', label: 'Khuyến mãi', icon: Tag },
    { to: '/admin/users', label: 'Khách hàng & Phân quyền', icon: Users },
  ];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 grid grid-cols-1 lg:grid-cols-5 gap-6">
      <aside className="lg:col-span-1">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-1 sticky top-20">
          <div className="px-3 py-2 mb-2 border-b border-slate-100 flex items-center gap-2 font-bold text-slate-900 text-sm">
            <Compass className="w-4 h-4 text-sky-600" /> Quản trị VietTravel
          </div>
          {navItems.map((item) => {
            const active = item.exact ? pathname === item.to : pathname.startsWith(item.to);
            return (
              <Link
                key={item.to}
                to={item.to}
                className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm font-medium transition ${
                  active ? 'bg-sky-600 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <item.icon className="w-4 h-4" />
                {item.label}
              </Link>
            );
          })}
        </div>
      </aside>
      <main className="lg:col-span-4">
        <Outlet />
      </main>
    </div>
  );
}
