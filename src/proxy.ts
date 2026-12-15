import { NextResponse, type NextRequest } from "next/server";
import { jwtVerify } from "jose";

export async function proxy(request: NextRequest) {
  const { pathname, searchParams } = request.nextUrl;

  // Studio: first line of defense. Every admin page and action also calls requireAdmin().
  if (pathname.startsWith("/admin") && !pathname.startsWith("/admin/login")) {
    const token = request.cookies.get("bo_session")?.value;
    const secret = new TextEncoder().encode(process.env.SESSION_SECRET ?? "dev-only-secret-change-me-dev-only-secret");
    try {
      if (!token) throw new Error("no session");
      await jwtVerify(token, secret);
    } catch {
      const url = request.nextUrl.clone();
      url.pathname = "/admin/login";
      url.search = "";
      return NextResponse.redirect(url);
    }
    return NextResponse.next();
  }

  // Marketing attribution: any public link with ?ref=xyz tags the visitor's next inquiry.
  const ref = searchParams.get("ref");
  if (ref && /^[\w-]{1,40}$/.test(ref)) {
    const res = NextResponse.next();
    res.cookies.set("bo_ref", ref.toLowerCase(), { maxAge: 60 * 60 * 24 * 30, sameSite: "lax", path: "/" });
    return res;
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/|api/|work/.*\\.|favicon|.*\\.(?:png|jpg|webp|svg|ico)$).*)"],
};
