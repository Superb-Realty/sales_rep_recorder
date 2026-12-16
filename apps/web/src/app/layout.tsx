import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = { title: "Sales Meeting Recorder", description: "Superb Realty sales head dashboard" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (<html lang="en"><body>{children}</body></html>);
}
