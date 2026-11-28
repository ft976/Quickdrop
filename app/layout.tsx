import type { Metadata } from 'next';
import { JetBrains_Mono, Plus_Jakarta_Sans } from 'next/font/google';
import { AppShell } from '@/components/AppShell';
import './globals.css';

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-sans',
  display: 'swap',
});

const jetBrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'QuickDrop — Temporary Text & File Sharing',
  description: 'Share text or files temporarily using a 6-digit secret code.',
  openGraph: {
    title: 'QuickDrop — Temporary Text & File Sharing',
    description: 'Share text or files temporarily using a 6-digit secret code.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'QuickDrop — Temporary Text & File Sharing',
    description: 'Share text or files temporarily using a 6-digit secret code.',
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      className={`${plusJakartaSans.variable} ${jetBrainsMono.variable}`}
    >
      <body
        suppressHydrationWarning
        className="min-h-screen bg-[#FAFAFA] text-[#111827] font-sans antialiased selection:bg-[#0F766E]/15 selection:text-[#0F766E]"
      >
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
