import { notFound } from "next/navigation";
import { JobView } from "@/components/job-view";
import { parseJobId } from "@/lib/actions";
import { getJob } from "@/lib/jobs";

export const dynamic = "force-dynamic";
export const metadata = { title: "Job" };

export default async function JobPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  let key: `0x${string}`;
  try {
    key = parseJobId(id);
  } catch {
    notFound();
  }
  // If the chain read fails the client component retries and explains; it never shows a made-up job.
  const initial = await getJob(key).catch(() => null);
  return <JobView id={key} initial={initial} />;
}
