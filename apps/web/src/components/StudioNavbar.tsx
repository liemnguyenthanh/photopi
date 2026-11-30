'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Aperture, Bell, CreditCard, LogOut, Users } from 'lucide-react';
import type { AuthUserDto } from '@photopi/contracts';
import { clearToken } from '@/lib/api';

interface StudioNavbarProps {
  user?: AuthUserDto | null;
  rightSlot?: React.ReactNode;
}

export function StudioNavbar({ user, rightSlot }: StudioNavbarProps) {
  const router = useRouter();

  const handleLogout = () => {
    clearToken();
    router.push('/login');
  };

  return (
    <header className="sticky top-0 z-30 border-b border-zinc-800/80 bg-zinc-950/85 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <Link
          href={user ? '/dashboard' : '/'}
          className="flex items-center gap-2.5 text-zinc-100 transition hover:text-amber-400"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-400">
            <Aperture className="h-5 w-5" />
          </span>
          <span className="text-lg font-semibold tracking-tight">PhotoPi</span>
        </Link>

        <div className="flex items-center gap-3">
          {user && (
            <>
              <Link
                href="/dashboard/team"
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-300 transition hover:border-zinc-700 hover:bg-zinc-800 hover:text-white"
              >
                <Users className="h-3.5 w-3.5 text-amber-400" />
                <span>Nhóm</span>
              </Link>
              <Link
                href="/dashboard/notifications"
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-300 transition hover:border-zinc-700 hover:bg-zinc-800 hover:text-white"
              >
                <Bell className="h-3.5 w-3.5 text-amber-400" />
                <span>Thông báo</span>
              </Link>
              <Link
                href="/dashboard/billing"
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-300 transition hover:border-zinc-700 hover:bg-zinc-800 hover:text-white"
              >
                <CreditCard className="h-3.5 w-3.5 text-amber-400" />
                <span>Thanh toán</span>
              </Link>
            </>
          )}
          {rightSlot}
          {user && (
            <div className="flex items-center gap-3 pl-2 border-l border-zinc-800">
              <div className="hidden sm:block text-right">
                <p className="text-sm font-medium text-zinc-200 leading-none">
                  {user.name}
                </p>
                <p className="text-xs text-zinc-500 mt-1">{user.email}</p>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-300 transition hover:border-zinc-700 hover:bg-zinc-800 hover:text-white"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Đăng xuất</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
