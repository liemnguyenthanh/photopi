'use client';

import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import type { PhotoDto } from '@photopi/contracts';
import { resolveMediaUrl } from '@/lib/api';

interface PhotoLightboxProps {
  photos: PhotoDto[];
  activeIndex: number | null;
  onClose: () => void;
  onSelectIndex: (index: number) => void;
}

function LightboxImage({ photo }: { photo: PhotoDto }) {
  const [previewLoaded, setPreviewLoaded] = useState(false);
  const thumbnailUrl = resolveMediaUrl(photo.urls.thumbnail);
  const previewUrl = resolveMediaUrl(photo.urls.preview || photo.urls.grid);

  return (
    <div className="grid max-w-full items-center justify-items-center">
      {/* Show the small Drive thumbnail while the higher-quality preview is generated. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={thumbnailUrl}
        alt=""
        aria-hidden="true"
        width={photo.width ?? 300}
        height={photo.height ?? 200}
        className={`col-start-1 row-start-1 max-h-[calc(100vh-8rem)] max-w-[calc(100vw-2rem)] rounded-lg object-contain blur-[1px] shadow-2xl transition-opacity duration-200 ${previewLoaded ? 'opacity-0' : 'opacity-100'}`}
      />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={previewUrl}
        alt={photo.filename}
        width={photo.width ?? 1600}
        height={photo.height ?? 1067}
        onLoad={() => setPreviewLoaded(true)}
        className={`z-10 col-start-1 row-start-1 max-h-[calc(100vh-8rem)] max-w-[calc(100vw-2rem)] rounded-lg object-contain shadow-2xl transition-opacity duration-200 ${previewLoaded ? 'opacity-100' : 'opacity-0'}`}
      />
    </div>
  );
}

export function PhotoLightbox({
  photos,
  activeIndex,
  onClose,
  onSelectIndex,
}: PhotoLightboxProps) {
  const isOpen =
    activeIndex !== null && activeIndex >= 0 && activeIndex < photos.length;
  const currentPhoto = isOpen ? photos[activeIndex] : null;
  const hasPrev = activeIndex !== null && activeIndex > 0;
  const hasNext = activeIndex !== null && activeIndex < photos.length - 1;

  useEffect(() => {
    if (!isOpen || activeIndex === null) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      } else if (event.key === 'ArrowLeft' && activeIndex > 0) {
        event.preventDefault();
        onSelectIndex(activeIndex - 1);
      } else if (
        event.key === 'ArrowRight' &&
        activeIndex < photos.length - 1
      ) {
        event.preventDefault();
        onSelectIndex(activeIndex + 1);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [isOpen, activeIndex, photos.length, onClose, onSelectIndex]);

  return (
    <AnimatePresence>
      {isOpen && currentPhoto && activeIndex !== null && (
        <motion.div
          key="photo-lightbox"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="fixed inset-0 z-50 flex flex-col bg-zinc-950/95 backdrop-blur-md"
          role="dialog"
          aria-modal="true"
          aria-label={currentPhoto.filename}
        >
          {/* Top bar */}
          <div className="flex items-center justify-between px-4 py-3 sm:px-6 border-b border-zinc-800/80">
            <div className="min-w-0 pr-4">
              <p className="truncate text-sm font-medium text-zinc-100">
                {currentPhoto.filename}
              </p>
              <p className="text-xs text-zinc-400">
                Ảnh {activeIndex + 1} / {photos.length}
                {currentPhoto.width && currentPhoto.height
                  ? ` · ${currentPhoto.width} × ${currentPhoto.height}`
                  : ''}
              </p>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-zinc-800 bg-zinc-900/80 text-zinc-300 transition hover:border-zinc-700 hover:bg-zinc-800 hover:text-white"
              aria-label="Đóng ảnh toàn màn hình"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Main stage */}
          <div
            className="relative flex flex-1 items-center justify-center overflow-hidden p-4 sm:p-8"
            onClick={onClose}
          >
            {hasPrev && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectIndex(activeIndex - 1);
                }}
                className="absolute left-3 sm:left-6 z-10 inline-flex h-11 w-11 items-center justify-center rounded-full border border-zinc-800 bg-zinc-900/85 text-zinc-200 shadow-lg transition hover:border-zinc-700 hover:bg-zinc-800 hover:text-white"
                aria-label="Ảnh trước"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
            )}

            <motion.div
              key={currentPhoto.id}
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.98 }}
              transition={{ duration: 0.18 }}
              className="relative flex max-h-full max-w-full items-center justify-center"
              onClick={(e) => e.stopPropagation()}
            >
              <LightboxImage key={currentPhoto.id} photo={currentPhoto} />
            </motion.div>

            {hasNext && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectIndex(activeIndex + 1);
                }}
                className="absolute right-3 sm:right-6 z-10 inline-flex h-11 w-11 items-center justify-center rounded-full border border-zinc-800 bg-zinc-900/85 text-zinc-200 shadow-lg transition hover:border-zinc-700 hover:bg-zinc-800 hover:text-white"
                aria-label="Ảnh tiếp theo"
              >
                <ChevronRight className="h-5 w-5" />
              </button>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
