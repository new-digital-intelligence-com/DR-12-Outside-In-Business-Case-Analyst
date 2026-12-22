import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";
import "./workspaces.css";
import PortalFrame from "@/components/PortalFrame";

const monaSans = localFont({
  src: "../../public/brand/mona-sans.woff2",
  variable: "--font-mona-sans",
  weight: "400 700",
  display: "swap",
});

export const metadata: Metadata = {
  icons: { icon: "/brand/ndi-logo.png", apple: "/brand/ndi-logo.png" },
  title: "Business Case | New Digital Intelligence",
  description:
    "Outside-in AI opportunity assessment: FTE mapping, prioritization matrix and business case.",
};

export const viewport = {
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={`${monaSans.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col bg-slate-50 text-slate-900">
        <PortalFrame>{children}</PortalFrame>
      </body>
    </html>
  );
}
