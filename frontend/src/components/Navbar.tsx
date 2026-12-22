import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Compass, LogOut, Menu, ShieldCheck, Ticket, User as UserIcon, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export function Navbar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);

  // Đóng menu mobile khi chuyển trang
  useEffect(() => setMobileOpen(false), [pathname]);

  const linkClass = (active: boolean) =>
    `px-3 py-2 rounded-lg text-sm font-medium transition ${
      active ? 'bg-sky-50 text-sky-700' : 'text-slate-600 hover:text-sky-700 hover:bg-slate-100'
    }`;

  const handleLogout = () => {
    logout();
    navigate('/');
  };

  const navLinks = (
    <>
      <Link to="/" className={linkClass(pathname === '/')}>Trang chủ</Link>
      <Link to="/tours" className={linkClass(pathname.startsWith('/tours'))}>Khám phá Tour</Link>
      {user && (
        <Link to="/my-bookings" className={linkClass(pathname === '/my-bookings')}>
          <span className="inline-flex items-center gap-1.5"><Ticket className="w-4 h-4" /> Lịch sử đặt tour</span>
        </Link>
      )}
      {user?.role === 'ADMIN' && (
        <Link to="/admin" className={linkClass(pathname.startsWith('/admin'))}>
          <span className="inline-flex items-center gap-1.5 text-amber-700"><ShieldCheck className="w-4 h-4" /> Quản trị</span>
        </Link>
      )}
    </>
  );

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-slate-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
        <Link to="/" className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-sky-500 to-cyan-600 text-white flex items-center justify-center shadow-sm">
            <Compass className="w-5 h-5" />
          </div>
          <div>
            <div className="font-bold text-slate-900 leading-none text-lg">VietTravel</div>
            <div className="text-[11px] text-slate-500">Đặt tour &amp; Chatbot tư vấn</div>
          </div>
        </Link>

        <nav className="hidden md:flex items-center gap-1">{navLinks}</nav>

        <div className="flex items-center gap-2">
          {user ? (
            <>
              <Link
                to="/profile"
                title="Tài khoản của tôi"
                className={`hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-full text-sm transition ${
                  pathname === '/profile' ? 'bg-sky-100 text-sky-800' : 'bg-slate-100 text-slate-700 hover:bg-sky-50'
                }`}
              >
                <UserIcon className="w-4 h-4 text-sky-600" />
                <span className="max-w-[140px] truncate font-medium">{user.fullName}</span>
              </Link>
              <button
                onClick={handleLogout}
                className="hidden md:inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-slate-600 hover:text-red-600 hover:bg-red-50 rounded-lg transition"
                title="Đăng xuất"
              >
                <LogOut className="w-4 h-4" />
                <span>Đăng xuất</span>
              </button>
            </>
          ) : (
            <>
              <Link to="/login" className="hidden sm:inline px-3.5 py-2 text-sm font-medium text-slate-700 hover:text-sky-700">
                Đăng nhập
              </Link>
              <Link to="/register" className="hidden sm:inline px-4 py-2 text-sm font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-lg shadow-sm transition">
                Đăng ký
              </Link>
            </>
          )}
          <button
            onClick={() => setMobileOpen((o) => !o)}
            className="md:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100"
            aria-label={mobileOpen ? 'Đóng menu' : 'Mở menu'}
            aria-expanded={mobileOpen}
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <nav className="md:hidden border-t border-slate-200 bg-white px-4 py-3 flex flex-col gap-1">
          {navLinks}
          {user ? (
            <>
              <Link to="/profile" className={linkClass(pathname === '/profile')}>
                <span className="inline-flex items-center gap-1.5"><UserIcon className="w-4 h-4" /> Tài khoản ({user.fullName})</span>
              </Link>
              <button onClick={handleLogout} className="text-left px-3 py-2 rounded-lg text-sm font-medium text-red-600 hover:bg-red-50">
                <span className="inline-flex items-center gap-1.5"><LogOut className="w-4 h-4" /> Đăng xuất</span>
              </button>
            </>
          ) : (
            <>
              <Link to="/login" className={linkClass(pathname === '/login')}>Đăng nhập</Link>
              <Link to="/register" className={linkClass(pathname === '/register')}>Đăng ký</Link>
            </>
          )}
        </nav>
      )}
    </header>
  );
}
