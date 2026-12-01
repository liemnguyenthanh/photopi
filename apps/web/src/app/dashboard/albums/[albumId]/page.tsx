'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Globe,
  Images,
  Loader2,
  Lock,
  RefreshCw,
  Settings,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import {
  api,
  ApiClientError,
  clearToken,
  getErrorMessage,
  getToken,
  resolveMediaUrl,
  type AlbumSummaryDto,
  type AuthUserDto,
  type PhotoDto,
  type SelectionSessionDto,
} from '@/lib/api';
import { PhotoLightbox } from '@/components/PhotoLightbox';
import { StudioNavbar } from '@/components/StudioNavbar';

// ── Selections Tab ────────────────────────────────────────────────────────────

interface SelectionsTabProps {
  albumId: string;
}

function SelectionsTab({ albumId }: SelectionsTabProps) {
  const [sessions, setSessions] = useState<SelectionSessionDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expandedSession, setExpandedSession] = useState<string | null>(null);
  const [exporting, setExporting] = useState<'csv' | 'json' | null>(null);

  useEffect(() => {
    setLoading(true);
    api.albums
      .listSessions(albumId)
      .then(setSessions)
      .catch((err) =>
        setError(
          getErrorMessage(err, 'Không thể tải lựa chọn của khách hàng.'),
        ),
      )
      .finally(() => setLoading(false));
  }, [albumId]);

  const handleExport = async (format: 'csv' | 'json') => {
    if (exporting) return;
    setExporting(format);
    try {
      await api.albums.exportSelections(albumId, format);
    } catch (err) {
      setError(
        getErrorMessage(err, `Không thể xuất tệp ${format.toUpperCase()}.`),
      );
    } finally {
      setExporting(null);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="h-5 w-5 animate-spin text-amber-400" />
      </div>
    );
  }

  return (
    <div className="mt-6">
      {error && (
        <div className="mb-4 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
          {error}
        </div>
      )}

      {/* Header row with export buttons */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-2 text-sm text-zinc-400">
          <Users className="h-4 w-4" />
          <span>{sessions.length} lượt chọn của khách hàng</span>
        </div>
        {sessions.length > 0 && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleExport('csv')}
              disabled={!!exporting}
              className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:bg-zinc-800 disabled:opacity-60"
            >
              {exporting === 'csv' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              Xuất CSV
            </button>
            <button
              type="button"
              onClick={() => handleExport('json')}
              disabled={!!exporting}
              className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:bg-zinc-800 disabled:opacity-60"
            >
              {exporting === 'json' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              Xuất JSON
            </button>
          </div>
        )}
      </div>

      {sessions.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-zinc-800 bg-zinc-900/40 p-12 text-center">
          <Users className="mx-auto h-10 w-10 text-zinc-600" />
          <p className="mt-4 text-sm text-zinc-400 font-medium">
            Chưa có lựa chọn nào từ khách hàng
          </p>
          <p className="mt-1 text-xs text-zinc-600">
            Các lựa chọn yêu thích mà khách hàng gửi sẽ xuất hiện tại đây.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {sessions.map((session) => {
            const isExpanded = expandedSession === session.sessionId;
            const clientLabel =
              session.clientName || session.clientEmail || 'Khách ẩn danh';
            return (
              <div
                key={session.sessionId}
                className="rounded-2xl border border-zinc-800 bg-zinc-900/60 overflow-hidden"
              >
                {/* Session header row */}
                <button
                  type="button"
                  onClick={() =>
                    setExpandedSession(isExpanded ? null : session.sessionId)
                  }
                  className="w-full flex items-center justify-between gap-3 px-4 py-3.5 text-left hover:bg-zinc-800/50 transition"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="shrink-0 flex h-8 w-8 items-center justify-center rounded-full border border-zinc-700 bg-zinc-800 text-zinc-400">
                      <Users className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-zinc-100 truncate">
                        {clientLabel}
                      </p>
                      {session.clientEmail && session.clientName && (
                        <p className="text-xs text-zinc-500 truncate">
                          {session.clientEmail}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    {/* Status badge */}
                    <span
                      className={`hidden sm:inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium border ${
                        session.status === 'SUBMITTED'
                          ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                          : 'border-amber-500/30 bg-amber-500/10 text-amber-300'
                      }`}
                    >
                      {session.status === 'SUBMITTED' && (
                        <CheckCircle2 className="h-3 w-3" />
                      )}
                      {session.status === 'SUBMITTED' ? 'Đã gửi' : 'Bản nháp'}
                    </span>

                    <span className="text-xs text-zinc-400">
                      {session.totalSelected} ảnh
                    </span>

                    {isExpanded ? (
                      <ChevronDown className="h-4 w-4 text-zinc-500" />
                    ) : (
                      <ChevronRight className="h-4 w-4 text-zinc-500" />
                    )}
                  </div>
                </button>

                {/* Expanded details */}
                {isExpanded && (
                  <div className="border-t border-zinc-800 px-4 py-3 space-y-3">
                    <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
                      <div>
                        <span className="text-zinc-500">Trạng thái</span>
                        <span
                          className={`ml-2 font-medium ${
                            session.status === 'SUBMITTED'
                              ? 'text-emerald-300'
                              : 'text-amber-300'
                          }`}
                        >
                          {selectionStatusLabel(session.status)}
                        </span>
                      </div>
                      {session.submittedAt && (
                        <div>
                          <span className="text-zinc-500">Thời gian gửi</span>
                          <span className="ml-2 text-zinc-300">
                            {new Date(session.submittedAt).toLocaleString(
                              'vi-VN',
                            )}
                          </span>
                        </div>
                      )}
                      <div>
                        <span className="text-zinc-500">Bắt đầu lúc</span>
                        <span className="ml-2 text-zinc-300">
                          {new Date(session.createdAt).toLocaleString('vi-VN')}
                        </span>
                      </div>
                      <div>
                        <span className="text-zinc-500">Mã phiên</span>
                        <span className="ml-2 text-zinc-500 font-mono text-[10px]">
                          {session.sessionId.slice(0, 8)}…
                        </span>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────

type TabId = 'photos' | 'selections';

function albumStatusLabel(status: AlbumSummaryDto['status']): string {
  const labels: Record<AlbumSummaryDto['status'], string> = {
    READY: 'Sẵn sàng',
    IMPORTING: 'Đang nhập',
    FAILED: 'Thất bại',
  };
  return labels[status];
}

function selectionStatusLabel(status: string): string {
  return status === 'SUBMITTED' ? 'Đã gửi' : 'Bản nháp';
}

function PhotoGridImage({
  photo,
  onOpen,
}: {
  photo: PhotoDto;
  onOpen: () => void;
}) {
  const [thumbnailLoaded, setThumbnailLoaded] = useState(false);
  const [gridLoaded, setGridLoaded] = useState(false);
  const [thumbnailFailed, setThumbnailFailed] = useState(false);
  const thumbnailUrl = resolveMediaUrl(photo.urls.thumbnail);
  const gridUrl = resolveMediaUrl(photo.urls.grid || photo.urls.thumbnail);

  return (
    <button
      type="button"
      onClick={onOpen}
      className="group relative aspect-[4/3] overflow-hidden rounded-xl border border-zinc-800/80 bg-zinc-900 focus:outline-none focus:ring-2 focus:ring-amber-500/60"
    >
      {/* Drive's small thumbnail appears while the 600px grid rendition loads. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={thumbnailUrl}
        alt=""
        aria-hidden="true"
        width={photo.width ?? 600}
        height={photo.height ?? 400}
        loading="lazy"
        decoding="async"
        onLoad={() => setThumbnailLoaded(true)}
        onError={() => {
          setThumbnailFailed(true);
          setThumbnailLoaded(true);
        }}
        className={`absolute inset-0 h-full w-full object-cover blur-[1px] transition-opacity duration-200 ${gridLoaded ? 'opacity-0' : 'opacity-100'}`}
      />
      {(thumbnailLoaded || thumbnailFailed) && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={gridUrl}
          alt={photo.filename}
          width={photo.width ?? 600}
          height={photo.height ?? 400}
          loading="lazy"
          decoding="async"
          onLoad={() => setGridLoaded(true)}
          className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-200 ${gridLoaded ? 'opacity-100' : 'opacity-0'}`}
        />
      )}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent p-2.5 opacity-0 transition group-hover:opacity-100">
        <p className="truncate text-left text-[11px] font-medium text-zinc-100">
          {photo.filename}
        </p>
      </div>
    </button>
  );
}

export default function DashboardAlbumDetailPage() {
  const params = useParams<{ albumId: string }>();
  const router = useRouter();
  const albumId = params.albumId;

  const [user, setUser] = useState<AuthUserDto | null>(null);
  const [album, setAlbum] = useState<AlbumSummaryDto | null>(null);
  const [photos, setPhotos] = useState<PhotoDto[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);

  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [togglingPublic, setTogglingPublic] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [activeTab, setActiveTab] = useState<TabId>('photos');

  // Album settings modal
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [passwordInput, setPasswordInput] = useState('');
  const [expiresAtInput, setExpiresAtInput] = useState('');
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsError, setSettingsError] = useState<string | null>(null);

  const loadAlbumAndPhotos = useCallback(async () => {
    if (!albumId) return;
    try {
      const [me, albumData, photoPage] = await Promise.all([
        api.auth.me(),
        api.albums.get(albumId),
        api.albums.listPhotos(albumId, { limit: 40 }),
      ]);
      setUser(me);
      setAlbum(albumData);
      setPhotos(photoPage.items);
      setNextCursor(photoPage.nextCursor);
    } catch (err) {
      if (err instanceof ApiClientError && err.statusCode === 401) {
        clearToken();
        router.replace('/login');
        return;
      }
      setError(getErrorMessage(err, 'Không thể tải album.'));
    } finally {
      setLoading(false);
    }
  }, [albumId, router]);

  useEffect(() => {
    if (!getToken()) {
      router.replace('/login');
      return;
    }
    loadAlbumAndPhotos();
  }, [loadAlbumAndPhotos, router]);

  // Poll while album is importing
  useEffect(() => {
    if (!album || album.status !== 'IMPORTING') return;
    const timer = window.setInterval(async () => {
      try {
        const [updatedAlbum, photoPage] = await Promise.all([
          api.albums.get(albumId),
          api.albums.listPhotos(albumId, { limit: 40 }),
        ]);
        setAlbum(updatedAlbum);
        setPhotos(photoPage.items);
        setNextCursor(photoPage.nextCursor);
      } catch {
        // Ignore transient polling errors
      }
    }, 2500);
    return () => window.clearInterval(timer);
  }, [album, albumId]);

  const handleLoadMore = async () => {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await api.albums.listPhotos(albumId, {
        cursor: nextCursor,
        limit: 40,
      });
      setPhotos((prev) => [...prev, ...page.items]);
      setNextCursor(page.nextCursor);
    } catch (err) {
      setError(getErrorMessage(err, 'Không thể tải thêm ảnh.'));
    } finally {
      setLoadingMore(false);
    }
  };

  const handleTogglePublic = async () => {
    if (!album || togglingPublic) return;
    setTogglingPublic(true);
    setError(null);
    try {
      const updated = await api.albums.update(album.id, {
        isPublic: !album.isPublic,
      });
      setAlbum(updated);
    } catch (err) {
      setError(getErrorMessage(err, 'Không thể cập nhật cài đặt chia sẻ.'));
    } finally {
      setTogglingPublic(false);
    }
  };

  const handleCopyLink = async () => {
    if (!album?.publicToken) return;
    const url = `${window.location.origin}/gallery/${album.publicToken}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setError('Không thể sao chép liên kết thư viện ảnh.');
    }
  };

  const handleRetry = async () => {
    if (!album || retrying) return;
    setRetrying(true);
    setError(null);
    try {
      const updated = await api.albums.retryImport(album.id);
      setAlbum(updated);
    } catch (err) {
      setError(getErrorMessage(err, 'Không thể thử nhập lại ảnh.'));
    } finally {
      setRetrying(false);
    }
  };

  const toDatetimeLocalValue = (iso: string | null | undefined): string => {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };

  const openSettingsModal = () => {
    if (!album) return;
    setPasswordInput('');
    setExpiresAtInput(toDatetimeLocalValue(album.expiresAt));
    setSettingsError(null);
    setShowSettingsModal(true);
  };

  const handleSaveSettings = async (event: FormEvent) => {
    event.preventDefault();
    if (!album || savingSettings) return;
    setSettingsError(null);

    const payload: { password?: string; expiresAt?: string | null } = {};
    if (passwordInput.trim()) {
      payload.password = passwordInput.trim();
    }
    const initialExpires = toDatetimeLocalValue(album.expiresAt);
    if (expiresAtInput !== initialExpires) {
      payload.expiresAt = expiresAtInput
        ? new Date(expiresAtInput).toISOString()
        : null;
    }

    if (Object.keys(payload).length === 0) {
      setShowSettingsModal(false);
      return;
    }

    setSavingSettings(true);
    try {
      const updated = await api.albums.update(album.id, payload);
      setAlbum(updated);
      setShowSettingsModal(false);
    } catch (err) {
      setSettingsError(
        getErrorMessage(err, 'Không thể cập nhật cài đặt album.'),
      );
    } finally {
      setSavingSettings(false);
    }
  };

  const handleRemovePassword = async () => {
    if (!album || savingSettings) return;
    setSettingsError(null);
    setSavingSettings(true);
    try {
      const updated = await api.albums.update(album.id, { password: null });
      setAlbum(updated);
      setPasswordInput('');
    } catch (err) {
      setSettingsError(getErrorMessage(err, 'Không thể gỡ mật khẩu.'));
    } finally {
      setSavingSettings(false);
    }
  };

  const handleClearExpiration = async () => {
    if (!album || savingSettings) return;
    setSettingsError(null);
    setSavingSettings(true);
    try {
      const updated = await api.albums.update(album.id, { expiresAt: null });
      setAlbum(updated);
      setExpiresAtInput('');
    } catch (err) {
      setSettingsError(getErrorMessage(err, 'Không thể xóa ngày hết hạn.'));
    } finally {
      setSavingSettings(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-zinc-950 flex items-center justify-center">
        <div className="flex items-center gap-3 text-zinc-400">
          <Loader2 className="h-5 w-5 animate-spin text-amber-400" />
          <span className="text-sm">Đang tải album...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100">
      <StudioNavbar user={user} />

      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-400 transition hover:text-zinc-200 mb-6"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Quay lại bảng điều khiển</span>
        </Link>

        {error && (
          <div className="mb-6 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
            {error}
          </div>
        )}

        {album && (
          <>
            {/* Album header */}
            <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between border-b border-zinc-800/80 pb-6">
              <div>
                <div className="flex items-center gap-3">
                  <h1 className="text-2xl font-semibold tracking-tight text-white">
                    {album.name}
                  </h1>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium border ${
                      album.status === 'READY'
                        ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                        : album.status === 'IMPORTING'
                          ? 'border-amber-500/30 bg-amber-500/10 text-amber-300'
                          : 'border-red-500/30 bg-red-500/10 text-red-300'
                    }`}
                  >
                    {albumStatusLabel(album.status)}
                  </span>
                </div>
                <p className="mt-1.5 text-sm text-zinc-400">
                  {album.totalPhotos} ảnh
                  {album.status === 'IMPORTING' && album.importJob
                    ? ` · Đang nhập ${album.importJob.processedFiles} / ${album.importJob.totalFiles || '—'}`
                    : ''}
                </p>
                {(album.hasPassword || album.expiresAt) && (
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    {album.hasPassword && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-medium text-amber-300">
                        <Lock className="h-3 w-3" />
                        Có mật khẩu bảo vệ
                      </span>
                    )}
                    {album.expiresAt &&
                      (new Date(album.expiresAt).getTime() <= Date.now() ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-red-500/30 bg-red-500/10 px-2.5 py-0.5 text-[11px] font-medium text-red-300">
                          <Clock className="h-3 w-3" />
                          Đã hết hạn
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full border border-zinc-700 bg-zinc-800/80 px-2.5 py-0.5 text-[11px] font-medium text-zinc-300">
                          <Clock className="h-3 w-3" />
                          Hết hạn vào{' '}
                          {new Date(album.expiresAt).toLocaleString('vi-VN')}
                        </span>
                      ))}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={openSettingsModal}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-900 px-3.5 py-2 text-xs font-medium text-zinc-200 transition hover:bg-zinc-800"
                >
                  <Settings className="h-3.5 w-3.5" />
                  <span>Cài đặt</span>
                </button>
                {album.status === 'FAILED' && (
                  <button
                    type="button"
                    onClick={handleRetry}
                    disabled={retrying}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-amber-400 disabled:opacity-60"
                  >
                    {retrying ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="h-3.5 w-3.5" />
                    )}
                    <span>Thử nhập lại</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleTogglePublic}
                  disabled={togglingPublic}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-medium transition ${
                    album.isPublic
                      ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20'
                      : 'border-zinc-700 bg-zinc-900 text-zinc-300 hover:bg-zinc-800'
                  }`}
                >
                  {togglingPublic ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : album.isPublic ? (
                    <Globe className="h-3.5 w-3.5" />
                  ) : (
                    <Lock className="h-3.5 w-3.5" />
                  )}
                  <span>{album.isPublic ? 'Đang công khai' : 'Riêng tư'}</span>
                </button>

                {album.isPublic && album.publicToken && (
                  <>
                    <button
                      type="button"
                      onClick={handleCopyLink}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-900 px-3.5 py-2 text-xs font-medium text-zinc-200 transition hover:bg-zinc-800"
                    >
                      {copied ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-400" />
                          <span className="text-emerald-300">Đã sao chép</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          <span>Sao chép liên kết công khai</span>
                        </>
                      )}
                    </button>

                    <Link
                      href={`/gallery/${album.publicToken}`}
                      target="_blank"
                      className="inline-flex items-center gap-1.5 rounded-xl bg-zinc-100 px-3.5 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-white"
                    >
                      <span>Mở thư viện khách hàng</span>
                      <ExternalLink className="h-3.5 w-3.5" />
                    </Link>
                  </>
                )}
              </div>
            </div>

            {album.status === 'FAILED' && album.importJob?.errorDetails && (
              <div className="mt-6 flex items-start gap-2.5 rounded-xl border border-red-500/25 bg-red-500/10 p-4 text-sm text-red-300">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <p>{album.importJob.errorDetails}</p>
              </div>
            )}

            {/* Tab navigation */}
            <div className="mt-6 flex gap-1 border-b border-zinc-800">
              {(['photos', 'selections'] as TabId[]).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setActiveTab(tab)}
                  className={`inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium capitalize border-b-2 -mb-px transition ${
                    activeTab === tab
                      ? 'border-amber-500 text-amber-400'
                      : 'border-transparent text-zinc-500 hover:text-zinc-300'
                  }`}
                >
                  {tab === 'photos' ? (
                    <Images className="h-3.5 w-3.5" />
                  ) : (
                    <Users className="h-3.5 w-3.5" />
                  )}
                  {tab === 'photos' ? 'Ảnh' : 'Lựa chọn của khách'}
                </button>
              ))}
            </div>

            {/* Photos tab */}
            {activeTab === 'photos' && (
              <>
                {photos.length === 0 ? (
                  <div className="mt-12 rounded-2xl border border-dashed border-zinc-800 bg-zinc-900/40 p-12 text-center">
                    <Images className="mx-auto h-10 w-10 text-zinc-500" />
                    <p className="mt-4 text-sm text-zinc-400">
                      {album.status === 'IMPORTING'
                        ? 'Ảnh đang được nhập và xử lý. Ảnh sẽ sớm xuất hiện tại đây.'
                        : 'Album này chưa có ảnh.'}
                    </p>
                  </div>
                ) : (
                  <>
                    <div className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                      {photos.map((photo, index) => (
                        <PhotoGridImage
                          key={photo.id}
                          photo={photo}
                          onOpen={() => setLightboxIndex(index)}
                        />
                      ))}
                    </div>

                    {nextCursor && (
                      <div className="mt-10 flex justify-center">
                        <button
                          type="button"
                          onClick={handleLoadMore}
                          disabled={loadingMore}
                          className="inline-flex items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-900 px-6 py-2.5 text-sm font-medium text-zinc-200 transition hover:border-zinc-700 hover:bg-zinc-800 disabled:opacity-60"
                        >
                          {loadingMore && (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          )}
                          <span>
                            {loadingMore ? 'Đang tải thêm...' : 'Tải thêm ảnh'}
                          </span>
                        </button>
                      </div>
                    )}
                  </>
                )}
              </>
            )}

            {/* Selections tab */}
            {activeTab === 'selections' && <SelectionsTab albumId={albumId} />}
          </>
        )}
      </main>

      <PhotoLightbox
        photos={photos}
        activeIndex={lightboxIndex}
        onClose={() => setLightboxIndex(null)}
        onSelectIndex={setLightboxIndex}
      />

      {/* Album Settings Modal */}
      {showSettingsModal && album && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Cài đặt album"
        >
          <div className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-900 p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-white">
                Album Settings
              </h2>
              <button
                type="button"
                onClick={() => setShowSettingsModal(false)}
                className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-1 text-xs text-zinc-400">
              Manage access password and link expiration for this album.
            </p>

            {settingsError && (
              <div className="mt-4 rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-300">
                {settingsError}
              </div>
            )}

            <form onSubmit={handleSaveSettings} className="mt-5 space-y-5">
              {/* Password section */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="album-password"
                    className="block text-xs font-medium text-zinc-300"
                  >
                    Album Password
                  </label>
                  {album.hasPassword && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
                      <ShieldCheck className="h-3 w-3" />
                      Password protected
                    </span>
                  )}
                </div>
                <input
                  id="album-password"
                  type="password"
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  placeholder={
                    album.hasPassword
                      ? 'Nhập mật khẩu mới để thay đổi'
                      : 'Đặt mật khẩu truy cập'
                  }
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2.5 text-sm text-zinc-100 placeholder-zinc-500 outline-none focus:border-amber-500/60"
                />
                {album.hasPassword && (
                  <button
                    type="button"
                    onClick={handleRemovePassword}
                    disabled={savingSettings}
                    className="mt-2 text-xs font-medium text-red-400 hover:text-red-300 disabled:opacity-50"
                  >
                    Remove password
                  </button>
                )}
              </div>

              {/* Expiration section */}
              <div>
                <label
                  htmlFor="album-expires-at"
                  className="block text-xs font-medium text-zinc-300 mb-1.5"
                >
                  Expiration Date
                </label>
                <input
                  id="album-expires-at"
                  type="datetime-local"
                  value={expiresAtInput}
                  onChange={(e) => setExpiresAtInput(e.target.value)}
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2.5 text-sm text-zinc-100 outline-none focus:border-amber-500/60"
                />
                {(album.expiresAt || expiresAtInput) && (
                  <button
                    type="button"
                    onClick={handleClearExpiration}
                    disabled={savingSettings}
                    className="mt-2 text-xs font-medium text-zinc-400 hover:text-zinc-200 disabled:opacity-50"
                  >
                    Clear expiration
                  </button>
                )}
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setShowSettingsModal(false)}
                  className="rounded-xl border border-zinc-800 px-4 py-2 text-sm font-medium text-zinc-300 hover:bg-zinc-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingSettings}
                  className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-4 py-2 text-sm font-semibold text-zinc-950 hover:bg-amber-400 disabled:opacity-60"
                >
                  {savingSettings && (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  )}
                  <span>Lưu cài đặt</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
