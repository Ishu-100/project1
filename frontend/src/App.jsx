import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import AdminRoute from './components/AdminRoute';
import Footer from './components/Footer';
import Navbar from './components/Navbar';
import ProtectedRoute from './components/ProtectedRoute';
import { AuthProvider } from './context/AuthContext';
import AdminDashboardPage from './pages/AdminDashboardPage';
import BookingDetailPage from './pages/BookingDetailPage';
import BookingsPage from './pages/BookingsPage';
import CheckoutPage from './pages/CheckoutPage';
import EventDetailPage from './pages/EventDetailPage';
import EventOverviewPage from './pages/EventOverviewPage';
import EventsPage from './pages/EventsPage';
import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';
import ReservationsPage from './pages/ReservationsPage';

function LegacyLightSurface({ children }) {
  return (
    <div className="flow-root min-h-[calc(100vh-11rem)] bg-slate-50 text-slate-900">
      {children}
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <div className="flex min-h-screen flex-col bg-[#101216] text-[#E8EDF3]">
          <Navbar />
          <main className="flex-1">
            <Routes>
              <Route path="/" element={<EventsPage />} />
              <Route
                path="/login"
                element={
                  <LegacyLightSurface>
                    <LoginPage />
                  </LegacyLightSurface>
                }
              />
              <Route
                path="/register"
                element={
                  <LegacyLightSurface>
                    <RegisterPage />
                  </LegacyLightSurface>
                }
              />
              <Route path="/events/:eventId" element={<EventOverviewPage />} />
              <Route
                path="/events/:eventId/seats"
                element={
                  <LegacyLightSurface>
                    <EventDetailPage />
                  </LegacyLightSurface>
                }
              />
              <Route
                path="/checkout/:reservationId"
                element={
                  <ProtectedRoute>
                    <LegacyLightSurface>
                      <CheckoutPage />
                    </LegacyLightSurface>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/reservations"
                element={
                  <ProtectedRoute>
                    <LegacyLightSurface>
                      <ReservationsPage />
                    </LegacyLightSurface>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/bookings"
                element={
                  <ProtectedRoute>
                    <LegacyLightSurface>
                      <BookingsPage />
                    </LegacyLightSurface>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/bookings/:bookingId"
                element={
                  <ProtectedRoute>
                    <LegacyLightSurface>
                      <BookingDetailPage />
                    </LegacyLightSurface>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin"
                element={
                  <AdminRoute>
                    <LegacyLightSurface>
                      <AdminDashboardPage />
                    </LegacyLightSurface>
                  </AdminRoute>
                }
              />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </main>
          <Footer />
        </div>
      </BrowserRouter>
    </AuthProvider>
  );
}
