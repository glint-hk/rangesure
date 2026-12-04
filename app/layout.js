import { Inter, Instrument_Serif, JetBrains_Mono } from 'next/font/google';
import { Analytics } from '@vercel/analytics/next';
import './globals.css';

const inter = Inter({ subsets: ['latin'], variable: '--font-inter' });
const display = Instrument_Serif({
  subsets: ['latin'],
  weight: '400',
  style: ['normal', 'italic'],
  variable: '--font-display-serif',
});
const mono = JetBrains_Mono({ subsets: ['latin'], weight: ['400', '500'], variable: '--font-mono-face' });

export const viewport = { themeColor: '#0a0b0e', colorScheme: 'dark' };

export const metadata = {
  title: 'Dyaus RangeSure · AI range and cost-per-km for electric trucks',
  description:
    'Will this electric truck make the trip, and what will each kilometre cost? An AI proof of concept by Dyaus Advisory, created by Hrishikesh Kumar.',
  applicationName: 'Dyaus RangeSure',
  authors: [{ name: 'Hrishikesh Kumar' }, { name: 'Dyaus Advisory', url: 'https://dyausadvisory.live' }],
  openGraph: {
    title: 'Dyaus RangeSure',
    description:
      'Predict range, price cost-per-km, and underwrite a route guarantee for electric trucks. An AI proof of concept by Dyaus Advisory.',
    siteName: 'Dyaus RangeSure',
    type: 'website',
  },
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" className={`${inter.variable} ${display.variable} ${mono.variable}`}>
      <body>
        {children}
        <Analytics />
      </body>
    </html>
  );
}
