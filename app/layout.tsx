import type { Metadata, Viewport } from "next";
import "./globals.css";
import Providers from "@/components/Providers";

export const metadata: Metadata = { title: "Learning Mate AI", description: "Verified, timestamp-cited AI for YouTube lectures" };
export const viewport: Viewport = { themeColor: "#0b1020", width: "device-width", initialScale: 1 };

// Runs before paint so the saved theme/language are applied with no flash.
const boot = `try{var d=document.documentElement,l=localStorage.getItem('lm_lang'),t=localStorage.getItem('lm_theme');
d.lang=l==='bn'?'bn':'en';d.dataset.theme=t==='light'?'light':'dark';}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="dark" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: boot }} /></head>
      <body><Providers>{children}</Providers></body>
    </html>
  );
}
