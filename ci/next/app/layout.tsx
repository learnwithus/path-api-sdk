import type { ReactNode } from "react";
import { PathProvider } from "@vch-lt/path/next";

export const dynamic = "force-dynamic";

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <PathProvider>{children}</PathProvider>
      </body>
    </html>
  );
}
