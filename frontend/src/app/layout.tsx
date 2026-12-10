import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'VeloClass — Interactive E-Learning Platform',
  description: 'Next-gen virtual classroom with synchronized annotations, LaTeX quiz engine, and threaded document Q&A.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="min-h-screen bg-slate-50 text-slate-900 antialiased dark:bg-slate-950 dark:text-slate-100">
        {children}
      </body>
    </html>
  );
}
