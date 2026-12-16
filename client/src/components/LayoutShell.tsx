import { useState, type ReactNode } from 'react';
import {
  Building2,
  FilePlus2,
  Files,
  LayoutDashboard,
  LayoutTemplate,
  LogOut,
  Menu,
  Settings,
  UploadCloud,
  Users,
  X,
} from 'lucide-react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { BRAND_COLORS } from '@phoenix/document-template/tokens';
import { useAuth } from '../context/AuthContext';

interface NavItem {
  to: string;
  label: string;
  icon: ReactNode;
  adminOnly?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { to: '/dashboard', label: 'Dashboard', icon: <LayoutDashboard className="w-5 h-5" /> },
  { to: '/quotations/new', label: 'Create Quotation', icon: <FilePlus2 className="w-5 h-5" /> },
  { to: '/quotations', label: 'All Quotations', icon: <Files className="w-5 h-5" /> },
  { to: '/quotations/import', label: 'Bulk Import', icon: <UploadCloud className="w-5 h-5" /> },
  { to: '/clients', label: 'Clients', icon: <Users className="w-5 h-5" /> },
  { to: '/properties', label: 'Properties', icon: <Building2 className="w-5 h-5" /> },
  {
    to: '/templates',
    label: 'Templates',
    icon: <LayoutTemplate className="w-5 h-5" />,
    adminOnly: true,
  },
  {
    to: '/settings',
    label: 'Settings',
    icon: <Settings className="w-5 h-5" />,
    adminOnly: true,
  },
];

export function LayoutShell() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const visibleItems = NAV_ITEMS.filter(
    (item) => !item.adminOnly || user?.role === 'admin',
  );

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  const renderLinks = (onClickItem?: () => void) =>
    visibleItems.map((item) => (
      <NavLink
        key={item.to}
        to={item.to}
        end={item.to === '/quotations'}
        onClick={onClickItem}
        className={({ isActive }) =>
          `flex items-center gap-3 px-3.5 min-h-[44px] rounded-lg text-sm font-medium transition-colors ${
            isActive
              ? 'bg-[#17365D] text-white'
              : 'text-slate-700 hover:bg-slate-100'
          }`
        }
      >
        {item.icon}
        <span>{item.label}</span>
      </NavLink>
    ));

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col md:flex-row overflow-x-hidden">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:w-64 md:flex-col md:fixed md:inset-y-0 bg-white border-r border-slate-200">
        <div
          className="px-5 py-4 text-white"
          style={{ backgroundColor: BRAND_COLORS.navy }}
        >
          <p className="text-[11px] uppercase tracking-wider text-slate-200">Phoenix Aura</p>
          <p className="text-base font-bold leading-tight">Quotation Generator</p>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto" aria-label="Main navigation">
          {renderLinks()}
        </nav>

        <div className="p-3 border-t border-slate-200 space-y-2">
          <div className="px-2">
            <p className="text-sm font-semibold text-slate-900 truncate">{user?.name}</p>
            <p className="text-xs text-slate-500 capitalize">{user?.role}</p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center gap-2.5 px-3 min-h-[44px] rounded-lg text-sm font-medium text-red-600 hover:bg-red-50 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Mobile Top Header */}
      <header
        className="md:hidden sticky top-0 z-30 flex items-center justify-between px-4 min-h-[56px] text-white shadow-sm"
        style={{ backgroundColor: BRAND_COLORS.navy }}
      >
        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          aria-label="Open navigation menu"
          className="min-w-[44px] min-h-[44px] -ml-2 flex items-center justify-center rounded-lg"
        >
          <Menu className="w-6 h-6" />
        </button>
        <span className="text-sm font-bold truncate">Phoenix Aura Quotations</span>
        <span className="text-xs uppercase px-2 py-0.5 rounded bg-white/15">{user?.role}</span>
      </header>

      {/* Mobile Slide-Out Drawer */}
      {drawerOpen ? (
        <div className="md:hidden fixed inset-0 z-40 flex">
          <div
            className="fixed inset-0 bg-slate-900/50"
            onClick={() => setDrawerOpen(false)}
            aria-hidden="true"
          />
          <div className="relative w-72 max-w-[85vw] bg-white h-full flex flex-col shadow-xl z-50">
            <div
              className="px-4 py-3.5 text-white flex items-center justify-between"
              style={{ backgroundColor: BRAND_COLORS.navy }}
            >
              <div>
                <p className="text-xs text-slate-200">Phoenix Aura</p>
                <p className="text-sm font-bold">{user?.name}</p>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close navigation menu"
                className="min-w-[44px] min-h-[44px] flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
              {renderLinks(() => setDrawerOpen(false))}
            </nav>
            <div className="p-3 border-t border-slate-200">
              <button
                type="button"
                onClick={handleLogout}
                className="w-full flex items-center gap-2.5 px-3 min-h-[44px] rounded-lg text-sm font-medium text-red-600 hover:bg-red-50"
              >
                <LogOut className="w-4 h-4" />
                <span>Sign Out</span>
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Main Content */}
      <main className="flex-1 md:pl-64 pb-20 md:pb-8 min-w-0">
        <div className="max-w-7xl mx-auto p-4 md:p-6">
          <Outlet />
        </div>
      </main>

      {/* Mobile Quick Bottom Bar */}
      <nav
        aria-label="Mobile quick navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-20 bg-white border-t border-slate-200 grid grid-cols-4"
      >
        {visibleItems.slice(0, 4).map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === '/quotations'}
            className={({ isActive }) =>
              `flex flex-col items-center justify-center min-h-[56px] px-1 text-[11px] font-medium ${
                isActive ? 'text-[#17365D] font-bold' : 'text-slate-500'
              }`
            }
          >
            {item.icon}
            <span className="truncate max-w-full mt-0.5">{item.label.split(' ')[0]}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
