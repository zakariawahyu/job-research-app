import { redirect } from "next/navigation";
import { currentUserId } from "@/lib/auth.mjs";
import { getProfile } from "@/lib/store.mjs";
import Onboarding from "@/components/Onboarding";

export const dynamic = "force-dynamic";

export default async function OnboardingPage() {
  const uid = await currentUserId();
  if (!uid) redirect("/login");
  const profile = await getProfile(uid);
  if (profile && profile.status === "confirmed") redirect("/app");
  return <Onboarding hasProfile={Boolean(profile)} />;
}
