import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "https://ionstorm-air-combat.vercel.app";
const DESCRIPTION =
  "Own the storm. Break the formation. IONSTORM: SKYFRONT is a procedural WebGL2 air-combat game: fly the VX-9 Wraith across four operations in the Veyra Expanse against swarm flights, shielded gunships and the SOVEREIGN dreadnought.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "IONSTORM: SKYFRONT — VX-9 Wraith air combat",
    template: "%s · IONSTORM: SKYFRONT",
  },
  description: DESCRIPTION,
  applicationName: "IONSTORM: SKYFRONT",
  keywords: [
    "IONSTORM",
    "SKYFRONT",
    "air combat game",
    "WebGL2",
    "Three.js",
    "procedural game",
    "PWA game",
    "flight sim",
  ],
  authors: [{ name: "devtechedge", url: "https://github.com/devtechedge" }],
  creator: "devtechedge",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "IONSTORM",
  },
  formatDetection: { telephone: false, email: false, address: false },
  openGraph: {
    type: "website",
    url: SITE_URL,
    siteName: "IONSTORM: SKYFRONT",
    title: "IONSTORM: SKYFRONT — VX-9 Wraith air combat",
    description: DESCRIPTION,
    images: [{ url: "/og.png", width: 1200, height: 630, alt: "IONSTORM: SKYFRONT" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "IONSTORM: SKYFRONT",
    description: DESCRIPTION,
    images: ["/og.png"],
  },
  robots: { index: true, follow: true },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
  themeColor: "#04070d",
  colorScheme: "dark",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
