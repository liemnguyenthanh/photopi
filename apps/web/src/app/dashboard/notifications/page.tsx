'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  ArrowLeft,
  Bell,
  Check,
  CheckCheck,
  ExternalLink,
  Loader2,
  Trash2,
  X,
} from 'lucide-react';
import {
  ApiClientError,
  clearToken,
  deleteNotification,
  getErrorMessage,
  getMe,
  getToken,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  type AuthUserDto,
  type NotificationDto,
} from '@/lib/api';
import { StudioNavbar } from '@/components/StudioNavbar';

function formatTimestamp(iso: string): string {
  return new Date(iso).toLocaleString('vi-VN', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function formatTypeLabel(type: string): string {
  return type
    .replace(/[_-]+/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function translateNotificationType(type: string): string {
  const labels: Record<string, string> = {
    WORKSPACE_INVITATION: 'Lời mời tham gia nhóm',
    DOMAIN_VERIFIED: 'Tên miền đã xác minh',
    SELECTION_SUBMITTED: 'Khách hàng đã chọn ảnh',
    COMMENT_ADDED: 'Bình luận mới',
    ALBUM_APPROVED: 'Album đã được duyệt',
    REVIEW_REQUESTED: 'Yêu cầu duyệt album',
    APPROVAL_DECISION: 'Kết quả duyệt album',
    REVISION_CREATED: 'Phiên bản album mới',
  };
  return labels[type] || formatTypeLabel(type);
}

function translateNotificationTitle(title: string): string {
  const titles: Record<string, string> = {
    'Workspace Invitation': 'Lời mời tham gia không gian làm việc',
    'Custom Domain Verified': 'Tên miền riêng đã xác minh',
    'Selection submitted': 'Khách hàng đã gửi lựa chọn ảnh',
    'New comment': 'Bình luận mới',
    'Album approved': 'Album đã được duyệt',
    'Review requested': 'Yêu cầu duyệt album',
    'Album submitted for review': 'Album đã được gửi để duyệt',
    'Changes requested on album': 'Album cần được chỉnh sửa',
  };
  return titles[title] || title.replace(/^New revision v/, 'Phiên bản mới v');
}

function translateNotificationMessage(message: string): string {
  const roleLabels: Record<string, string> = {
    OWNER: 'Chủ sở hữu',
    ADMIN: 'Quản trị viên',
    MEMBER: 'Thành viên',
    REVIEWER: 'Người duyệt ảnh',
  };
  const invitation = message.match(
    /^You have been invited to join a workspace as (.+)\.$/,
  );
  if (invitation) {
    return `Bạn được mời tham gia không gian làm việc với vai trò ${roleLabels[invitation[1]] || invitation[1]}.`;
  }
  const reviewer = message.match(/^You were added as a reviewer for "(.+)"\.$/);
  if (reviewer)
    return `Bạn đã được thêm làm người duyệt album “${reviewer[1]}”.`;
  const reviewReady = message.match(/^"(.+)" is ready for your review\.$/);
  if (reviewReady) return `Album “${reviewReady[1]}” đang chờ bạn duyệt.`;
  const approved = message.match(/^(.+) approved "(.+)"\.$/);
  if (approved) return `${approved[1]} đã duyệt album “${approved[2]}”.`;
  const changesRequested = message.match(
    /^(.+) requested changes on "(.+)"\.$/,
  );
  if (changesRequested)
    return `${changesRequested[1]} đã yêu cầu chỉnh sửa album “${changesRequested[2]}”.`;
  const selection = message.match(/^Client submitted (\d+) photos?$/);
  if (selection) return `Khách hàng đã gửi lựa chọn gồm ${selection[1]} ảnh.`;
  const domain = message.match(/^Custom domain (.+) has been verified\.$/);
  if (domain) return `Tên miền riêng ${domain[1]} đã được xác minh.`;
  const revision = message.match(/^Revision "(.+)" was created for "(.+)"\.$/);
  if (revision)
    return `Đã tạo phiên bản “${revision[1]}” cho album “${revision[2]}”.`;
  if (message === 'Your album was approved')
    return 'Album của bạn đã được duyệt.';
  return message;
}

export default function NotificationsPage() {
  const router = useRouter();

  const [user, setUser] = useState<AuthUserDto | null>(null);
  const [items, setItems] = useState<NotificationDto[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [unreadOnly, setUnreadOnly] = useState(false);

  const [bootstrapping, setBootstrapping] = useState(true);
  const [loadingList, setLoadingList] = useState(false);
  const [markingAll, setMarkingAll] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fetchNotifications = useCallback(async (onlyUnread: boolean) => {
    setLoadingList(true);
    try {
      const res = await listNotifications({ unreadOnly: onlyUnread });
      setItems(res.items);
      setUnreadCount(res.unreadCount);
    } catch (err) {
      setError(getErrorMessage(err, 'Không thể tải thông báo.'));
    } finally {
      setLoadingList(false);
    }
  }, []);

  useEffect(() => {
    const token = getToken();
    if (!token) {
      router.replace('/login');
      return;
    }

    let cancelled = false;
    async function bootstrap() {
      try {
        const [me, notifRes] = await Promise.all([
          getMe(),
          listNotifications({ unreadOnly: false }),
        ]);
        if (cancelled) return;
        setUser(me);
        setItems(notifRes.items);
        setUnreadCount(notifRes.unreadCount);
      } catch (err) {
        if (cancelled) return;
        if (err instanceof ApiClientError && err.statusCode === 401) {
          clearToken();
          router.replace('/login');
          return;
        }
        setError(getErrorMessage(err, 'Không thể tải thông báo.'));
      } finally {
        if (!cancelled) setBootstrapping(false);
      }
    }

    void bootstrap();
    return () => {
      cancelled = true;
    };
  }, [router]);

  const handleToggleFilter = async (nextUnreadOnly: boolean) => {
    setUnreadOnly(nextUnreadOnly);
    setError(null);
    await fetchNotifications(nextUnreadOnly);
  };

  const handleMarkRead = async (notification: NotificationDto) => {
    if (notification.isRead) return;
    setBusyId(notification.id);
    setError(null);
    try {
      const updated = await markNotificationRead(notification.id);
      setItems((prev) =>
        unreadOnly
          ? prev.filter((item) => item.id !== notification.id)
          : prev.map((item) => (item.id === notification.id ? updated : item)),
      );
      setUnreadCount((prev) => Math.max(0, prev - 1));
    } catch (err) {
      setError(getErrorMessage(err, 'Không thể đánh dấu thông báo đã đọc.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleMarkAllRead = async () => {
    setMarkingAll(true);
    setError(null);
    try {
      await markAllNotificationsRead();
      if (unreadOnly) {
        setItems([]);
      } else {
        const now = new Date().toISOString();
        setItems((prev) =>
          prev.map((item) => ({
            ...item,
            isRead: true,
            readAt: item.readAt || now,
          })),
        );
      }
      setUnreadCount(0);
    } catch (err) {
      setError(
        getErrorMessage(err, 'Không thể đánh dấu tất cả thông báo đã đọc.'),
      );
    } finally {
      setMarkingAll(false);
    }
  };

  const handleDelete = async (notification: NotificationDto) => {
    setBusyId(notification.id);
    setError(null);
    try {
      await deleteNotification(notification.id);
      setItems((prev) => prev.filter((item) => item.id !== notification.id));
      if (!notification.isRead) {
        setUnreadCount((prev) => Math.max(0, prev - 1));
      }
    } catch (err) {
      setError(getErrorMessage(err, 'Không thể xóa thông báo.'));
    } finally {
      setBusyId(null);
    }
  };

  if (bootstrapping) {
    return (
      <div className="min-h-screen bg-zinc-950 flex items-center justify-center">
        <div className="flex items-center gap-3 text-zinc-400">
          <Loader2 className="h-5 w-5 animate-spin text-amber-400" />
          <span className="text-sm">Đang tải thông báo...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100">
      <StudioNavbar
        user={user}
        rightSlot={
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-300 transition hover:border-zinc-700 hover:bg-zinc-800 hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Quay lại album</span>
          </Link>
        }
      />

      <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:px-8">
        {/* Header */}
        <div className="flex flex-col gap-4 border-b border-zinc-800/80 pb-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-400">
              <Bell className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2.5">
                <h1 className="text-2xl font-semibold tracking-tight text-white">
                  Thông báo
                </h1>
                <span className="inline-flex items-center rounded-full border border-amber-500/30 bg-amber-500/15 px-2.5 py-0.5 text-xs font-semibold text-amber-300">
                  {unreadCount} chưa đọc
                </span>
              </div>
              <p className="mt-1 text-sm text-zinc-400">
                Cập nhật lời mời nhóm, đánh giá album và hoạt động trong không
                gian làm việc.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="inline-flex rounded-xl border border-zinc-800 bg-zinc-900 p-1">
              <button
                type="button"
                onClick={() => handleToggleFilter(false)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  !unreadOnly
                    ? 'bg-amber-500 text-zinc-950'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Tất cả
              </button>
              <button
                type="button"
                onClick={() => handleToggleFilter(true)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  unreadOnly
                    ? 'bg-amber-500 text-zinc-950'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Chưa đọc
              </button>
            </div>

            <button
              type="button"
              onClick={handleMarkAllRead}
              disabled={markingAll || unreadCount === 0}
              className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 py-2 text-xs font-medium text-zinc-200 transition hover:border-zinc-700 hover:bg-zinc-800 disabled:opacity-50"
            >
              {markingAll ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-400" />
              ) : (
                <CheckCheck className="h-3.5 w-3.5 text-amber-400" />
              )}
              <span>Đánh dấu tất cả đã đọc</span>
            </button>
          </div>
        </div>

        {/* Error banner */}
        {error && (
          <div className="mt-6 flex items-center justify-between rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
            <button
              type="button"
              onClick={() => setError(null)}
              className="ml-4 rounded-lg p-1 text-red-300/70 hover:bg-white/5 hover:text-red-200"
              aria-label="Đóng thông báo lỗi"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Notifications list */}
        <div className="mt-6">
          {loadingList ? (
            <div className="flex items-center justify-center py-16 text-zinc-400">
              <Loader2 className="mr-2.5 h-5 w-5 animate-spin text-amber-400" />
              <span className="text-sm">Đang tải thông báo...</span>
            </div>
          ) : items.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-zinc-800 bg-zinc-900/40 px-6 py-16 text-center">
              <Bell className="mx-auto h-8 w-8 text-zinc-600" />
              <h2 className="mt-3 text-sm font-medium text-zinc-200">
                {unreadOnly
                  ? 'Không có thông báo chưa đọc'
                  : 'Chưa có thông báo nào'}
              </h2>
              <p className="mt-1 text-xs text-zinc-500">
                {unreadOnly
                  ? 'Bạn đã xem hết thông báo mới.'
                  : 'Hoạt động từ không gian làm việc và album sẽ hiển thị tại đây.'}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {items.map((notification) => {
                const isBusy = busyId === notification.id;
                return (
                  <article
                    key={notification.id}
                    className={`rounded-2xl border p-4 transition ${
                      notification.isRead
                        ? 'border-zinc-800/80 bg-zinc-900/40'
                        : 'border-amber-500/30 bg-zinc-900/80 shadow-[0_0_0_1px_rgba(245,158,11,0.08)]'
                    }`}
                  >
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          {!notification.isRead && (
                            <span
                              className="h-2 w-2 rounded-full bg-amber-400"
                              aria-label="Chưa đọc"
                            />
                          )}
                          <span className="rounded-md border border-zinc-700/80 bg-zinc-800 px-2 py-0.5 text-[11px] font-medium text-zinc-300">
                            {translateNotificationType(notification.type)}
                          </span>
                          <span className="text-xs text-zinc-500">
                            {formatTimestamp(notification.createdAt)}
                          </span>
                        </div>

                        <h3 className="mt-2 text-sm font-semibold text-white">
                          {translateNotificationTitle(notification.title)}
                        </h3>
                        <p className="mt-1 text-sm text-zinc-400">
                          {translateNotificationMessage(notification.message)}
                        </p>

                        {notification.link && (
                          <div className="mt-3">
                            <Link
                              href={notification.link}
                              className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-400 transition hover:text-amber-300"
                            >
                              <span>Xem chi tiết</span>
                              <ExternalLink className="h-3.5 w-3.5" />
                            </Link>
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-2 sm:shrink-0">
                        {!notification.isRead && (
                          <button
                            type="button"
                            onClick={() => handleMarkRead(notification)}
                            disabled={isBusy}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs font-medium text-zinc-300 transition hover:border-amber-500/40 hover:text-amber-300 disabled:opacity-50"
                          >
                            {isBusy ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Check className="h-3.5 w-3.5" />
                            )}
                            <span>Đánh dấu đã đọc</span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => handleDelete(notification)}
                          disabled={isBusy}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs font-medium text-zinc-400 transition hover:border-red-500/40 hover:bg-red-500/10 hover:text-red-300 disabled:opacity-50"
                          aria-label="Xóa thông báo"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Xóa</span>
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
