import type { Metadata } from "next";
import { Plus_Jakarta_Sans, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-plus-jakarta",
  weight: ["400", "500", "600", "700"],
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  weight: ["400", "500", "600", "700"],
});

export const metadata: Metadata = {
  title: "Mobil Elmo | Telemetry, 3D & PID Control",
  description:
    "Live automotive telemetry cockpit, 3D Three.js robot visualizer, dead-reckoning trajectory projection, and Flash PID tuning for Mobil Elmo ESP32-S3.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id" className={`${plusJakarta.variable} ${jetbrainsMono.variable}`}>
      <body className="antialiased selection:bg-[#c8f135] selection:text-[#0b0c0e]">
        {children}
      </body>
    </html>
  );
}
