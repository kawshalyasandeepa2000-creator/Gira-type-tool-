import { NextResponse, type NextRequest } from "next/server";

const PUBLIC = [/^\/login$/, /^\/register$/, /^\/forgot$/, /^\/reset$/, /^\/verify$/, /^\/invite$/];

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const token = request.cookies.get("velora_session")?.value;
  const isPublic = pathname === "/" || PUBLIC.some((pattern) => pattern.test(pathname));
  if (!token && !isPublic && !pathname.startsWith("/api/")) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    if (pathname !== "/") url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg).*)"],
};
