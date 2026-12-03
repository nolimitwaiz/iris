import type { Metadata, Viewport } from 'next';
import { DM_Sans } from 'next/font/google';
import Script from 'next/script';
import { ToastProvider } from '@/components/ToastProvider';
import './globals.css';

const dmSans = DM_Sans({
  variable: '--font-sans',
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
});

export const metadata: Metadata = {
  title: 'Iris — Heart Health Companion',
  description: 'AI-powered heart failure care management',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'Iris',
  },
  formatDetection: {
    telephone: false,
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: 'cover',
};

/**
 * Resolves the theme before the first paint.
 *
 * Has to be inline and synchronous. Anything that runs after hydration paints the default
 * palette first, so a dark-mode user sees a white flash on every load. It deliberately
 * repeats the small amount of logic in lib/theme.ts — importing a module here would defeat
 * the point. Keep the two in step.
 */
const THEME_BOOT = `(function(){try{
  var c = localStorage.getItem('iris_theme');
  var r = (c === 'light' || c === 'dark') ? c
        : (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  document.documentElement.setAttribute('data-theme', r);
  document.documentElement.style.colorScheme = r;
}catch(e){}})()`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${dmSans.variable}`} suppressHydrationWarning>
      <body className="font-sans antialiased" style={{
        margin: 0, padding: 0,
        width: '100%', minHeight: '100dvh',
        WebkitTextSizeAdjust: '100%',
        WebkitTapHighlightColor: 'transparent',
      }}>
        {/* next/script rather than a bare <script>: React 19 refuses to execute a script
            element returned from a client render and logs an error every time the tree
            re-renders. beforeInteractive hands it to Next, which emits it into the document
            itself, so it runs once before hydration and stays silent. */}
        <Script id="iris-theme-boot" strategy="beforeInteractive">
          {THEME_BOOT}
        </Script>
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
