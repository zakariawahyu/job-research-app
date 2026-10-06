import { redirect } from "next/navigation";
import { currentUserId } from "@/lib/auth.mjs";
import { getProfile } from "@/lib/store.mjs";
import { validate, confirmationChecklist } from "@/lib/profile.mjs";
import ProfileEditor from "@/components/ProfileEditor";

export const dynamic = "force-dynamic";

export default async function ProfilePage() {
  const uid = await currentUserId();
  if (!uid) redirect("/login");
  const profile = await getProfile(uid);
  if (!profile) redirect("/app/onboarding");
  const problems = validate(profile);
  const checklist = confirmationChecklist(profile);
  return (
    <>
      <h1 style={{ marginTop: 22 }}>Profil CV</h1>
      <ProfileEditor profile={profile} problems={problems} checklist={checklist} />
    </>
  );
}
