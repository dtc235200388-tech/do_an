import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { Navbar } from './components/Navbar';
import { Footer } from './components/Footer';
import { ChatbotWidget } from './components/ChatbotWidget';
import { HomePage } from './pages/customer/HomePage';
import { ToursPage } from './pages/customer/ToursPage';
import { TourDetailPage } from './pages/customer/TourDetailPage';
import { CheckoutPage } from './pages/customer/CheckoutPage';
import { PaymentResultPage, VnPaySandboxPage } from './pages/customer/PaymentPages';
import { MyBookingsPage } from './pages/customer/MyBookingsPage';
import { ForgotPasswordPage, LoginPage, RegisterPage, ResetPasswordPage } from './pages/customer/AuthPages';
import { ProfilePage } from './pages/customer/ProfilePage';
import { NotFoundPage } from './pages/NotFoundPage';
import { RequireAuth } from './components/RequireAuth';
import { AdminDestinationsPage } from './pages/admin/AdminDestinationsPage';
import { AdminLayout } from './pages/admin/AdminLayout';
import { AdminDashboardPage } from './pages/admin/AdminDashboardPage';
import { AdminToursPage } from './pages/admin/AdminToursPage';
import { AdminBookingsPage } from './pages/admin/AdminBookingsPage';
import { AdminPromotionsPage, AdminUsersPage } from './pages/admin/AdminPromotionsUsersPage';

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <div className="min-h-screen flex flex-col">
          <Navbar />
          <div className="flex-1">
            <Routes>
              <Route path="/" element={<HomePage />} />
              <Route path="/tours" element={<ToursPage />} />
              <Route path="/tours/:slug" element={<TourDetailPage />} />
              <Route path="/checkout" element={<RequireAuth><CheckoutPage /></RequireAuth>} />
              <Route path="/vnpay-sandbox" element={<RequireAuth><VnPaySandboxPage /></RequireAuth>} />
              <Route path="/payment/vnpay-return" element={<PaymentResultPage />} />
              <Route path="/my-bookings" element={<RequireAuth><MyBookingsPage /></RequireAuth>} />
              <Route path="/profile" element={<RequireAuth><ProfilePage /></RequireAuth>} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/register" element={<RegisterPage />} />
              <Route path="/forgot-password" element={<ForgotPasswordPage />} />
              <Route path="/reset-password" element={<ResetPasswordPage />} />

              <Route path="/admin" element={<AdminLayout />}>
                <Route index element={<AdminDashboardPage />} />
                <Route path="tours" element={<AdminToursPage />} />
                <Route path="destinations" element={<AdminDestinationsPage />} />
                <Route path="bookings" element={<AdminBookingsPage />} />
                <Route path="promotions" element={<AdminPromotionsPage />} />
                <Route path="users" element={<AdminUsersPage />} />
              </Route>

              <Route path="*" element={<NotFoundPage />} />
            </Routes>
          </div>
          <Footer />
          <ChatbotWidget />
        </div>
      </BrowserRouter>
    </AuthProvider>
  );
}
