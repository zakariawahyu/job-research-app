import { redirect } from "next/navigation";
import { currentUserId } from "@/lib/auth.mjs";

export const dynamic = "force-dynamic";

export default async function Home() {
  const uid = await currentUserId();
  redirect(uid ? "/app" : "/login");
}
