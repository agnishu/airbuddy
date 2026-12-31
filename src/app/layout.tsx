import type { Metadata, Viewport } from "next";
import { Geist } from "next/font/google";
import { Analytics } from "@vercel/analytics/next";
import { InstallBanner } from "@/components/InstallPrompt";
import { NavHistory } from "@/components/NavHistory";
import { ServiceWorkerSetup } from "@/components/ServiceWorkerSetup";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Airbuddy",
  description: "Share a cab to or from the airport with someone nearby.",
  appleWebApp: { capable: true, title: "Airbuddy", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  themeColor: "#0369a1",
  // Light from the first frame, so the app never flashes black while it loads.
  colorScheme: "light",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} h-full antialiased`} style={{ backgroundColor: "#f8fafc" }}>
      <head>
        {/* Keep Android's install offer so the Home Screen prompt can show it with one tap. */}
        <script
          dangerouslySetInnerHTML={{
            __html:
              "addEventListener('beforeinstallprompt',function(e){e.preventDefault();window.__installEvent=e;dispatchEvent(new Event('installready'))})",
          }}
        />
      </head>
      <body className="min-h-full bg-slate-50 text-slate-900">
        <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col">
          <InstallBanner />
          {children}
        </div>
        {/* Cookie-free page visit counts (Vercel Web Analytics). */}
        <Analytics />
        <NavHistory />
        <ServiceWorkerSetup />
      </body>
    </html>
  );
}
