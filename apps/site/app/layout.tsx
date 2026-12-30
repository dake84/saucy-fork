import type { ReactNode } from "react";

export const metadata = {
  title: "Saucy Fork",
  description: "Recipes, cooked and forked.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
