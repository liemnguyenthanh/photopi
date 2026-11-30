'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
} from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  Aperture,
  Building2,
  Check,
  Clock,
  Copy,
  ExternalLink,
  FolderPlus,
  Heart,
  Images,
  Loader2,
  Lock,
  MessageCircle,
  Palette,
  Plus,
  RefreshCw,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import {
  api,
  ApiClientError,
  clearToken,
  generateIdempotencyKey,
  getErrorMessage,
  getSavedWorkspaceId,
  getToken,
  resolveMediaUrl,
  setSavedWorkspaceId,
  type AlbumSummaryDto,
  type AuthUserDto,
  type WorkspaceDto,
  type WorkspaceStatsDto,
} from '@/lib/api';
import { StudioNavbar } from '@/components/StudioNavbar';

export default function DashboardPage() {
  const router = useRouter();

  const [user, setUser] = useState<AuthUserDto | null>(null);
  const [workspaces, setWorkspaces] = useState<WorkspaceDto[]>([]);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState<string>('');
  const [albums, setAlbums] = useState<AlbumSummaryDto[]>([]);
  const [stats, setStats] = useState<WorkspaceStatsDto | null>(null);

  const [bootstrapping, setBootstrapping] = useState(true);
  const [loadingAlbums, setLoadingAlbums] = useState(false);
  const [pageError, setPageError] = useState<string | null>(null);

  // Create Workspace modal
  const [showWorkspaceModal, setShowWorkspaceModal] = useState(false);
  const [workspaceName, setWorkspaceName] = useState('');
  const [creatingWorkspace, setCreatingWorkspace] = useState(false);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);

  // Studio Branding modal
  const [showBrandingModal, setShowBrandingModal] = useState(false);
  const [brandName, setBrandName] = useState('');
  const [brandLogoUrl, setBrandLogoUrl] = useState('');
  const [brandPrimaryColor, setBrandPrimaryColor] = useState('#f59e0b');
  const [savingBranding, setSavingBranding] = useState(false);
  const [brandingError, setBrandingError] = useState<string | null>(null);

  // Tạo album modal
  const [showAlbumModal, setShowAlbumModal] = useState(false);
  const [albumName, setAlbumName] = useState('');
  const [folderUrl, setFolderUrl] = useState('');
  const [idempotencyKey, setIdempotencyKey] = useState('');
  const [creatingAlbum, setCreatingAlbum] = useState(false);
  const [albumError, setAlbumError] = useState<string | null>(null);

  // Per-album action states
  const [copiedAlbumId, setCopiedAlbumId] = useState<string | null>(null);
  const [retryingAlbumId, setRetryingAlbumId] = useState<string | null>(null);

  const activeWorkspace = useMemo(
    () => workspaces.find((w) => w.id === activeWorkspaceId) || null,
    [workspaces, activeWorkspaceId],
  );

  const loadStats = useCallback(async (workspaceId: string) => {
    if (!workspaceId) {
      setStats(null);
      return;
    }
    try {
      const data = await api.workspaces.getStats(workspaceId);
      setStats(data);
    } catch {
      // Non-fatal: overview stats can fail silently without blocking dashboard
    }
  }, []);

  const loadAlbums = useCallback(
    async (workspaceId: string, silent = false) => {
      if (!workspaceId) return;
      if (!silent) setLoadingAlbums(true);
      try {
        const list = await api.albums.list(workspaceId);
        setAlbums(list);
      } catch (err) {
        if (!silent) {
          setPageError(
            getErrorMessage(err, 'Không thể tải album. Vui lòng thử lại.'),
          );
        }
      } finally {
        if (!silent) setLoadingAlbums(false);
      }
    },
    [],
  );

  useEffect(() => {
    const token = getToken();
    if (!token) {
      router.replace('/login');
      return;
    }

    let cancelled = false;
    async function init() {
      try {
        const [me, wsList] = await Promise.all([
          api.auth.me(),
          api.workspaces.list(),
        ]);
        if (cancelled) return;

        setUser(me);
        setWorkspaces(wsList);

        const savedId = getSavedWorkspaceId();
        const initialWs =
          wsList.find((w) => w.id === savedId) || wsList[0] || null;

        if (initialWs) {
          setActiveWorkspaceId(initialWs.id);
          setSavedWorkspaceId(initialWs.id);
          await Promise.all([
            loadAlbums(initialWs.id),
            loadStats(initialWs.id),
          ]);
        }
      } catch (err) {
        if (cancelled) return;
        if (err instanceof ApiClientError && err.statusCode === 401) {
          clearToken();
          router.replace('/login');
          return;
        }
        setPageError(
          getErrorMessage(err, 'Không thể tải bảng điều khiển studio.'),
        );
      } finally {
        if (!cancelled) setBootstrapping(false);
      }
    }

    init();
    return () => {
      cancelled = true;
    };
  }, [router, loadAlbums, loadStats]);

  const hasImportingAlbums = useMemo(
    () => albums.some((album) => album.status === 'IMPORTING'),
    [albums],
  );

  // Live polling while any album is IMPORTING
  useEffect(() => {
    if (!activeWorkspaceId || !hasImportingAlbums) return;
    const timer = window.setInterval(() => {
      loadAlbums(activeWorkspaceId, true);
    }, 2500);
    return () => window.clearInterval(timer);
  }, [activeWorkspaceId, hasImportingAlbums, loadAlbums]);

  const handleWorkspaceChange = async (workspaceId: string) => {
    setActiveWorkspaceId(workspaceId);
    setSavedWorkspaceId(workspaceId);
    setPageError(null);
    await Promise.all([loadAlbums(workspaceId), loadStats(workspaceId)]);
  };

  const handleCreateWorkspace = async (event: FormEvent) => {
    event.preventDefault();
    setWorkspaceError(null);
    setCreatingWorkspace(true);

    try {
      const created = await api.workspaces.create({
        name: workspaceName.trim(),
      });
      setWorkspaces((prev) => [...prev, created]);
      setActiveWorkspaceId(created.id);
      setSavedWorkspaceId(created.id);
      setWorkspaceName('');
      setShowWorkspaceModal(false);
      await Promise.all([loadAlbums(created.id), loadStats(created.id)]);
    } catch (err) {
      setWorkspaceError(
        getErrorMessage(err, 'Không thể tạo không gian làm việc.'),
      );
    } finally {
      setCreatingWorkspace(false);
    }
  };

  const openBrandingModal = () => {
    if (!activeWorkspace) return;
    setBrandName(activeWorkspace.branding?.brandName ?? '');
    setBrandLogoUrl(activeWorkspace.branding?.brandLogoUrl ?? '');
    setBrandPrimaryColor(
      activeWorkspace.branding?.brandPrimaryColor ?? '#f59e0b',
    );
    setBrandingError(null);
    setShowBrandingModal(true);
  };

  const handleSaveBranding = async (event: FormEvent) => {
    event.preventDefault();
    if (!activeWorkspaceId) return;
    setBrandingError(null);
    setSavingBranding(true);
    try {
      const updated = await api.workspaces.updateBranding(activeWorkspaceId, {
        brandName: brandName.trim() || null,
        brandLogoUrl: brandLogoUrl.trim() || null,
        brandPrimaryColor: brandPrimaryColor.trim() || null,
      });
      setWorkspaces((prev) =>
        prev.map((w) => (w.id === updated.id ? updated : w)),
      );
      setShowBrandingModal(false);
    } catch (err) {
      setBrandingError(getErrorMessage(err, 'Không thể lưu nhận diện studio.'));
    } finally {
      setSavingBranding(false);
    }
  };

  const openCreateAlbumModal = () => {
    setAlbumError(null);
    setIdempotencyKey(generateIdempotencyKey());
    setShowAlbumModal(true);
  };

  const handleFillDemoFolder = () => {
    if (!albumName.trim()) {
      setAlbumName('Wedding Demo Gallery');
    }
    setFolderUrl('mock://wedding-demo');
  };

  const handleCreateAlbum = async (event: FormEvent) => {
    event.preventDefault();
    if (!activeWorkspaceId) {
      setAlbumError('Vui lòng tạo hoặc chọn không gian làm việc trước.');
      return;
    }

    setAlbumError(null);
    setCreatingAlbum(true);

    const key = idempotencyKey || generateIdempotencyKey();
    if (!idempotencyKey) setIdempotencyKey(key);

    try {
      const created = await api.albums.create(
        {
          workspaceId: activeWorkspaceId,
          name: albumName.trim(),
          source: {
            provider: 'google_drive',
            folderUrl: folderUrl.trim(),
          },
        },
        key,
      );
      setAlbums((prev) => {
        const exists = prev.some((a) => a.id === created.id);
        return exists
          ? prev.map((a) => (a.id === created.id ? created : a))
          : [created, ...prev];
      });
      setAlbumName('');
      setFolderUrl('');
      setIdempotencyKey('');
      setShowAlbumModal(false);
      loadStats(activeWorkspaceId);
    } catch (err) {
      setAlbumError(getErrorMessage(err, 'Không thể bắt đầu nhập album.'));
    } finally {
      setCreatingAlbum(false);
    }
  };

  const handleCopyPublicLink = async (album: AlbumSummaryDto) => {
    if (!album.publicToken) return;
    const url = `${window.location.origin}/gallery/${album.publicToken}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedAlbumId(album.id);
      window.setTimeout(() => {
        setCopiedAlbumId((current) => (current === album.id ? null : current));
      }, 2000);
    } catch {
      setPageError('Không thể sao chép liên kết.');
    }
  };

  const handleRetryImport = async (albumId: string) => {
    setRetryingAlbumId(albumId);
    setPageError(null);
    try {
      const updated = await api.albums.retryImport(albumId);
      setAlbums((prev) => prev.map((a) => (a.id === albumId ? updated : a)));
    } catch (err) {
      setPageError(getErrorMessage(err, 'Không thể thử nhập lại.'));
    } finally {
      setRetryingAlbumId(null);
    }
  };

  if (bootstrapping) {
    return (
      <div className="min-h-screen bg-zinc-950 flex items-center justify-center">
        <div className="flex items-center gap-3 text-zinc-400">
          <Loader2 className="h-5 w-5 animate-spin text-amber-400" />
          <span className="text-sm">
            Đang tải không gian làm việc của studio...
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100">
      <StudioNavbar
        user={user}
        rightSlot={
          <button
            type="button"
            onClick={openCreateAlbumModal}
            disabled={!activeWorkspaceId}
            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 py-2 text-xs sm:text-sm font-semibold text-zinc-950 transition hover:bg-amber-400 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Plus className="h-4 w-4" />
            <span>Tạo album</span>
          </button>
        }
      />

      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        {/* Workspace bar */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-zinc-800/80 pb-6">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-white">
              Album studio
            </h1>
            <p className="mt-1 text-sm text-zinc-400">
              Nhập thư mục Google Drive và quản lý liên kết thư viện ảnh khách
              hàng.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative flex items-center">
              <Building2 className="pointer-events-none absolute left-3 h-4 w-4 text-zinc-500" />
              <select
                aria-label="Chọn không gian làm việc"
                value={activeWorkspaceId}
                onChange={(e) => handleWorkspaceChange(e.target.value)}
                disabled={workspaces.length === 0}
                className="rounded-xl border border-zinc-800 bg-zinc-900 pl-9 pr-8 py-2 text-sm text-zinc-100 outline-none transition focus:border-amber-500/60"
              >
                {workspaces.length === 0 ? (
                  <option value="">Chưa có không gian làm việc</option>
                ) : (
                  workspaces.map((ws) => (
                    <option key={ws.id} value={ws.id}>
                      {ws.name}
                    </option>
                  ))
                )}
              </select>
            </div>

            <button
              type="button"
              onClick={openBrandingModal}
              disabled={!activeWorkspaceId}
              className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 py-2 text-sm font-medium text-zinc-200 transition hover:border-zinc-700 hover:bg-zinc-800 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Palette className="h-4 w-4 text-amber-400" />
              <span>Nhận diện studio</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setWorkspaceError(null);
                setShowWorkspaceModal(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 py-2 text-sm font-medium text-zinc-200 transition hover:border-zinc-700 hover:bg-zinc-800"
            >
              <Plus className="h-4 w-4 text-amber-400" />
              <span>Không gian làm việc mới</span>
            </button>
          </div>
        </div>

        {/* Overview Stats */}
        {activeWorkspaceId && stats && (
          <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            <div className="rounded-xl border border-zinc-800/80 bg-zinc-900/50 p-4">
              <div className="flex items-center justify-between text-xs text-zinc-400">
                <span>Tổng số album</span>
                <FolderPlus className="h-3.5 w-3.5 text-amber-400" />
              </div>
              <p className="mt-2 text-2xl font-semibold text-white">
                {stats.totalAlbums}
              </p>
              <p className="mt-1 text-[11px] text-zinc-500">
                {stats.readyAlbums} sẵn sàng
                {stats.importingAlbums > 0
                  ? ` · ${stats.importingAlbums} đang nhập`
                  : ''}
                {stats.failedAlbums > 0
                  ? ` · ${stats.failedAlbums} thất bại`
                  : ''}
              </p>
            </div>

            <div className="rounded-xl border border-zinc-800/80 bg-zinc-900/50 p-4">
              <div className="flex items-center justify-between text-xs text-zinc-400">
                <span>Tổng số ảnh</span>
                <Images className="h-3.5 w-3.5 text-sky-400" />
              </div>
              <p className="mt-2 text-2xl font-semibold text-white">
                {stats.totalPhotos}
              </p>
              <p className="mt-1 text-[11px] text-zinc-500">
                Trong tất cả album
              </p>
            </div>

            <div className="rounded-xl border border-zinc-800/80 bg-zinc-900/50 p-4">
              <div className="flex items-center justify-between text-xs text-zinc-400">
                <span>Công khai / Có bảo vệ</span>
                <Lock className="h-3.5 w-3.5 text-emerald-400" />
              </div>
              <p className="mt-2 text-2xl font-semibold text-white">
                {stats.publicAlbums}{' '}
                <span className="text-sm font-normal text-zinc-400">
                  / {stats.protectedAlbums}
                </span>
              </p>
              <p className="mt-1 text-[11px] text-zinc-500">
                {stats.expiredAlbums} album đã hết hạn
              </p>
            </div>

            <div className="rounded-xl border border-zinc-800/80 bg-zinc-900/50 p-4">
              <div className="flex items-center justify-between text-xs text-zinc-400">
                <span>Lượt xem của khách</span>
                <Users className="h-3.5 w-3.5 text-violet-400" />
              </div>
              <p className="mt-2 text-2xl font-semibold text-white">
                {stats.totalSelectionSessions}
              </p>
              <p className="mt-1 text-[11px] text-zinc-500">
                {stats.submittedSessions} lượt đã gửi
              </p>
            </div>

            <div className="rounded-xl border border-zinc-800/80 bg-zinc-900/50 p-4 col-span-2 sm:col-span-1">
              <div className="flex items-center justify-between text-xs text-zinc-400">
                <span>Ảnh đã chọn & Bình luận</span>
                <Heart className="h-3.5 w-3.5 text-rose-400" />
              </div>
              <p className="mt-2 text-2xl font-semibold text-white">
                {stats.totalSelectedPhotos}
              </p>
              <p className="mt-1 inline-flex items-center gap-1 text-[11px] text-zinc-500">
                <MessageCircle className="h-3 w-3" />
                {stats.totalComments} bình luận
              </p>
            </div>
          </div>
        )}

        {pageError && (
          <div className="mt-6 flex items-center justify-between rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
            <span>{pageError}</span>
            <button
              type="button"
              onClick={() => setPageError(null)}
              className="text-red-300/80 hover:text-red-200"
              aria-label="Đóng thông báo lỗi"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Content */}
        {workspaces.length === 0 ? (
          <div className="mt-12 rounded-2xl border border-dashed border-zinc-800 bg-zinc-900/40 p-12 text-center">
            <Building2 className="mx-auto h-10 w-10 text-zinc-500" />
            <h2 className="mt-4 text-lg font-medium text-zinc-200">
              Tạo không gian làm việc đầu tiên
            </h2>
            <p className="mt-1.5 text-sm text-zinc-400 max-w-md mx-auto">
              Không gian làm việc giúp sắp xếp các buổi chụp và album khách
              hàng. Hãy tạo một không gian để bắt đầu nhập ảnh.
            </p>
            <button
              type="button"
              onClick={() => setShowWorkspaceModal(true)}
              className="mt-6 inline-flex items-center gap-2 rounded-xl bg-amber-500 px-5 py-2.5 text-sm font-semibold text-zinc-950 transition hover:bg-amber-400"
            >
              <Plus className="h-4 w-4" />
              <span>Tạo không gian làm việc</span>
            </button>
          </div>
        ) : loadingAlbums ? (
          <div className="mt-12 flex items-center justify-center py-12 text-zinc-400">
            <Loader2 className="h-5 w-5 animate-spin text-amber-400 mr-2.5" />
            <span className="text-sm">Đang tải album...</span>
          </div>
        ) : albums.length === 0 ? (
          <div className="mt-12 rounded-2xl border border-dashed border-zinc-800 bg-zinc-900/40 p-12 text-center">
            <FolderPlus className="mx-auto h-10 w-10 text-zinc-500" />
            <h2 className="mt-4 text-lg font-medium text-zinc-200">
              Không có album nào trong không gian làm việc này
            </h2>
            <p className="mt-1.5 text-sm text-zinc-400 max-w-md mx-auto">
              Nhập thư mục Google Drive hoặc dùng thư mục mẫu để tạo thư viện
              ảnh cho khách hàng.
            </p>
            <button
              type="button"
              onClick={openCreateAlbumModal}
              className="mt-6 inline-flex items-center gap-2 rounded-xl bg-amber-500 px-5 py-2.5 text-sm font-semibold text-zinc-950 transition hover:bg-amber-400"
            >
              <Plus className="h-4 w-4" />
              <span>Tạo album</span>
            </button>
          </div>
        ) : (
          <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {albums.map((album) => {
              const processed = album.importJob?.processedFiles ?? 0;
              const total = album.importJob?.totalFiles ?? 0;
              const progressPct =
                total > 0
                  ? Math.min(100, Math.round((processed / total) * 100))
                  : 0;

              return (
                <article
                  key={album.id}
                  className="flex flex-col justify-between rounded-2xl border border-zinc-800/90 bg-zinc-900/60 p-5 transition hover:border-zinc-700"
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <h2 className="text-base font-semibold text-zinc-100 line-clamp-1">
                        {album.name}
                      </h2>
                      <AlbumStatusBadge status={album.status} />
                    </div>

                    <p className="mt-1.5 text-xs text-zinc-500">
                      {album.totalPhotos} ảnh ·{' '}
                      {album.isPublic ? 'Đang công khai' : 'Riêng tư'}
                    </p>

                    {(album.hasPassword || album.expiresAt) && (
                      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                        {album.hasPassword && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-300">
                            <Lock className="h-2.5 w-2.5" />
                            Có bảo vệ
                          </span>
                        )}
                        {album.expiresAt &&
                          (new Date(album.expiresAt).getTime() <= Date.now() ? (
                            <span className="inline-flex items-center gap-1 rounded-full border border-red-500/30 bg-red-500/10 px-2 py-0.5 text-[11px] font-medium text-red-300">
                              <Clock className="h-2.5 w-2.5" />
                              Đã hết hạn
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full border border-zinc-700 bg-zinc-800/80 px-2 py-0.5 text-[11px] font-medium text-zinc-300">
                              <Clock className="h-2.5 w-2.5" />
                              Hết hạn vào{' '}
                              {new Date(album.expiresAt).toLocaleDateString(
                                'vi-VN',
                              )}
                            </span>
                          ))}
                      </div>
                    )}

                    {album.status === 'IMPORTING' && (
                      <div className="mt-4 rounded-xl border border-amber-500/20 bg-amber-500/5 p-3">
                        <div className="flex items-center justify-between text-xs text-amber-300">
                          <span className="inline-flex items-center gap-1.5 font-medium">
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            Đang nhập ảnh...
                          </span>
                          <span className="font-mono">
                            {processed} / {total || '—'}
                          </span>
                        </div>
                        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
                          <div
                            className="h-full rounded-full bg-amber-400 transition-all duration-300"
                            style={{
                              width: `${total > 0 ? progressPct : 25}%`,
                            }}
                          />
                        </div>
                      </div>
                    )}

                    {album.status === 'FAILED' && (
                      <div className="mt-4 rounded-xl border border-red-500/25 bg-red-500/10 p-3">
                        <div className="flex items-start gap-2 text-xs text-red-300">
                          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                          <p className="line-clamp-3">
                            {album.importJob?.errorDetails ||
                              'Nhập ảnh thất bại. Hãy kiểm tra quyền truy cập thư mục rồi thử lại.'}
                          </p>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="mt-5 flex flex-wrap items-center gap-2 pt-4 border-t border-zinc-800/80">
                    {album.status === 'READY' && (
                      <>
                        <Link
                          href={`/dashboard/albums/${album.id}`}
                          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-zinc-100 px-3 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-white"
                        >
                          <Images className="h-3.5 w-3.5" />
                          <span>Xem ảnh</span>
                        </Link>
                        {album.publicToken && (
                          <button
                            type="button"
                            onClick={() => handleCopyPublicLink(album)}
                            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-800/80 px-3 py-2 text-xs font-medium text-zinc-200 transition hover:bg-zinc-800 hover:text-white"
                          >
                            {copiedAlbumId === album.id ? (
                              <>
                                <Check className="h-3.5 w-3.5 text-emerald-400" />
                                <span className="text-emerald-300">
                                  Đã sao chép
                                </span>
                              </>
                            ) : (
                              <>
                                <Copy className="h-3.5 w-3.5" />
                                <span>Sao chép liên kết công khai</span>
                              </>
                            )}
                          </button>
                        )}
                      </>
                    )}

                    {album.status === 'IMPORTING' && (
                      <Link
                        href={`/dashboard/albums/${album.id}`}
                        className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs font-medium text-zinc-300 transition hover:border-zinc-700 hover:text-white"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        <span>Mở album</span>
                      </Link>
                    )}

                    {album.status === 'FAILED' && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleRetryImport(album.id)}
                          disabled={retryingAlbumId === album.id}
                          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-amber-500 px-3 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-amber-400 disabled:opacity-60"
                        >
                          {retryingAlbumId === album.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <RefreshCw className="h-3.5 w-3.5" />
                          )}
                          <span>Thử nhập lại</span>
                        </button>
                        <Link
                          href={`/dashboard/albums/${album.id}`}
                          className="inline-flex items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs font-medium text-zinc-300 transition hover:border-zinc-700 hover:text-white"
                        >
                          Chi tiết
                        </Link>
                      </>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>

      {/* Create Workspace Modal */}
      {showWorkspaceModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Tạo không gian làm việc"
        >
          <div className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-900 p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-white">
                Tạo không gian làm việc
              </h2>
              <button
                type="button"
                onClick={() => setShowWorkspaceModal(false)}
                className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {workspaceError && (
              <div className="mt-4 rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-300">
                {workspaceError}
              </div>
            )}

            <form onSubmit={handleCreateWorkspace} className="mt-5 space-y-4">
              <div>
                <label
                  htmlFor="workspace-name"
                  className="block text-xs font-medium text-zinc-300 mb-1.5"
                >
                  Tên không gian làm việc
                </label>
                <input
                  id="workspace-name"
                  type="text"
                  required
                  value={workspaceName}
                  onChange={(e) => setWorkspaceName(e.target.value)}
                  placeholder="Ví dụ: Studio Lumière"
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2.5 text-sm text-zinc-100 placeholder-zinc-500 outline-none focus:border-amber-500/60"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setShowWorkspaceModal(false)}
                  className="rounded-xl border border-zinc-800 px-4 py-2 text-sm font-medium text-zinc-300 hover:bg-zinc-800"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={creatingWorkspace}
                  className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-4 py-2 text-sm font-semibold text-zinc-950 hover:bg-amber-400 disabled:opacity-60"
                >
                  {creatingWorkspace && (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  )}
                  <span>Tạo mới</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Tạo album Modal */}
      {showAlbumModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Tạo album"
        >
          <div className="w-full max-w-lg rounded-2xl border border-zinc-800 bg-zinc-900 p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-white">Tạo album</h2>
              <button
                type="button"
                onClick={() => setShowAlbumModal(false)}
                className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-1 text-xs text-zinc-400">
              Nhập ảnh từ thư mục Google Drive trong nền.
            </p>

            {albumError && (
              <div className="mt-4 rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-300">
                {albumError}
              </div>
            )}

            <form onSubmit={handleCreateAlbum} className="mt-5 space-y-4">
              <div>
                <label
                  htmlFor="album-name"
                  className="block text-xs font-medium text-zinc-300 mb-1.5"
                >
                  Tên album
                </label>
                <input
                  id="album-name"
                  type="text"
                  required
                  value={albumName}
                  onChange={(e) => setAlbumName(e.target.value)}
                  placeholder="Ví dụ: Đám cưới Minh & Linh"
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2.5 text-sm text-zinc-100 placeholder-zinc-500 outline-none focus:border-amber-500/60"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="folder-url"
                    className="block text-xs font-medium text-zinc-300"
                  >
                    Liên kết thư mục Google Drive
                  </label>
                  <button
                    type="button"
                    onClick={handleFillDemoFolder}
                    className="inline-flex items-center gap-1 rounded-md border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-300 transition hover:bg-amber-500/20"
                  >
                    <Sparkles className="h-3 w-3" />
                    <span>Điền thư mục mẫu (mock://wedding-demo)</span>
                  </button>
                </div>
                <input
                  id="folder-url"
                  type="text"
                  required
                  value={folderUrl}
                  onChange={(e) => setFolderUrl(e.target.value)}
                  placeholder="https://drive.google.com/drive/folders/... hoặc mock://wedding-demo"
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2.5 text-sm text-zinc-100 placeholder-zinc-500 outline-none focus:border-amber-500/60"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAlbumModal(false)}
                  className="rounded-xl border border-zinc-800 px-4 py-2 text-sm font-medium text-zinc-300 hover:bg-zinc-800"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={creatingAlbum}
                  className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-4 py-2 text-sm font-semibold text-zinc-950 hover:bg-amber-400 disabled:opacity-60"
                >
                  {creatingAlbum && (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  )}
                  <span>Bắt đầu nhập ảnh</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Studio Branding Modal */}
      {showBrandingModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Nhận diện studio"
        >
          <div className="w-full max-w-lg rounded-2xl border border-zinc-800 bg-zinc-900 p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-white">
                Tùy chỉnh nhận diện
              </h2>
              <button
                type="button"
                onClick={() => setShowBrandingModal(false)}
                className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-1 text-xs text-zinc-400">
              Tùy chỉnh cách studio của bạn hiển thị trong thư viện ảnh dành cho
              khách hàng.
            </p>

            {brandingError && (
              <div className="mt-4 rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-300">
                {brandingError}
              </div>
            )}

            {/* Live Header Preview */}
            <div className="mt-4 rounded-xl border border-zinc-800 bg-zinc-950 p-3.5">
              <p className="text-[10px] uppercase tracking-wider text-zinc-500 mb-2">
                Xem trước phần đầu thư viện khách hàng
              </p>
              <div className="flex items-center justify-between gap-3 rounded-lg border border-zinc-800/80 bg-zinc-900/70 px-3.5 py-2.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  {brandLogoUrl.trim() ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={resolveMediaUrl(brandLogoUrl.trim())}
                      alt={brandName.trim() || 'Logo studio'}
                      className="h-7 w-7 rounded-md object-contain bg-zinc-800"
                    />
                  ) : (
                    <Aperture
                      className="h-5 w-5 shrink-0"
                      style={{ color: brandPrimaryColor || '#f59e0b' }}
                    />
                  )}
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-white">
                      {brandName.trim() ||
                        activeWorkspace?.name ||
                        'Studio của bạn'}
                    </p>
                    <p className="text-[11px] text-zinc-400">
                      Album mẫu dành cho khách
                    </p>
                  </div>
                </div>
                <span
                  className="shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-semibold text-zinc-950"
                  style={{ backgroundColor: brandPrimaryColor || '#f59e0b' }}
                >
                  Submit Selection
                </span>
              </div>
            </div>

            <form onSubmit={handleSaveBranding} className="mt-5 space-y-4">
              <div>
                <label
                  htmlFor="brand-name"
                  className="block text-xs font-medium text-zinc-300 mb-1.5"
                >
                  Tên thương hiệu
                </label>
                <input
                  id="brand-name"
                  type="text"
                  value={brandName}
                  onChange={(e) => setBrandName(e.target.value)}
                  placeholder="Ví dụ: Studio Lumière"
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2.5 text-sm text-zinc-100 placeholder-zinc-500 outline-none focus:border-amber-500/60"
                />
              </div>

              <div>
                <label
                  htmlFor="brand-logo-url"
                  className="block text-xs font-medium text-zinc-300 mb-1.5"
                >
                  Đường dẫn logo
                </label>
                <input
                  id="brand-logo-url"
                  type="url"
                  value={brandLogoUrl}
                  onChange={(e) => setBrandLogoUrl(e.target.value)}
                  placeholder="https://example.com/logo.png"
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2.5 text-sm text-zinc-100 placeholder-zinc-500 outline-none focus:border-amber-500/60"
                />
              </div>

              <div>
                <label
                  htmlFor="brand-primary-color"
                  className="block text-xs font-medium text-zinc-300 mb-1.5"
                >
                  Màu nhấn chính
                </label>
                <div className="flex items-center gap-2.5">
                  <input
                    type="color"
                    aria-label="Chọn màu nhấn chính"
                    value={
                      /^#[0-9a-fA-F]{6}$/.test(brandPrimaryColor)
                        ? brandPrimaryColor
                        : '#f59e0b'
                    }
                    onChange={(e) => setBrandPrimaryColor(e.target.value)}
                    className="h-10 w-12 cursor-pointer rounded-lg border border-zinc-800 bg-zinc-950 p-1"
                  />
                  <input
                    id="brand-primary-color"
                    type="text"
                    value={brandPrimaryColor}
                    onChange={(e) => setBrandPrimaryColor(e.target.value)}
                    placeholder="#f59e0b"
                    className="flex-1 rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2.5 text-sm font-mono text-zinc-100 placeholder-zinc-500 outline-none focus:border-amber-500/60"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setShowBrandingModal(false)}
                  className="rounded-xl border border-zinc-800 px-4 py-2 text-sm font-medium text-zinc-300 hover:bg-zinc-800"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={savingBranding}
                  className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-4 py-2 text-sm font-semibold text-zinc-950 hover:bg-amber-400 disabled:opacity-60"
                >
                  {savingBranding && (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  )}
                  <span>Lưu nhận diện</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

function AlbumStatusBadge({ status }: { status: AlbumSummaryDto['status'] }) {
  if (status === 'READY') {
    return (
      <span className="shrink-0 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300">
        Sẵn sàng
      </span>
    );
  }
  if (status === 'IMPORTING') {
    return (
      <span className="shrink-0 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-medium text-amber-300">
        Đang nhập
      </span>
    );
  }
  return (
    <span className="shrink-0 rounded-full border border-red-500/30 bg-red-500/10 px-2.5 py-0.5 text-[11px] font-medium text-red-300">
      Thất bại
    </span>
  );
}
