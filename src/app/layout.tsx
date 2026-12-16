import type { Metadata, Viewport } from 'next';
import 'leaflet/dist/leaflet.css';
import './globals.css';
import BottomNav from '@/components/BottomNav';
import PushPrefsSync from '@/components/PushPrefsSync';
import AccountSync from '@/components/AccountSync';
import UsageTracker from '@/components/UsageTracker';
import ThemeWatcher from '@/components/ThemeWatcher';
import { THEME_INIT_SCRIPT } from '@/lib/theme';

export const metadata: Metadata = {
  title: '동서대학교 통합 캠퍼스',
  description: '공지사항, 학사일정, 학식메뉴를 한눈에 확인하는 동서대 포털 어플',
  manifest: '/manifest.json',
  icons: {
    icon: [
      { url: '/favicon.ico', sizes: '16x16 32x32' },
      { url: '/icon-192.png', sizes: '192x192', type: 'image/png' },
    ],
    apple: '/apple-touch-icon.png',
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: '동서대 캠퍼스',
  },
};

export const viewport: Viewport = {
  themeColor: '#9e1b32',
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="ko" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
        <meta name="apple-mobile-web-app-capable" content="yes" />
      </head>
      <body>
        <div className="mobile-container relative pb-20">
          {children}
          <BottomNav />
          <PushPrefsSync />
          <AccountSync />
          <UsageTracker />
          <ThemeWatcher />
        </div>
      </body>
    </html>
  );
}
