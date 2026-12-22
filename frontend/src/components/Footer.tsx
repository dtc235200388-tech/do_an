import { Compass, Mail, MapPin, Phone } from 'lucide-react';
import { Link } from 'react-router-dom';

export function Footer() {
  return (
    <footer className="bg-slate-900 text-slate-300 mt-16">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12 grid grid-cols-1 md:grid-cols-3 gap-8">
        <div>
          <div className="flex items-center gap-2 text-white font-bold text-lg mb-3">
            <Compass className="w-5 h-5 text-sky-400" />
            VietTravel
          </div>
          <p className="text-sm text-slate-400 leading-relaxed">
            Hệ thống đặt tour du lịch trực tuyến tích hợp Chatbot tư vấn theo nhu cầu và thanh toán VNPay Sandbox.
            Đồ án tốt nghiệp Khoa CNTT – ĐH CNTT &amp; Truyền thông Thái Nguyên (ICTU).
          </p>
        </div>

        <div>
          <h4 className="text-white font-semibold mb-3">Liên kết nhanh</h4>
          <ul className="space-y-2 text-sm">
            <li><Link to="/tours" className="hover:text-sky-400">Danh sách tour du lịch</Link></li>
            <li><Link to="/my-bookings" className="hover:text-sky-400">Tra cứu lịch sử đặt tour</Link></li>
            <li><Link to="/login" className="hover:text-sky-400">Đăng nhập / Quản trị</Link></li>
          </ul>
        </div>

        <div>
          <h4 className="text-white font-semibold mb-3">Liên hệ hỗ trợ</h4>
          <ul className="space-y-2 text-sm text-slate-400">
            <li className="flex items-center gap-2"><Phone className="w-4 h-4 text-sky-400" /> 0977 051 831</li>
            <li className="flex items-center gap-2"><Mail className="w-4 h-4 text-sky-400" /> dtc235200388@ictu.edu.vn</li>
            <li className="flex items-center gap-2"><MapPin className="w-4 h-4 text-sky-400" /> TP. Thái Nguyên, Việt Nam</li>
          </ul>
        </div>
      </div>
      <div className="border-t border-slate-800 py-4 text-center text-xs text-slate-500">
        © 2026 VietTravel — Nguyễn Quang Khải (CNTT-K22B). Thanh toán sử dụng cổng thử nghiệm VNPay Sandbox.
      </div>
    </footer>
  );
}
