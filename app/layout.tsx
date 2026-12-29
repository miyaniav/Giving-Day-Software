import type { Metadata } from 'next';
import { Fraunces, Plus_Jakarta_Sans, JetBrains_Mono } from 'next/font/google';
import './globals.css';
import { FirebaseProvider } from '@/components/FirebaseProvider';
import { ErrorBoundary } from '@/components/ErrorBoundary';

const siteUrl = process.env.APP_URL || process.env.NEXT_PUBLIC_SITE_URL;

const fraunces = Fraunces({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-fraunces',
  display: 'swap',
});

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-plus-jakarta',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-jetbrains-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  ...(siteUrl ? { metadataBase: new URL(siteUrl) } : {}),
  title: 'FundGrid — University Fundraising & Giving Day Platform',
  description:
    'Multi-tenant university crowdfunding and Giving Day platform with USC as flagship institution, role-based administration, international multi-currency giving, and automated tax receipts.',
  openGraph: {
    title: 'FundGrid — University Fundraising & Giving Day Platform',
    description:
      'Multi-tenant university crowdfunding and Giving Day platform with role-based portals, international FX giving, peer-to-peer tools, and automated IRS tax receipts.',
    type: 'website',
    ...(siteUrl ? { url: siteUrl } : {}),
  },
  ...(siteUrl ? { alternates: { canonical: '/' } } : {}),
  twitter: {
    card: 'summary_large_image',
    title: 'FundGrid — University Fundraising & Giving Day Platform',
    description:
      'Multi-tenant university crowdfunding and Giving Day platform with USC flagship showcase.',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${fraunces.variable} ${plusJakarta.variable} ${jetbrainsMono.variable}`}
    >
      <body className="min-h-screen bg-[#FAFAFA] text-slate-900 font-sans antialiased" suppressHydrationWarning>
        <ErrorBoundary>
          <FirebaseProvider>{children}</FirebaseProvider>
        </ErrorBoundary>
      </body>
    </html>
  );
}
