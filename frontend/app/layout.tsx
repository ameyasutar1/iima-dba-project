import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { Providers } from "./providers";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });

export const metadata: Metadata = {
  title: { default: "ShopSphere", template: "%s · ShopSphere" },
  description: "ShopSphere - electronics, fashion, home and books, delivered across India.",
  applicationName: "ShopSphere",
  // "Add to Home Screen" on iPhone opens the store full-screen, like an app.
  appleWebApp: { capable: true, title: "ShopSphere", statusBarStyle: "default" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: "#257de0",
  // Lay out edge to edge on notched phones; safe-area insets pad the fixed bars.
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN" className={inter.variable}>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
