import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "108|Future – Phương pháp và hệ thống cảnh báo tương tác thuốc và theo dõi tác dụng phụ, tuân thủ điều trị ở người bệnh ung thư",
  description: "Phương pháp và hệ thống cảnh báo tương tác thuốc và theo dõi tác dụng phụ, tuân thủ điều trị ở người bệnh ung thư",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi">
      <head>
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Source+Serif+4:wght@600&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
