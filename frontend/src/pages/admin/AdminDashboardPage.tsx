import { useEffect, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { AlertCircle, CheckCircle2, Download, Map, RotateCcw, Ticket, TrendingUp, Users, Wallet } from 'lucide-react';
import { api, formatVnd, getErrorMessage } from '../../api/client';
import type { DashboardReport } from '../../types';

export function AdminDashboardPage() {
  const [report, setReport] = useState<DashboardReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');

  const rangeInvalid = !!fromDate && !!toDate && toDate < fromDate;
  const params = { fromDate: fromDate || undefined, toDate: toDate || undefined };

  const load = async () => {
    if (rangeInvalid) return;
    setLoading(true);
    setError('');
    try {
      const res = await api.get<DashboardReport>('/reports/dashboard', { params });
      setReport(res.data);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fromDate, toDate]);

  const handleExportCsv = async () => {
    setExportError('');
    setExporting(true);
    try {
      const res = await api.get('/reports/export-csv', { params, responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([res.data], { type: 'text/csv;charset=utf-8' }));
      const a = document.createElement('a');
      a.href = url;
      const suffix = fromDate || toDate ? `${fromDate || 'dau'}_${toDate || 'nay'}` : new Date().toISOString().slice(0, 10);
      a.download = `bao-cao-dat-tour-${suffix}.csv`;
      a.click();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      setExportError(getErrorMessage(err, 'Không xuất được file CSV.'));
    } finally {
      setExporting(false);
    }
  };

  const filterBar = (
    <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-end gap-3">
      <div>
        <label className="text-xs font-semibold text-slate-600 block mb-1">Từ ngày (ngày đặt)</label>
        <input type="date" value={fromDate} max={toDate || undefined} onChange={(e) => setFromDate(e.target.value)} className="px-3 py-2 rounded-xl border border-slate-300 text-sm" />
      </div>
      <div>
        <label className="text-xs font-semibold text-slate-600 block mb-1">Đến ngày</label>
        <input type="date" value={toDate} min={fromDate || undefined} onChange={(e) => setToDate(e.target.value)} className="px-3 py-2 rounded-xl border border-slate-300 text-sm" />
      </div>
      {(fromDate || toDate) && (
        <button onClick={() => { setFromDate(''); setToDate(''); }} className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-sm font-medium inline-flex items-center gap-1.5">
          <RotateCcw className="w-4 h-4" /> Toàn bộ thời gian
        </button>
      )}
      {rangeInvalid && <span className="text-xs text-rose-600 font-medium">Ngày kết thúc phải sau ngày bắt đầu.</span>}
      <span className="text-xs text-slate-400 ml-auto">Doanh thu = tiền đã thu của các đơn không hoàn tiền.</span>
    </div>
  );

  if (error && !report) {
    return (
      <div className="p-10 text-center space-y-3">
        <p className="text-rose-600 text-sm">{error}</p>
        <button onClick={load} className="px-4 py-2 rounded-xl bg-sky-600 text-white text-sm font-semibold">Thử lại</button>
      </div>
    );
  }

  if (!report) {
    return <div className="p-10 text-center text-slate-500">Đang tải dữ liệu thống kê...</div>;
  }

  const kpis = [
    { label: 'Tổng doanh thu', value: formatVnd(report.totalRevenue), icon: TrendingUp, tone: 'bg-sky-50 text-sky-700' },
    { label: 'Tổng đơn đặt tour', value: String(report.totalBookings), icon: Ticket, tone: 'bg-indigo-50 text-indigo-700' },
    { label: 'Đơn đã xác nhận', value: String(report.confirmedBookings), icon: CheckCircle2, tone: 'bg-emerald-50 text-emerald-700' },
    { label: 'Đơn chờ thanh toán', value: String(report.pendingBookings), icon: Ticket, tone: 'bg-amber-50 text-amber-700' },
    { label: 'Đơn chờ hoàn tiền', value: `${report.pendingRefunds} (${formatVnd(report.pendingRefundAmount ?? 0)})`, icon: AlertCircle, tone: 'bg-orange-50 text-orange-700' },
    { label: 'Đơn xác nhận chưa thu tiền', value: String(report.confirmedUnpaidBookings ?? 0), icon: Wallet, tone: 'bg-rose-50 text-rose-700' },
    { label: 'Tài khoản khách hàng', value: String(report.totalCustomers), icon: Users, tone: 'bg-violet-50 text-violet-700' },
    { label: 'Tour đang hoạt động', value: String(report.activeTours), icon: Map, tone: 'bg-teal-50 text-teal-700' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">Báo cáo Thống kê Doanh thu &amp; Lượt đặt</h1>
          <p className="text-sm text-slate-500">Tổng hợp số liệu kinh doanh thực tế từ cơ sở dữ liệu</p>
        </div>
        <button
          onClick={handleExportCsv}
          disabled={exporting || rangeInvalid}
          className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center gap-2 shadow-sm"
        >
          <Download className="w-4 h-4" /> {exporting ? 'Đang xuất...' : 'Xuất báo cáo CSV (Excel)'}
        </button>
      </div>

      {filterBar}
      {exportError && <div className="p-3 rounded-xl bg-rose-50 text-rose-700 text-sm">{exportError}</div>}
      {error && <div className="p-3 rounded-xl bg-rose-50 text-rose-700 text-sm">{error}</div>}
      {loading && <div className="text-xs text-slate-400">Đang cập nhật số liệu...</div>}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {kpis.map((k) => (
          <div key={k.label} className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center gap-3.5">
            <div className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${k.tone}`}>
              <k.icon className="w-5 h-5" />
            </div>
            <div>
              <div className="text-xs text-slate-500">{k.label}</div>
              <div className="text-xl font-extrabold text-slate-900">{k.value}</div>
            </div>
          </div>
        ))}
      </div>

      {/* Chart */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6">
        <h2 className="font-bold text-slate-900 mb-4">Doanh thu theo tháng (6 tháng gần nhất, không phụ thuộc bộ lọc)</h2>
        <div className="h-72">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={report.monthlyStats}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="month" fontSize={12} />
              <YAxis fontSize={12} tickFormatter={(v) => `${Math.round(v / 1_000_000)}tr`} />
              <Tooltip formatter={(val: number) => formatVnd(val)} />
              <Bar dataKey="revenue" name="Doanh thu" fill="#0284c7" radius={[8, 8, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Top Tours */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="p-5 border-b border-slate-200">
          <h2 className="font-bold text-slate-900">Top Tour có doanh thu cao nhất</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs text-slate-500 uppercase">
              <tr>
                <th className="px-5 py-3">Tour du lịch</th>
                <th className="px-5 py-3">Điểm đến</th>
                <th className="px-5 py-3 text-right">Số đơn</th>
                <th className="px-5 py-3 text-right">Số khách</th>
                <th className="px-5 py-3 text-right">Doanh thu</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {report.topTours.length === 0 && (
                <tr><td colSpan={5} className="px-5 py-6 text-center text-slate-400">Chưa có doanh thu trong khoảng thời gian này.</td></tr>
              )}
              {report.topTours.map((t) => (
                <tr key={t.tourId} className="hover:bg-slate-50">
                  <td className="px-5 py-3 font-semibold text-slate-900">{t.tourTitle}</td>
                  <td className="px-5 py-3 text-slate-600">{t.destinationName}</td>
                  <td className="px-5 py-3 text-right font-medium">{t.bookingsCount}</td>
                  <td className="px-5 py-3 text-right font-medium">{t.totalGuests}</td>
                  <td className="px-5 py-3 text-right font-bold text-sky-700">{formatVnd(t.revenue)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
