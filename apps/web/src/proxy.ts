import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

/** Refreshes the session cookie on every request and sends signed-out visitors to /login. */
export async function proxy(req: NextRequest) {
  let res = NextResponse.next({ request: req });
  const supabase = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => req.cookies.getAll(),
      setAll: (list) => {
        for (const c of list) req.cookies.set(c.name, c.value);
        res = NextResponse.next({ request: req });
        for (const c of list) res.cookies.set(c.name, c.value, c.options);
      },
    },
  });
  // getClaims verifies the token signature locally (asymmetric keys, JWKS cached): no network round trip per request.
  const { data } = await supabase.auth.getClaims();
  const path = req.nextUrl.pathname;
  const signedIn = Boolean(data?.claims?.sub);
  if (!signedIn && path !== "/login") return NextResponse.redirect(new URL("/login", req.url));
  if (signedIn && path === "/login") return NextResponse.redirect(new URL("/meetings", req.url));
  return res;
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.png|apple-icon.png|brand/).*)"] };
