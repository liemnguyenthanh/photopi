import Link from 'next/link';
import {
  Aperture,
  ArrowRight,
  FolderGit2,
  Images,
  Share2,
  Sparkles,
} from 'lucide-react';

export default function HomePage() {
  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col">
      <header className="border-b border-zinc-800/80 bg-zinc-950/80 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-400">
              <Aperture className="h-5 w-5" />
            </span>
            <span className="text-lg font-semibold tracking-tight">
              PhotoPi
            </span>
          </Link>

          <nav className="flex shrink-0 items-center gap-1 sm:gap-3">
            <Link
              href="/login"
              className="whitespace-nowrap rounded-lg px-2 py-2 text-xs font-medium text-zinc-300 transition hover:bg-zinc-900 hover:text-white sm:px-3.5 sm:text-sm"
            >
              Đăng nhập
            </Link>
            <Link
              href="/register"
              className="whitespace-nowrap rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-2 text-xs font-medium text-zinc-100 transition hover:border-zinc-600 hover:bg-zinc-800 sm:px-3.5 sm:text-sm"
            >
              Tạo tài khoản
            </Link>
            <Link
              href="/dashboard"
              className="hidden items-center gap-1.5 whitespace-nowrap rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-zinc-950 transition hover:bg-amber-400 sm:inline-flex"
            >
              <span>Bảng điều khiển</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          </nav>
        </div>
      </header>

      <main className="flex-1">
        <section className="mx-auto max-w-6xl px-4 py-20 sm:px-6 sm:py-28">
          <div className="max-w-3xl">
            <div className="inline-flex items-center gap-2 rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1 text-xs font-medium text-amber-300 mb-6">
              <Sparkles className="h-3.5 w-3.5" />
              <span>Phiên bản 1 · Thư viện ảnh studio</span>
            </div>

            <h1 className="text-4xl font-semibold tracking-tight text-white sm:text-6xl leading-[1.1]">
              Thư viện ảnh khách hàng tốc độ cao, đồng bộ trực tiếp từ Google
              Drive.
            </h1>

            <p className="mt-6 text-lg text-zinc-400 leading-relaxed max-w-2xl">
              Kết nối thư mục ảnh buổi chụp, tự động tạo bản xem trước tối ưu và
              chia sẻ thư viện riêng tư, ưu tiên thiết bị di động với khách hàng
              chỉ trong vài giây.
            </p>

            <div className="mt-10 flex flex-wrap items-center gap-4">
              <Link
                href="/register"
                className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-6 py-3 text-sm font-semibold text-zinc-950 shadow-lg shadow-amber-500/10 transition hover:bg-amber-400"
              >
                <span>Bắt đầu sử dụng</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/login"
                className="inline-flex items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-900 px-6 py-3 text-sm font-medium text-zinc-200 transition hover:border-zinc-700 hover:bg-zinc-800"
              >
                Đăng nhập vào studio
              </Link>
              <Link
                href="/dashboard"
                className="inline-flex items-center gap-2 rounded-xl border border-zinc-800/70 px-5 py-3 text-sm font-medium text-zinc-400 transition hover:border-zinc-700 hover:text-zinc-200"
              >
                Mở bảng điều khiển
              </Link>
            </div>
          </div>

          <div className="mt-20 grid gap-6 sm:grid-cols-3">
            <div className="rounded-2xl border border-zinc-800/80 bg-zinc-900/50 p-6">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-zinc-800 text-amber-400 mb-4">
                <FolderGit2 className="h-5 w-5" />
              </div>
              <h2 className="text-base font-semibold text-zinc-100">
                Nhập ảnh từ Drive
              </h2>
              <p className="mt-2 text-sm text-zinc-400 leading-relaxed">
                Dán liên kết thư mục Google Drive (hoặc dùng thư mục mẫu) để
                theo dõi tiến độ nhập ảnh và thử lại chỉ với một lần nhấn.
              </p>
            </div>

            <div className="rounded-2xl border border-zinc-800/80 bg-zinc-900/50 p-6">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-zinc-800 text-amber-400 mb-4">
                <Images className="h-5 w-5" />
              </div>
              <h2 className="text-base font-semibold text-zinc-100">
                Ảnh tối ưu
              </h2>
              <p className="mt-2 text-sm text-zinc-400 leading-relaxed">
                Ảnh thu nhỏ tải nhanh, xem trước toàn màn hình sắc nét và điều
                hướng bằng bàn phím.
              </p>
            </div>

            <div className="rounded-2xl border border-zinc-800/80 bg-zinc-900/50 p-6">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-zinc-800 text-amber-400 mb-4">
                <Share2 className="h-5 w-5" />
              </div>
              <h2 className="text-base font-semibold text-zinc-100">
                Liên kết riêng tư cho khách
              </h2>
              <p className="mt-2 text-sm text-zinc-400 leading-relaxed">
                Chia sẻ thư viện ảnh bằng liên kết riêng, không cần tài khoản;
                bật hoặc tắt quyền truy cập ngay trong studio.
              </p>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
