import { useEffect, useState } from 'react';
import {
  LayoutDashboard,
  LogOut,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { InstallAppButton } from '@/components/InstallAppPrompt';
import { GlobalSearchModal } from '@/components/search/GlobalSearchModal';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/context/AuthContext';
import { cn } from '@/lib/utils';

export function AppLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [searchOpen, setSearchOpen] = useState(false);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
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
    <div className="min-h-screen bg-white text-[#111315]">
      <header className="sticky top-0 z-40 h-16 border-b border-[#E5E7EB] bg-white print:hidden">
        <div className="mx-auto flex h-full max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
          {/* Left: Brand Title */}
          <Link
            to="/"
            className="flex items-center text-[#111315] hover:opacity-90"
          >
            <div className="leading-tight">
              <span className="block text-base font-semibold tracking-tight">
                Vision+ Optician
              </span>
              <span className="block text-[10px] font-medium uppercase tracking-wider text-[#9CA3AF]">
                Counter &amp; Rx Desk
              </span>
            </div>
          </Link>

          {/* Center: Horizontal Navigation */}
          <nav className="hidden items-center gap-1 md:flex">
            <NavLink
              to="/"
              end
              className={({ isActive }) =>
                cn(
                  'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors',
                  isActive
                    ? 'bg-[#E6F6F4] text-[#2A9D8F]'
                    : 'text-[#6B7280] hover:bg-[#F6F8F9] hover:text-[#111315]'
                )
              }
            >
              <LayoutDashboard className="h-4 w-4" />
              Dashboard
            </NavLink>
            <NavLink
              to="/customers"
              end
              className={({ isActive }) =>
                cn(
                  'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors',
                  isActive
                    ? 'bg-[#E6F6F4] text-[#2A9D8F]'
                    : 'text-[#6B7280] hover:bg-[#F6F8F9] hover:text-[#111315]'
                )
              }
            >
              <Users className="h-4 w-4" />
              Customers
            </NavLink>
            {user?.role === 'OWNER' && (
              <>
                <NavLink
                  to="/staff"
                  end
                  className={({ isActive }) =>
                    cn(
                      'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors',
                      isActive
                        ? 'bg-[#E6F6F4] text-[#2A9D8F]'
                        : 'text-[#6B7280] hover:bg-[#F6F8F9] hover:text-[#111315]'
                    )
                  }
                >
                  <ShieldCheck className="h-4 w-4" />
                  Staff
                </NavLink>
                <NavLink
                  to="/settings"
                  end
                  className={({ isActive }) =>
                    cn(
                      'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors',
                      isActive
                        ? 'bg-[#E6F6F4] text-[#2A9D8F]'
                        : 'text-[#6B7280] hover:bg-[#F6F8F9] hover:text-[#111315]'
                    )
                  }
                >
                  <Settings className="h-4 w-4" />
                  Settings
                </NavLink>
              </>
            )}
          </nav>

          {/* Right: Search Trigger + New Customer + Install + User */}
          <div className="flex items-center gap-2.5">
            <InstallAppButton className="hidden h-9 sm:inline-flex" />

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setSearchOpen(true)}
              className="h-9 gap-2 border-[#E5E7EB] bg-[#F6F8F9] px-3 text-[#6B7280] hover:bg-white hover:text-[#111315]"
            >
              <Search className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Search customers</span>
              <kbd className="rounded border border-[#E5E7EB] bg-white px-1.5 py-0.5 font-mono text-[10px] text-[#9CA3AF]">
                /
              </kbd>
            </Button>

            <Button asChild size="sm" className="h-9 gap-1.5">
              <Link to="/customers/new">
                <Plus className="h-4 w-4" />
                <span>New Customer</span>
              </Link>
            </Button>

            {user && (
              <div className="flex items-center gap-2 border-l border-[#E5E7EB] pl-3">
                <div className="hidden text-right leading-tight lg:block">
                  <div className="text-xs font-medium text-[#111315]">
                    {user.name}
                  </div>
                  <Badge variant="teal" className="mt-0.5 text-[10px]">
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
                >
                  <LogOut className="h-4 w-4 text-[#6B7280]" />
                </Button>
              </div>
            )}
          </div>
        </div>
      </header>

      <nav className="flex items-center gap-1 overflow-x-auto border-b border-[#E5E7EB] bg-[#F6F8F9] px-4 py-2 md:hidden print:hidden">
        <NavLink
          to="/"
          end
          className={({ isActive }) =>
            cn(
              'inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-medium transition-colors',
              isActive
                ? 'bg-[#E6F6F4] text-[#2A9D8F]'
                : 'text-[#6B7280] hover:bg-white hover:text-[#111315]'
            )
          }
        >
          Dashboard
        </NavLink>
        <NavLink
          to="/customers"
          end
          className={({ isActive }) =>
            cn(
              'inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-medium transition-colors',
              isActive
                ? 'bg-[#E6F6F4] text-[#2A9D8F]'
                : 'text-[#6B7280] hover:bg-white hover:text-[#111315]'
            )
          }
        >
          Customers
        </NavLink>
        {user?.role === 'OWNER' && (
          <>
            <NavLink
              to="/staff"
              end
              className={({ isActive }) =>
                cn(
                  'inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-medium transition-colors',
                  isActive
                    ? 'bg-[#E6F6F4] text-[#2A9D8F]'
                    : 'text-[#6B7280] hover:bg-white hover:text-[#111315]'
                )
              }
            >
              Staff
            </NavLink>
            <NavLink
              to="/settings"
              end
              className={({ isActive }) =>
                cn(
                  'inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-medium transition-colors',
                  isActive
                    ? 'bg-[#E6F6F4] text-[#2A9D8F]'
                    : 'text-[#6B7280] hover:bg-white hover:text-[#111315]'
                )
              }
            >
              Settings
            </NavLink>
          </>
        )}
        <InstallAppButton variant="ghost" className="ml-auto shrink-0 sm:hidden" />
      </nav>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 print:max-w-none print:p-0">
        <Outlet />
      </main>

      <GlobalSearchModal open={searchOpen} onOpenChange={setSearchOpen} />
    </div>
  );
}
