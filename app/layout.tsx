import type { Metadata } from "next";
import { Analytics } from "@vercel/analytics/react";
import { SpeedInsights } from "@vercel/speed-insights/next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Model Router Playground - Compare Claude, GPT and Gemini side by side",
  description: "Free dev tool. Paste a prompt, set a budget. Fan-out to Claude, GPT and Gemini in parallel and see latency, cost and outputs side by side. Copy the routing snippet straight into your Next.js app.",
  openGraph: {
    title: "Model Router Playground",
    description: "Stop coupling to one model. Fan-out across Claude, GPT and Gemini with a budget cap.",
    type: "website",
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>
        {children}
        <Analytics />
        <SpeedInsights />
      </body>
    </html>
  );
}
