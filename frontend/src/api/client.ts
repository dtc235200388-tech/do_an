import axios from 'axios';

export const API_BASE_URL = (import.meta.env.VITE_API_URL || 'http://localhost:5000').replace(/\/$/, '');

/** Sự kiện phát ra khi phiên đăng nhập hết hạn / tài khoản bị khóa (API trả 401). */
export const AUTH_EXPIRED_EVENT = 'vt:auth-expired';

export const api = axios.create({
  baseURL: `${API_BASE_URL}/api`,
  headers: {
    'Content-Type': 'application/json',
  },
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('vt_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (res) => res,
  (error) => {
    // Token hết hạn hoặc tài khoản bị khóa: xóa token và báo cho AuthContext đăng xuất
    if (axios.isAxiosError(error) && error.response?.status === 401 && error.config?.headers?.Authorization) {
      localStorage.removeItem('vt_token');
      window.dispatchEvent(new Event(AUTH_EXPIRED_EVENT));
    }
    return Promise.reject(error);
  },
);

export function resolveAssetUrl(path?: string | null): string {
  if (!path) return '';
  if (path.startsWith('http://') || path.startsWith('https://')) return path;
  return `${API_BASE_URL}${path.startsWith('/') ? '' : '/'}${path}`;
}

export function formatVnd(amount: number): string {
  return new Intl.NumberFormat('vi-VN').format(Math.round(amount)) + ' VNĐ';
}

export function formatDate(dateStr?: string | null): string {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  return d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

/** Lấy phần yyyy-MM-dd của chuỗi ngày từ API (dùng cho ô input type="date"). */
export function toDateInput(dateStr?: string | null): string {
  return dateStr ? dateStr.slice(0, 10) : '';
}

/** Ngày hôm nay (giờ máy người dùng) dạng yyyy-MM-dd. */
export function todayInput(offsetDays = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

/** Chỉ cho phép chuyển hướng nội bộ (chặn open redirect như //evil.com hoặc https://...). */
export function safeRedirectPath(path: string | null | undefined, fallback = '/'): string {
  if (!path || !path.startsWith('/') || path.startsWith('//') || path.startsWith('/\\')) return fallback;
  return path;
}

export const PHONE_PATTERN = '^(0|\\+84)\\d{9}$';

export function getErrorMessage(err: unknown, fallback = 'Đã xảy ra lỗi, vui lòng thử lại.'): string {
  if (axios.isAxiosError(err)) {
    const msg = (err.response?.data as { message?: string } | undefined)?.message;
    if (msg) return msg;
    switch (err.response?.status) {
      case 401: return 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.';
      case 403: return 'Bạn không có quyền thực hiện thao tác này.';
      case 404: return 'Không tìm thấy dữ liệu yêu cầu.';
      case 429: return 'Bạn thao tác quá nhiều lần. Vui lòng thử lại sau 1 phút.';
    }
    if (!err.response) return 'Không kết nối được máy chủ. Vui lòng kiểm tra Backend API đang chạy.';
    return fallback;
  }
  if (err instanceof Error) return err.message;
  return fallback;
}
