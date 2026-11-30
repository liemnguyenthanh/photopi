'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Aperture,
  Bell,
  CreditCard,
  LogOut,
  Menu,
  Users,
  X,
} from 'lucide-react';
import type { AuthUserDto } from '@photopi/contracts';
import { clearToken } from '@/lib/api';

interface StudioNavbarProps {
  user?: AuthUserDto | null;
  rightSlot?: React.ReactNode;
}

const navItems = [
  { href: '/dashboard/team', label: 'Nhóm', Icon: Users },
  { href: '/dashboard/notifications', label: 'Thông báo', Icon: Bell },
  { href: '/dashboard/billing', label: 'Thanh toán', Icon: CreditCard },
];

export function StudioNavbar({ user, rightSlot }: StudioNavbarProps) {
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);

  const handleLogout = () => {
    clearToken();
    router.push('/login');
  };

  return (
    <header className="sticky top-0 z-30 border-b border-zinc-800/80 bg-zinc-950/95 shadow-lg shadow-black/10 backdrop-blur-md">
      <div className="mx-auto flex min-h-16 max-w-7xl items-center justify-between gap-3 px-3 sm:px-6 lg:px-8">
        <Link
          href={user ? '/dashboard' : '/'}
          className="flex shrink-0 items-center gap-2 text-zinc-100 transition hover:text-amber-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 focus-visible:ring-offset-2 focus-visible:ring-offset-zinc-950"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-amber-500/30 bg-amber-500/15 text-amber-400">
            <Aperture className="h-5 w-5" aria-hidden="true" />
          </span>
          <span className="text-base font-semibold tracking-tight sm:text-lg">
            PhotoPi
          </span>
        </Link>

        <div className="flex min-w-0 items-center gap-2 sm:gap-3">
          {user && (
            <nav
              aria-label="Điều hướng chính"
              className="hidden items-center gap-2 lg:flex"
            >
              {navItems.map(({ href, label, Icon }) => (
                <Link
                  key={href}
                  href={href}
                  className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-transparent px-3 text-sm font-medium text-zinc-300 transition hover:border-zinc-800 hover:bg-zinc-900 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
                >
                  <Icon className="h-4 w-4 text-amber-400" aria-hidden="true" />
                  <span>{label}</span>
                </Link>
              ))}
            </nav>
          )}

          {rightSlot && <div className="shrink-0">{rightSlot}</div>}

          {user && (
            <>
              <div className="hidden border-l border-zinc-800 pl-3 xl:block">
                <p className="max-w-40 truncate text-right text-sm font-medium leading-none text-zinc-200">
                  {user.name}
                </p>
                <p className="mt-1 max-w-40 truncate text-right text-xs text-zinc-500">
                  {user.email}
                </p>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                aria-label="Đăng xuất"
                className="hidden min-h-10 shrink-0 items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-900 px-3 text-sm font-medium text-zinc-300 transition hover:border-zinc-700 hover:bg-zinc-800 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 lg:inline-flex"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                <span className="hidden xl:inline">Đăng xuất</span>
              </button>
              <button
                type="button"
                onClick={() => setMenuOpen((open) => !open)}
                aria-expanded={menuOpen}
                aria-controls="mobile-navigation"
                aria-label={menuOpen ? 'Đóng menu' : 'Mở menu'}
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 text-zinc-200 transition hover:bg-zinc-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 lg:hidden"
              >
                {menuOpen ? (
                  <X className="h-5 w-5" />
                ) : (
                  <Menu className="h-5 w-5" />
                )}
              </button>
            </>
          )}
        </div>
      </div>

      {user && menuOpen && (
        <nav
          id="mobile-navigation"
          aria-label="Điều hướng chính"
          className="border-t border-zinc-800/80 bg-zinc-950 px-3 pb-3 pt-2 sm:px-6 lg:hidden"
        >
          <div className="mx-auto grid max-w-7xl gap-1">
            <div className="mb-1 border-b border-zinc-800 px-3 py-3 lg:hidden">
              <p className="truncate text-sm font-medium text-zinc-100">
                {user.name}
              </p>
              <p className="mt-1 truncate text-xs text-zinc-500">
                {user.email}
              </p>
            </div>
            {navItems.map(({ href, label, Icon }) => (
              <Link
                key={href}
                href={href}
                onClick={() => setMenuOpen(false)}
                className="flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium text-zinc-300 transition hover:bg-zinc-900 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
              >
                <Icon className="h-4 w-4 text-amber-400" aria-hidden="true" />
                <span>{label}</span>
              </Link>
            ))}
            <button
              type="button"
              onClick={handleLogout}
              className="flex min-h-11 items-center gap-3 rounded-lg px-3 text-left text-sm font-medium text-zinc-300 transition hover:bg-zinc-900 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <span>Đăng xuất</span>
            </button>
          </div>
        </nav>
      )}
    </header>
  );
}
