import { LogOut, ShieldCheck } from 'lucide-react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import Button from './ui/Button';

export default function Navbar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const navLinkClass = ({ isActive }) =>
    `px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
      isActive
        ? 'bg-[#292F38] text-[#E8EDF3]'
        : 'text-[#B9C1CC] hover:text-[#E8EDF3] hover:bg-[#191D23]'
    }`;

  return (
    <header className="sticky top-0 z-30 border-b border-[#292F38] bg-[#101216]/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5 sm:px-6">
        <div className="flex items-center gap-7">
          <Link
            to="/"
            className="flex items-center gap-2.5 font-display text-lg font-bold tracking-tight text-[#E8EDF3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#769BCB] rounded-lg"
          >
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#769BCB]/40 bg-[#191D23] text-xs font-bold text-[#769BCB]">
              BV
            </span>
            <span>
              BYTE<span className="text-[#769BCB]">VOX</span>
            </span>
          </Link>

          <nav className="hidden items-center gap-1 sm:flex">
            <NavLink to="/" end className={navLinkClass}>
              Events
            </NavLink>
            {user && (
              <>
                <NavLink to="/reservations" className={navLinkClass}>
                  My Reservations
                </NavLink>
                <NavLink to="/bookings" className={navLinkClass}>
                  My Bookings
                </NavLink>
                {user.role === 'ADMIN' && (
                  <NavLink to="/admin" className={navLinkClass}>
                    <span className="inline-flex items-center gap-1.5">
                      <ShieldCheck className="h-3.5 w-3.5 text-[#769BCB]" />
                      Admin
                    </span>
                  </NavLink>
                )}
              </>
            )}
          </nav>
        </div>

        <div className="flex items-center gap-3">
          {user ? (
            <>
              <div className="hidden text-right sm:block">
                <p className="text-sm font-medium text-[#E8EDF3]">{user.name}</p>
                <p className="text-[11px] text-[#B9C1CC]/75">{user.email}</p>
              </div>
              <Button variant="ghost" size="sm" type="button" onClick={handleLogout}>
                <LogOut className="h-3.5 w-3.5" />
                <span>Log out</span>
              </Button>
            </>
          ) : (
            <div className="flex items-center gap-2">
              <Link
                to="/login"
                className="rounded-lg px-3.5 py-2 text-sm font-medium text-[#B9C1CC] transition-colors hover:bg-[#191D23] hover:text-[#E8EDF3]"
              >
                Sign in
              </Link>
              <Link
                to="/register"
                className="rounded-xl bg-[#769BCB] px-4 py-2 text-sm font-medium text-[#101216] transition-colors hover:bg-[#89add9]"
              >
                Register
              </Link>
            </div>
          )}
        </div>
      </div>

      {user && (
        <nav className="flex flex-wrap items-center gap-1.5 border-t border-[#292F38] px-4 py-2 sm:hidden">
          <NavLink to="/" end className={navLinkClass}>
            Events
          </NavLink>
          <NavLink to="/reservations" className={navLinkClass}>
            Reservations
          </NavLink>
          <NavLink to="/bookings" className={navLinkClass}>
            Bookings
          </NavLink>
          {user.role === 'ADMIN' && (
            <NavLink to="/admin" className={navLinkClass}>
              Admin
            </NavLink>
          )}
        </nav>
      )}
    </header>
  );
}
