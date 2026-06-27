import type { Metadata } from "next";
import "./globals.css";
import PlatformInitializer from "./PlatformInitializer";

export const metadata: Metadata = {
  title: "File Converter - Simple & Easy File Conversion",
  description:
    "Convert PDF to images, images to PDF, create GIFs, generate Minecraft icons, and convert video formats - all in one simple tool.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          rel="preconnect"
          href="https://fonts.gstatic.com"
          crossOrigin="anonymous"
        />
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&display=swap"
          rel="stylesheet"
        />
        <meta name="theme-color" content="#ffffff" />
        <link rel="apple-touch-icon" href="/icon.png" />
      </head>
      <body>
        <PlatformInitializer />
        <header className="sticky top-0 z-[100] bg-white border-b border-m3-outline-variant px-6 py-4">
          <div className="max-w-[1200px] mx-auto flex items-center justify-between">
            <a
              href="/"
              className="flex items-center gap-3 no-underline text-m3-on-surface group"
            >
              <div className="w-10 h-10 rounded-xl bg-m3-surface-variant flex items-center justify-center overflow-hidden border border-m3-outline-variant group-hover:scale-105 transition-transform">
                <img src="/icon.png" alt="Logo" className="w-7 h-7 object-contain" />
              </div>
              <span className="text-xl font-medium tracking-tight">
                MyFormatFactory
              </span>
            </a>
            <nav className="flex items-center gap-1">
              {[
                { name: "PDF Fusion", href: "/pdf-fusion" },
                { name: "PDF to Word", href: "/pdf-to-docx" },
                { name: "PDF Tools", href: "/pdf-converter" },
                { name: "Minecraft", href: "/minecraft-icon" },
                { name: "Video", href: "/video-converter" },
                { name: "GIF Maker", href: "/gif-maker" },
              ].map((item) => (
                <a
                  key={item.href}
                  href={item.href}
                  className="px-4 py-2 rounded-full no-underline text-m3-on-surface-variant text-sm font-medium hover:bg-m3-surface-variant transition-colors"
                >
                  {item.name}
                </a>
              ))}
            </nav>
          </div>
        </header>
        <main className="min-height-[calc(100vh-73px)] px-6 py-8 max-w-[1200px] mx-auto">
          {children}
        </main>
      </body>
    </html>
  );
}
