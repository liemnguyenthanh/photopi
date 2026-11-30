import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'PhotoPi — Thư viện ảnh studio',
  description: 'Tạo thư viện ảnh khách hàng chuyên nghiệp từ Google Drive.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="vi" className="dark">
      <body className="min-h-screen bg-zinc-950 text-zinc-100 font-sans">
        {children}
      </body>
    </html>
  );
}
