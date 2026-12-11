
import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "BOUESTI CHAT",
    template: "%s | BOUESTI CHAT",
  },
  description:
    "Connect, chat, and meet fellow students at Bamidele Olumilua University of Education, Science and Technology.",
  applicationName: "BOUESTI CHAT",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "BOUESTI CHAT",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#2563eb",
};

export default function RootLayout({
  children,
}: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className="h-full antialiased"
    >
      <body className="min-h-full flex flex-col">
        {children}
      </body>
    </html>
  );
}
