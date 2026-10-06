import "./globals.css";

export const metadata = {
  title: "JobQuest — loker EXIM/supply chain, tersortir otomatis",
  description: "Kumpulkan lowongan dari beberapa job portal, skor sesuai CV-mu, dan track lamaranmu.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="id">
      <body>{children}</body>
    </html>
  );
}
