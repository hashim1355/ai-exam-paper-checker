import type { Metadata } from "next";
import "katex/dist/katex.min.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "AI Exam Paper Checker & Grader Pro",
  description:
    "Ultra-fast AI Exam Paper Checking & Whole-Class Grading Platform with Lenient/Moderate/Strict policies, Admin Dashboard, and Excel/PDF reports.",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
