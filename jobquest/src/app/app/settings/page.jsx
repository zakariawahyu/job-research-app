import { redirect } from "next/navigation";
import { currentUserId } from "@/lib/auth.mjs";
import { getCrawlState, getApiKey, listRuns } from "@/lib/store.mjs";
import SettingsForm from "@/components/SettingsForm";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const uid = await currentUserId();
  if (!uid) redirect("/login");
  const st = await getCrawlState(uid);
  const apiKey = await getApiKey(uid);
  const runs = await listRuns(uid, 10);
  return (
    <>
      <h1 style={{ marginTop: 22 }}>Pengaturan</h1>
      <SettingsForm
        interval={Number(st.interval_minutes) || 720}
        apiKey={apiKey}
        lastCrawl={st.last_crawl_at}
        nextCrawl={st.next_crawl_at}
        lastError={st.last_error}
        runs={runs}
      />
    </>
  );
}
