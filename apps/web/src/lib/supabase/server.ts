import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

/** Server-side client acting as the signed-in user: every query is subject to RLS. Anon key only (rule 11). */
export async function supabaseServer() {
  const jar = await cookies();
  return createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => jar.getAll(),
      setAll: (list) => { try { for (const c of list) jar.set(c.name, c.value, c.options); } catch { /* called from a Server Component: the proxy refreshes the session */ } },
    },
  });
}
