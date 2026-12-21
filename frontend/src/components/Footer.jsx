import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export default function Footer() {
  const { user } = useAuth();

  return (
    <footer className="border-t border-[#292F38] bg-[#101216] text-[#B9C1CC]">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-10 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div>
          <Link to="/" className="font-display text-base font-semibold tracking-tight text-[#E8EDF3]">
            BYTE<span className="text-[#769BCB]">VOX</span>
          </Link>
          <p className="mt-1.5 text-xs text-[#B9C1CC]/75">
            Precision seat reservations with real-time availability and atomic booking guarantees.
          </p>
        </div>

        <nav className="flex flex-wrap items-center gap-5 text-xs font-medium">
          <Link to="/" className="transition-colors hover:text-[#E8EDF3]">
            Events
          </Link>
          {user ? (
            <>
              <Link to="/reservations" className="transition-colors hover:text-[#E8EDF3]">
                My Reservations
              </Link>
              <Link to="/bookings" className="transition-colors hover:text-[#E8EDF3]">
                My Bookings
              </Link>
              {user.role === 'ADMIN' && (
                <Link to="/admin" className="transition-colors hover:text-[#769BCB]">
                  Admin Console
                </Link>
              )}
            </>
          ) : (
            <>
              <Link to="/login" className="transition-colors hover:text-[#E8EDF3]">
                Sign in
              </Link>
              <Link to="/register" className="transition-colors hover:text-[#E8EDF3]">
                Register
              </Link>
            </>
          )}
        </nav>
      </div>
    </footer>
  );
}
