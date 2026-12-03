import { NextResponse, type NextRequest } from "next/server";

export function proxy(request: NextRequest) {
  if (request.cookies.has("__Host-smart_file") || request.cookies.has("smart_file")) return NextResponse.next();
  const target = new URL("/login", request.url);
  target.searchParams.set("next", request.nextUrl.pathname + request.nextUrl.search);
  return NextResponse.redirect(target);
}

export const config = {
  matcher: ["/dashboard/:path*", "/files/:path*", "/categories/:path*", "/favorites/:path*", "/recent/:path*", "/trash/:path*", "/storage/:path*", "/search/:path*", "/settings/:path*"],
};
