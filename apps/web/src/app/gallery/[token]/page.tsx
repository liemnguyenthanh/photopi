'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  Aperture,
  CheckCircle2,
  Heart,
  Images,
  Loader2,
  LockKeyhole,
  MessageCircle,
  Send,
  X,
} from 'lucide-react';
import {
  api,
  ApiClientError,
  clearUnlockToken,
  getErrorMessage,
  getSessionId,
  resolveMediaUrl,
  setSessionId,
  setUnlockToken,
  type AlbumSummaryDto,
  type CommentDto,
  type PhotoDto,
  type SelectionSessionStatus,
  type WorkspaceBrandingDto,
} from '@/lib/api';
import { PhotoLightbox } from '@/components/PhotoLightbox';

// ── Comment Modal ─────────────────────────────────────────────────────────────

interface CommentModalProps {
  photo: PhotoDto;
  token: string;
  sessionId: string | null;
  onClose: () => void;
  onOpenLightbox: () => void;
}

function CommentModal({
  photo,
  token,
  sessionId,
  onClose,
  onOpenLightbox,
}: CommentModalProps) {
  const [comments, setComments] = useState<CommentDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [content, setContent] = useState('');
  const [error, setError] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setLoading(true);
    api.publicGallery
      .getPhotoComments(token, photo.id)
      .then(setComments)
      .catch((err) =>
        setError(getErrorMessage(err, 'Không thể tải bình luận.')),
      )
      .finally(() => setLoading(false));
  }, [token, photo.id]);

  // Scroll to bottom when comments load/change
  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [comments]);

  // Close on Escape
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [onClose]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!content.trim() || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const comment = await api.publicGallery.addComment(
        token,
        photo.id,
        content.trim(),
        sessionId,
      );
      setComments((prev) => [...prev, comment]);
      setContent('');
    } catch (err) {
      setError(getErrorMessage(err, 'Không thể gửi bình luận.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      {/* Backdrop */}
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" />

      {/* Panel */}
      <div
        className="relative z-10 flex flex-col w-full max-w-lg max-h-[92dvh] sm:max-h-[85vh] rounded-t-2xl sm:rounded-2xl border border-zinc-800 bg-zinc-900 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Photo preview */}
        <div
          className="relative shrink-0 aspect-video bg-zinc-950 cursor-zoom-in overflow-hidden"
          onClick={onOpenLightbox}
          title="Nhấn để mở ảnh toàn màn hình"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={resolveMediaUrl(photo.urls.grid || photo.urls.thumbnail)}
            alt={photo.filename}
            className="w-full h-full object-contain"
          />
          <div className="absolute inset-0 flex items-center justify-center opacity-0 hover:opacity-100 transition bg-black/30">
            <span className="text-xs text-white bg-black/60 px-2 py-1 rounded-full">
              Mở ảnh toàn màn hình
            </span>
          </div>
        </div>

        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-zinc-800 shrink-0">
          <div className="min-w-0 pr-2">
            <p className="truncate text-sm font-medium text-zinc-100">
              {photo.filename}
            </p>
            <p className="text-xs text-zinc-500">Bình luận</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-zinc-700 bg-zinc-800 text-zinc-400 transition hover:text-white hover:border-zinc-600"
            aria-label="Đóng bình luận"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Comments list */}
        <div
          ref={listRef}
          className="flex-1 overflow-y-auto px-4 py-3 space-y-3 min-h-0"
        >
          {loading ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="h-5 w-5 animate-spin text-amber-400" />
            </div>
          ) : comments.length === 0 ? (
            <p className="text-center text-sm text-zinc-500 py-8">
              Chưa có bình luận. Hãy là người đầu tiên chia sẻ nhé!
            </p>
          ) : (
            comments.map((c) => (
              <div key={c.id} className="flex flex-col gap-0.5">
                <span className="text-[11px] font-medium text-amber-400/80 capitalize">
                  {c.authorType === 'CLIENT' ? 'Bạn' : 'Nhiếp ảnh gia'}
                </span>
                <p className="text-sm text-zinc-200 leading-relaxed whitespace-pre-wrap">
                  {c.content}
                </p>
                <span className="text-[10px] text-zinc-600">
                  {new Date(c.createdAt).toLocaleString('vi-VN')}
                </span>
              </div>
            ))
          )}
        </div>

        {/* Error */}
        {error && (
          <p className="shrink-0 px-4 py-2 text-xs text-red-400 border-t border-zinc-800">
            {error}
          </p>
        )}

        {/* Input */}
        <form
          onSubmit={handleSubmit}
          className="shrink-0 flex items-end gap-2 px-3 py-3 border-t border-zinc-800"
        >
          <textarea
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="Viết bình luận…"
            rows={2}
            className="flex-1 resize-none rounded-xl border border-zinc-700 bg-zinc-800 px-3 py-2 text-sm text-zinc-100 placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-amber-500/40 focus:border-amber-500/60"
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void handleSubmit(e as unknown as React.FormEvent);
              }
            }}
          />
          <button
            type="submit"
            disabled={!content.trim() || submitting}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-amber-500 text-zinc-950 transition hover:bg-amber-400 disabled:opacity-50 disabled:cursor-not-allowed"
            aria-label="Gửi bình luận"
          >
            {submitting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Send className="h-4 w-4" />
            )}
          </button>
        </form>
      </div>
    </div>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────

type FilterMode = 'all' | 'selected';

export default function PublicGalleryPage() {
  const params = useParams<{ token: string }>();
  const token = params.token;

  const [album, setAlbum] = useState<AlbumSummaryDto | null>(null);
  const [photos, setPhotos] = useState<PhotoDto[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);

  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [errorState, setErrorState] = useState<{
    title: string;
    description: string;
  } | null>(null);

  // Password gate state
  const [passwordRequired, setPasswordRequired] = useState(false);
  const [lockDetails, setLockDetails] = useState<{
    albumName?: string;
    branding?: WorkspaceBrandingDto | null;
  } | null>(null);
  const [unlockPassword, setUnlockPassword] = useState('');
  const [unlocking, setUnlocking] = useState(false);
  const [unlockError, setUnlockError] = useState<string | null>(null);

  // Selection state
  const [sessionId, setSessionIdState] = useState<string | null>(null);
  const [selectedPhotoIds, setSelectedPhotoIds] = useState<Set<string>>(
    new Set(),
  );
  const [selectionStatus, setSelectionStatus] =
    useState<SelectionSessionStatus>('DRAFT');
  const [togglingPhotoId, setTogglingPhotoId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  // Filter
  const [filter, setFilter] = useState<FilterMode>('all');

  // Lightbox
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  // Comment modal
  const [commentPhoto, setCommentPhoto] = useState<PhotoDto | null>(null);

  // Toast message
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 3000);
  }, []);

  const loadGallery = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setErrorState(null);
    setPasswordRequired(false);

    try {
      const [albumData, photoPage] = await Promise.all([
        api.publicGallery.getAlbum(token),
        api.publicGallery.listPhotos(token, { limit: 40 }),
      ]);
      setAlbum(albumData);
      setPhotos(photoPage.items);
      setNextCursor(photoPage.nextCursor);

      // Load selections using stored session ID
      const storedSession = getSessionId(albumData.id);
      if (storedSession) {
        try {
          const state = await api.publicGallery.getSelections(
            token,
            storedSession,
          );
          setSessionIdState(state.sessionId);
          setSelectedPhotoIds(
            new Set(
              state.items
                .filter((i) => i.status === 'SELECTED')
                .map((i) => i.photoId),
            ),
          );
          setSelectionStatus(state.status);
          if (state.status === 'SUBMITTED') setSubmitted(true);
        } catch {
          // Session expired or not found — start fresh
        }
      }
    } catch (err) {
      if (
        err instanceof ApiClientError &&
        err.statusCode === 403 &&
        (err.details as { code?: string } | undefined)?.code ===
          'ALBUM_PASSWORD_REQUIRED'
      ) {
        clearUnlockToken(token);
        const details = err.details as {
          albumName?: string;
          branding?: WorkspaceBrandingDto | null;
        };
        setLockDetails({
          albumName: details.albumName,
          branding: details.branding ?? null,
        });
        setPasswordRequired(true);
      } else if (
        err instanceof ApiClientError &&
        (err.statusCode === 404 || err.statusCode === 403)
      ) {
        setErrorState({
          title: 'Thư viện không khả dụng',
          description:
            'Liên kết thư viện không hợp lệ, đã hết hạn hoặc không công khai. Vui lòng liên hệ nhiếp ảnh gia để nhận liên kết mới.',
        });
      } else {
        setErrorState({
          title: 'Không thể tải thư viện ảnh',
          description: getErrorMessage(
            err,
            'Đã xảy ra lỗi khi tải thư viện ảnh này.',
          ),
        });
      }
    } finally {
      setLoading(false);
    }
  }, [token]);

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !unlockPassword.trim() || unlocking) return;
    setUnlocking(true);
    setUnlockError(null);
    try {
      const res = await api.publicGallery.unlock(token, unlockPassword);
      setUnlockToken(token, res.unlockToken);
      setUnlockPassword('');
      setPasswordRequired(false);
      await loadGallery();
    } catch (err) {
      if (err instanceof ApiClientError && err.statusCode === 401) {
        setUnlockError('Mật khẩu không chính xác. Vui lòng thử lại.');
      } else {
        setUnlockError(getErrorMessage(err, 'Không thể mở khóa thư viện ảnh.'));
      }
    } finally {
      setUnlocking(false);
    }
  };

  useEffect(() => {
    loadGallery();
  }, [loadGallery]);

  const handleLoadMore = async () => {
    if (!nextCursor || loadingMore || !token) return;
    setLoadingMore(true);
    try {
      const page = await api.publicGallery.listPhotos(token, {
        cursor: nextCursor,
        limit: 40,
      });
      setPhotos((prev) => [...prev, ...page.items]);
      setNextCursor(page.nextCursor);
    } catch (err) {
      setErrorState({
        title: 'Không thể tải thêm ảnh',
        description: getErrorMessage(
          err,
          'Không thể tải thêm ảnh. Vui lòng thử lại.',
        ),
      });
    } finally {
      setLoadingMore(false);
    }
  };

  const handleToggleSelection = async (photo: PhotoDto) => {
    if (!token || togglingPhotoId === photo.id || submitted) return;
    setTogglingPhotoId(photo.id);
    try {
      const isSelected = selectedPhotoIds.has(photo.id);
      if (isSelected && sessionId) {
        await api.publicGallery.unselectPhoto(token, photo.id, sessionId);
        setSelectedPhotoIds((prev) => {
          const next = new Set(prev);
          next.delete(photo.id);
          return next;
        });
      } else {
        const { selection, sessionId: newSessionId } =
          await api.publicGallery.selectPhoto(token, photo.id, sessionId);
        const sid = newSessionId || selection.sessionId;
        if (sid) {
          setSessionIdState(sid);
          if (album) setSessionId(album.id, sid);
        }
        setSelectedPhotoIds((prev) => new Set([...prev, photo.id]));
      }
    } catch (err) {
      showToast(getErrorMessage(err, 'Không thể cập nhật lựa chọn.'));
    } finally {
      setTogglingPhotoId(null);
    }
  };

  const handleSubmitSelection = async () => {
    if (!token || !sessionId || submitting || selectedPhotoIds.size === 0)
      return;
    setSubmitting(true);
    try {
      const state = await api.publicGallery.submitSelection(token, sessionId);
      setSelectionStatus(state.status);
      setSubmitted(true);
      showToast('Đã gửi lựa chọn của bạn!');
    } catch (err) {
      showToast(getErrorMessage(err, 'Không thể gửi lựa chọn.'));
    } finally {
      setSubmitting(false);
    }
  };

  const visiblePhotos =
    filter === 'selected'
      ? photos.filter((p) => selectedPhotoIds.has(p.id))
      : photos;

  if (loading) {
    return (
      <div className="min-h-screen bg-zinc-950 flex items-center justify-center">
        <div className="flex items-center gap-3 text-zinc-400">
          <Loader2 className="h-5 w-5 animate-spin text-amber-400" />
          <span className="text-sm">Đang mở thư viện ảnh...</span>
        </div>
      </div>
    );
  }

  if (passwordRequired) {
    const lockBranding = lockDetails?.branding ?? null;
    const lockAccent = lockBranding?.brandPrimaryColor || '#f59e0b';
    const lockBrandName = lockBranding?.brandName || 'PhotoPi';

    return (
      <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col items-center justify-center px-4">
        <div className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-900/70 p-8 shadow-2xl">
          <div className="flex flex-col items-center text-center">
            {lockBranding?.brandLogoUrl ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={resolveMediaUrl(lockBranding.brandLogoUrl)}
                alt={lockBrandName}
                className="h-12 w-12 rounded-xl object-contain bg-zinc-800 p-1"
              />
            ) : (
              <div
                className="flex h-12 w-12 items-center justify-center rounded-2xl border border-zinc-700 bg-zinc-800"
                style={{ color: lockAccent }}
              >
                <LockKeyhole className="h-6 w-6" />
              </div>
            )}

            {lockBranding?.brandName && (
              <p className="mt-3 text-xs font-medium uppercase tracking-wider text-zinc-400">
                {lockBranding.brandName}
              </p>
            )}

            <h1 className="mt-2 text-xl font-semibold text-white">
              {lockDetails?.albumName || 'Thư viện ảnh được bảo vệ'}
            </h1>
            <p className="mt-1.5 text-sm text-zinc-400">
              Nhập mật khẩu do nhiếp ảnh gia cung cấp để xem ảnh.
            </p>
          </div>

          {unlockError && (
            <div className="mt-5 rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-300">
              {unlockError}
            </div>
          )}

          <form onSubmit={handleUnlock} className="mt-6 space-y-4">
            <div>
              <label htmlFor="gallery-password" className="sr-only">
                Mật khẩu thư viện ảnh
              </label>
              <input
                id="gallery-password"
                type="password"
                required
                autoFocus
                value={unlockPassword}
                onChange={(e) => setUnlockPassword(e.target.value)}
                placeholder="Nhập mật khẩu thư viện ảnh"
                className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-4 py-2.5 text-sm text-zinc-100 placeholder-zinc-500 outline-none focus:border-amber-500/60"
              />
            </div>

            <button
              type="submit"
              disabled={unlocking || !unlockPassword.trim()}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold text-zinc-950 transition hover:opacity-90 disabled:opacity-50"
              style={{ backgroundColor: lockAccent }}
            >
              {unlocking && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>
                {unlocking ? 'Đang mở khóa...' : 'Mở khóa thư viện ảnh'}
              </span>
            </button>
          </form>

          <p className="mt-6 text-center text-xs text-zinc-500">
            Được cung cấp bởi {lockBrandName}
          </p>
        </div>
      </div>
    );
  }

  if (errorState || !album) {
    return (
      <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col items-center justify-center px-4 text-center">
        <div className="max-w-md rounded-2xl border border-zinc-800 bg-zinc-900/70 p-8 shadow-2xl">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-zinc-700 bg-zinc-800 text-amber-400">
            <LockKeyhole className="h-6 w-6" />
          </div>
          <h1 className="mt-5 text-xl font-semibold text-white">
            {errorState?.title || 'Thư viện ảnh không khả dụng'}
          </h1>
          <p className="mt-2 text-sm text-zinc-400 leading-relaxed">
            {errorState?.description ||
              'Liên kết thư viện ảnh không hợp lệ, đang ở chế độ riêng tư hoặc đã hết hạn.'}
          </p>
          <Link
            href="/"
            className="mt-6 inline-flex items-center justify-center rounded-xl border border-zinc-700 bg-zinc-800 px-4 py-2 text-xs font-medium text-zinc-200 transition hover:bg-zinc-700"
          >
            Về trang chủ PhotoPi
          </Link>
        </div>
      </div>
    );
  }

  const branding = album.branding ?? null;
  const accentColor = branding?.brandPrimaryColor || '#f59e0b';
  const brandDisplayName = branding?.brandName || 'PhotoPi';

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 pb-28">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-zinc-800/80 bg-zinc-950/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3 min-w-0 pr-4">
            {branding?.brandLogoUrl && (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={resolveMediaUrl(branding.brandLogoUrl)}
                alt={brandDisplayName}
                className="h-9 w-9 shrink-0 rounded-lg object-contain bg-zinc-900 border border-zinc-800 p-0.5"
              />
            )}
            <div className="min-w-0">
              <h1 className="truncate text-lg sm:text-xl font-semibold tracking-tight text-white">
                {album.name}
              </h1>
              <p className="text-xs text-zinc-400">
                {branding?.brandName ? `${branding.brandName} · ` : ''}
                {album.totalPhotos} ảnh
              </p>
            </div>
          </div>

          <Link
            href="/"
            className="inline-flex items-center gap-2 text-xs font-medium text-zinc-400 transition hover:text-zinc-200 shrink-0"
          >
            {branding?.brandLogoUrl ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={resolveMediaUrl(branding.brandLogoUrl)}
                alt={brandDisplayName}
                className="h-4 w-4 rounded object-contain"
              />
            ) : (
              <Aperture className="h-4 w-4" style={{ color: accentColor }} />
            )}
            <span className="hidden sm:inline">
              Được cung cấp bởi {brandDisplayName}
            </span>
          </Link>
        </div>

        {/* Filter bar */}
        <div className="border-t border-zinc-800/60 px-4 py-2 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-7xl flex items-center gap-2">
            <button
              type="button"
              onClick={() => setFilter('all')}
              className={`rounded-full px-3.5 py-1 text-xs font-medium transition ${
                filter === 'all'
                  ? 'bg-zinc-700 text-zinc-100'
                  : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800'
              }`}
            >
              Tất cả
            </button>
            <button
              type="button"
              onClick={() => setFilter('selected')}
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1 text-xs font-medium transition ${
                filter === 'selected'
                  ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                  : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800'
              }`}
            >
              <Heart
                className={`h-3 w-3 ${filter === 'selected' ? 'fill-rose-400 text-rose-400' : ''}`}
              />
              Đã chọn
              {selectedPhotoIds.size > 0 && (
                <span
                  className={`ml-0.5 rounded-full px-1.5 py-0.5 text-[10px] leading-none font-semibold ${
                    filter === 'selected'
                      ? 'bg-rose-500/30 text-rose-200'
                      : 'bg-zinc-700 text-zinc-300'
                  }`}
                >
                  {selectedPhotoIds.size}
                </span>
              )}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-3 py-6 sm:px-6 sm:py-8 lg:px-8">
        {visiblePhotos.length === 0 ? (
          <div className="mt-10 rounded-2xl border border-dashed border-zinc-800 bg-zinc-900/40 p-12 text-center">
            <Images className="mx-auto h-10 w-10 text-zinc-500" />
            <p className="mt-4 text-sm text-zinc-400">
              {filter === 'selected'
                ? 'Bạn chưa chọn ảnh nào. Nhấn biểu tượng trái tim trên ảnh để thêm vào mục yêu thích.'
                : 'Thư viện ảnh này chưa có ảnh.'}
            </p>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3.5 md:grid-cols-4 lg:grid-cols-5">
              {visiblePhotos.map((photo, index) => {
                const isSelected = selectedPhotoIds.has(photo.id);
                const isToggling = togglingPhotoId === photo.id;
                // find the index in the original photos array for the lightbox
                const originalIndex = photos.indexOf(photo);
                return (
                  <div
                    key={photo.id}
                    className={`group relative aspect-[4/3] overflow-hidden rounded-lg sm:rounded-xl border bg-zinc-900 ${
                      isSelected
                        ? 'border-amber-500/70 ring-2 ring-amber-500/40'
                        : 'border-zinc-800/80'
                    }`}
                  >
                    {/* Photo image (click → lightbox) */}
                    <button
                      type="button"
                      onClick={() =>
                        setLightboxIndex(
                          originalIndex >= 0 ? originalIndex : index,
                        )
                      }
                      className="absolute inset-0 w-full h-full focus:outline-none focus:ring-2 focus:ring-amber-500/60 focus:ring-inset"
                      aria-label={`Mở ảnh ${photo.filename}`}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={resolveMediaUrl(
                          photo.urls.grid || photo.urls.thumbnail,
                        )}
                        alt={photo.filename}
                        loading="lazy"
                        className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                      />
                      <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 via-black/25 to-transparent p-2 opacity-0 transition group-hover:opacity-100">
                        <p className="truncate text-left text-[11px] font-medium text-zinc-100">
                          {photo.filename}
                        </p>
                      </div>
                    </button>

                    {/* Action buttons overlay (top-right) */}
                    <div className="absolute top-1.5 right-1.5 flex flex-col gap-1 z-10">
                      {/* Comment button */}
                      <button
                        type="button"
                        onClick={() => setCommentPhoto(photo)}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-zinc-700/80 bg-zinc-900/80 text-zinc-400 opacity-0 group-hover:opacity-100 transition hover:text-zinc-200 hover:bg-zinc-800 backdrop-blur-sm"
                        aria-label="Bình luận"
                      >
                        <MessageCircle className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    {/* Heart button (bottom-right, always visible) */}
                    <button
                      type="button"
                      onClick={() => handleToggleSelection(photo)}
                      disabled={isToggling || submitted}
                      className={`absolute bottom-1.5 right-1.5 z-10 inline-flex h-8 w-8 items-center justify-center rounded-full border backdrop-blur-sm transition ${
                        isSelected
                          ? 'border-rose-500/50 bg-rose-500/20 text-rose-400 hover:bg-rose-500/30'
                          : 'border-zinc-700/80 bg-zinc-900/80 text-zinc-400 opacity-0 group-hover:opacity-100 hover:text-rose-400 hover:border-rose-500/40'
                      } disabled:cursor-not-allowed disabled:opacity-60`}
                      aria-label={isSelected ? 'Bỏ chọn ảnh' : 'Chọn ảnh'}
                      aria-pressed={isSelected}
                    >
                      {isToggling ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Heart
                          className={`h-4 w-4 transition-transform ${
                            isSelected
                              ? 'fill-rose-500 text-rose-500 scale-110'
                              : ''
                          }`}
                        />
                      )}
                    </button>
                  </div>
                );
              })}
            </div>

            {nextCursor && filter === 'all' && (
              <div className="mt-10 flex justify-center">
                <button
                  type="button"
                  onClick={handleLoadMore}
                  disabled={loadingMore}
                  className="inline-flex items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-900 px-6 py-2.5 text-sm font-medium text-zinc-200 transition hover:border-zinc-700 hover:bg-zinc-800 disabled:opacity-60"
                >
                  {loadingMore && <Loader2 className="h-4 w-4 animate-spin" />}
                  <span>
                    {loadingMore ? 'Đang tải thêm...' : 'Tải thêm ảnh'}
                  </span>
                </button>
              </div>
            )}
          </>
        )}
      </main>

      {/* Footer */}
      <footer className="mx-auto max-w-7xl px-4 py-8 text-center text-xs text-zinc-500 sm:px-6 lg:px-8">
        Được cung cấp bởi {brandDisplayName}
      </footer>

      {/* Sticky bottom bar */}
      <div className="fixed bottom-0 inset-x-0 z-40 border-t border-zinc-800/80 bg-zinc-950/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6 lg:px-8">
          <div className="flex items-center gap-2 text-sm">
            <Heart
              className={`h-4 w-4 shrink-0 ${
                selectedPhotoIds.size > 0
                  ? 'fill-rose-500 text-rose-500'
                  : 'text-zinc-500'
              }`}
            />
            <span className="text-zinc-300 font-medium">
              {selectedPhotoIds.size}{' '}
              <span className="text-zinc-500 font-normal">ảnh đã chọn</span>
            </span>
          </div>

          {submitted || selectionStatus === 'SUBMITTED' ? (
            <div className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 px-4 py-2 text-sm font-semibold text-emerald-300">
              <CheckCircle2 className="h-4 w-4" />
              Đã gửi lựa chọn
            </div>
          ) : (
            <button
              type="button"
              onClick={handleSubmitSelection}
              disabled={submitting || selectedPhotoIds.size === 0}
              className="inline-flex items-center gap-2 rounded-xl px-5 py-2 text-sm font-semibold text-zinc-950 transition hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed"
              style={{ backgroundColor: accentColor }}
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              Gửi lựa chọn
            </button>
          )}
        </div>
      </div>

      {/* Lightbox */}
      <PhotoLightbox
        photos={photos}
        activeIndex={lightboxIndex}
        onClose={() => setLightboxIndex(null)}
        onSelectIndex={setLightboxIndex}
      />

      {/* Comment modal */}
      {commentPhoto && (
        <CommentModal
          photo={commentPhoto}
          token={token}
          sessionId={sessionId}
          onClose={() => setCommentPhoto(null)}
          onOpenLightbox={() => {
            const idx = photos.indexOf(commentPhoto);
            setLightboxIndex(idx >= 0 ? idx : null);
            setCommentPhoto(null);
          }}
        />
      )}

      {/* Toast */}
      {toast && (
        <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-50 rounded-xl border border-zinc-700 bg-zinc-800 px-4 py-2.5 text-sm text-zinc-100 shadow-xl pointer-events-none">
          {toast}
        </div>
      )}
    </div>
  );
}
