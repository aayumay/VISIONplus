import { useEffect, useMemo, useState } from 'react';
import {
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  Receipt,
  Search,
  Settings,
  ShieldCheck,
  Users,
  X,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { InstallAppButton } from '@/components/InstallAppPrompt';
import { GlobalSearchModal } from '@/components/search/GlobalSearchModal';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/context/AuthContext';
import { cn } from '@/lib/utils';

interface NavItemConfig {
  to: string;
  label: string;
  icon: LucideIcon;
  ownerOnly?: boolean;
}

const NAV_ITEMS: NavItemConfig[] = [
  { to: '/counter', label: 'Counter', icon: Zap },
  { to: '/', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/customers', label: 'Customers', icon: Users },
  { to: '/invoices', label: 'Invoices', icon: Receipt },
  { to: '/masters', label: 'Masters', icon: Layers },
  { to: '/staff', label: 'Staff', icon: ShieldCheck, ownerOnly: true },
  { to: '/settings', label: 'Settings', icon: Settings, ownerOnly: true },
];

export function AppLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [searchOpen, setSearchOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  const isCounterRoute = pathname === '/counter';

  const visibleNavItems = useMemo(
    () =>
      NAV_ITEMS.filter((item) => !item.ownerOnly || user?.role === 'OWNER'),
    [user?.role]
  );

  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setSearchOpen(true);
        return;
      }

      if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey) {
        return;
      }

      const target = event.target as HTMLElement | null;
      const tagName = target?.tagName?.toLowerCase();
      const isEditable =
        tagName === 'input' ||
        tagName === 'textarea' ||
        tagName === 'select' ||
        target?.isContentEditable;

      if (isEditable) {
        return;
      }

      event.preventDefault();
      setSearchOpen(true);
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip bg-[#F8FAFC] text-[#111315] print:min-h-0 print:h-auto print:bg-white print:overflow-visible">
      <header className="sticky top-0 z-40 h-14 w-full max-w-full overflow-x-hidden border-b border-[#E5E7EB] bg-white sm:h-16 print:hidden">
        <div className="mx-auto flex h-full w-full min-w-0 max-w-7xl items-center justify-between gap-2 px-3 sm:px-4 lg:px-6">
          <Link
            to="/"
            className="flex min-w-0 shrink-0 items-center text-[#111315] hover:opacity-90"
          >
            <div className="min-w-0 leading-tight">
              <span className="block whitespace-nowrap text-sm font-semibold tracking-tight sm:text-base">
                Vision+ Optician
              </span>
              <span className="hidden whitespace-nowrap text-[9px] font-medium uppercase tracking-wider text-[#9CA3AF] 2xl:block">
                Counter &amp; Rx Desk
              </span>
            </div>
          </Link>

          <nav className="hidden min-w-0 items-center gap-1 min-[1150px]:flex xl:gap-1.5">
            {visibleNavItems.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end
                  className={({ isActive }) =>
                    cn(
                      'inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-[13px] font-medium transition-colors',
                      isActive
                        ? 'bg-[#E6F6F4] text-[#2A9D8F]'
                        : 'text-[#6B7280] hover:bg-[#F6F8F9] hover:text-[#111315]'
                    )
                  }
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  {item.label}
                </NavLink>
              );
            })}
          </nav>

          <div className="flex min-w-0 shrink-0 items-center gap-1 sm:gap-1.5">
            <InstallAppButton
              iconOnly
              className="hidden h-8 w-8 sm:inline-flex"
            />

            <Button
              type="button"
              variant="outline"
              size="icon"
              title="Search customers (Ctrl+K or /)"
              aria-label="Search customers"
              onClick={() => setSearchOpen(true)}
              className="h-8 w-8 shrink-0 border-[#E5E7EB] bg-[#F6F8F9] text-[#6B7280] hover:bg-white hover:text-[#111315]"
            >
              <Search className="h-3.5 w-3.5" />
            </Button>

            {!isCounterRoute && (
              <Button
                asChild
                size="sm"
                className="hidden h-8 shrink-0 px-2.5 text-xs sm:inline-flex sm:gap-1 2xl:px-3"
              >
                <Link
                  to="/customers/new"
                  aria-label="New Customer"
                  title="New Customer"
                >
                  <Plus className="h-3.5 w-3.5 shrink-0" />
                  <span className="2xl:hidden">New</span>
                  <span className="hidden 2xl:inline">New Customer</span>
                </Link>
              </Button>
            )}

            {user && (
              <div className="flex min-w-0 shrink-0 items-center gap-1.5 border-l border-[#E5E7EB] pl-1.5 sm:pl-2">
                <div className="hidden min-w-0 text-right leading-tight sm:block">
                  <div className="max-w-[110px] truncate text-xs font-medium text-[#111315]">
                    {user.name}
                  </div>
                  <Badge variant="teal" className="mt-0.5 px-1.5 py-0 text-[9px]">
                    {user.role}
                  </Badge>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={handleLogout}
                  title="Sign out"
                  aria-label="Sign out"
                  className="h-8 w-8 shrink-0"
                >
                  <LogOut className="h-4 w-4 text-[#6B7280]" />
                </Button>
              </div>
            )}

            <Button
              type="button"
              variant="outline"
              size="icon"
              onClick={() => setMenuOpen((prev) => !prev)}
              aria-label={menuOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={menuOpen}
              className="h-8 w-8 shrink-0 border-[#E5E7EB] text-[#6B7280] hover:text-[#111315] min-[1150px]:hidden"
            >
              {menuOpen ? (
                <X className="h-4 w-4" />
              ) : (
                <Menu className="h-4 w-4" />
              )}
            </Button>
          </div>
        </div>
      </header>

      {menuOpen && (
        <nav className="border-b border-[#E5E7EB] bg-white px-3 py-2.5 min-[1150px]:hidden print:hidden">
          <div className="mx-auto flex w-full min-w-0 max-w-7xl flex-wrap items-center gap-1.5">
            {visibleNavItems.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end
                  onClick={() => setMenuOpen(false)}
                  className={({ isActive }) =>
                    cn(
                      'inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors',
                      isActive
                        ? 'bg-[#E6F6F4] text-[#2A9D8F]'
                        : 'bg-[#F8FAFC] text-[#6B7280] hover:bg-[#F6F8F9] hover:text-[#111315]'
                    )
                  }
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  {item.label}
                </NavLink>
              );
            })}

            {!isCounterRoute && (
              <Link
                to="/customers/new"
                onClick={() => setMenuOpen(false)}
                className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg bg-[#111315] px-2.5 py-1.5 text-xs font-medium text-white sm:hidden"
              >
                <Plus className="h-3.5 w-3.5" />
                New Customer
              </Link>
            )}

            <InstallAppButton
              variant="outline"
              className="h-7 shrink-0 px-2.5 text-xs sm:hidden"
            />
          </div>
        </nav>
      )}

      <main className="mx-auto w-full min-w-0 max-w-7xl px-3 py-4 sm:px-4 sm:py-5 lg:px-6 print:max-w-none print:p-0 print:m-0">
        <Outlet />
      </main>

      <GlobalSearchModal open={searchOpen} onOpenChange={setSearchOpen} />
    </div>
  );
}
