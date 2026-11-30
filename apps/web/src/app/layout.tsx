import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'PhotoPi — Studio Client Gallery',
  description:
    'Import Google Drive shoots and deliver crisp, fast client photo galleries.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-zinc-950 text-zinc-100 font-sans">
        {children}
      </body>
    </html>
  );
}
