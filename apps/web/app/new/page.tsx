import { NewJob } from "@/components/new-job";

export const metadata = { title: "New job" };

export default function NewJobPage() {
  return (
    <>
      <header className="job-head">
        <h1>New job</h1>
        <p className="page-lede">Say what done means, who is involved and who verifies. The developer signs the terms, you fund the job, and nothing is paid until the panel agrees.</p>
      </header>
      <NewJob />
    </>
  );
}
