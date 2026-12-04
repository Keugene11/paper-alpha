import "./globals.css";
import type { Metadata } from "next";
import { themeScript } from "@/components/ThemeToggle";

export const metadata: Metadata = {
  title: "Paper Alpha — an AI runs $100k against the S&P 500",
  description: "Claude picks stocks with $100,000 of paper money. Every bet researched, tracked live and explained.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
