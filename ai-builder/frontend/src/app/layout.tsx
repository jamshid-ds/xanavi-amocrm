import type { Metadata } from "next";
import "./globals.css";
import { LanguageProvider } from "@/lib/LanguageContext";
import RunningBotsNotification from "@/components/RunningBotsNotification";

export const metadata: Metadata = {
  title: "AI Bot Builder - Xanavi",
  description: "Visual AI Bot Builder Platform",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased">
        <LanguageProvider>
          {children}
          <RunningBotsNotification />
        </LanguageProvider>
      </body>
    </html>
  );
}
