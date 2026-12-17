"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/session";

const name = z.string().trim().min(2, "Enter at least 2 characters.").max(80, "Keep the name under 80 characters.");

export async function addProject(_prev: { error?: string; ok?: string } | undefined, form: FormData): Promise<{ error?: string; ok?: string }> {
  const parsed = name.safeParse(String(form.get("name") ?? ""));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid name." };
  const { db } = await requireUser();
  const { error } = await db.rpc("create_project", { p_name: parsed.data });
  if (error) return { error: /already exists/.test(error.message) ? "A project with this name already exists." : /not allowed/.test(error.message) ? "Only a sales head can add projects." : "Could not add the project." };
  revalidatePath("/projects"); revalidatePath("/reps");
  return { ok: `Added “${parsed.data}”. Assign it to reps from the Reps page.` };
}
