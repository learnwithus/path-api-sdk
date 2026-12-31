import { pathMiddleware } from "@vch-lt/path/next";

export default pathMiddleware;

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
