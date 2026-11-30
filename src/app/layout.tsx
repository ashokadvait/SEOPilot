import type { Metadata } from "next";
import { Suspense } from "react";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { Sidebar } from "@/components/Sidebar";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "OpenAutoSEO — Free Open-Source AI SEO & GEO Autopilot",
  description:
    "Self-hostable, free recreation of AutoSEO. Automated keyword calendars, SEO + AI-search (GEO) long-form articles, smart internal linking, and Sanity/WordPress auto-publishing.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased dark`}
    >
      <body className="min-h-full bg-[#09090b] text-zinc-100 flex">
        <Suspense fallback={<div className="w-64 shrink-0 border-r border-zinc-800/80 bg-[#0c0c0f]" />}>
          <Sidebar />
        </Suspense>
        <main className="flex-1 min-w-0 px-8 py-8 max-w-6xl mx-auto w-full">
          <Suspense fallback={null}>{children}</Suspense>
        </main>
      </body>
    </html>
  );
}
