import { redirect } from "next/navigation";
import { currentUserId } from "@/lib/auth.mjs";
import Nav from "@/components/Nav";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }) {
  const uid = await currentUserId();
  if (!uid) redirect("/login");
  return (
    <>
      <Nav />
      <main className="wrap">{children}</main>
    </>
  );
}
