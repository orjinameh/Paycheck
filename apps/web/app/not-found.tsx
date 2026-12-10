import Link from "next/link";
import { Empty } from "@/components/ui";

export const metadata = { title: "Not found" };

export default function NotFound() {
  return (
    <Empty title="There is nothing at this address">
      The link may be mistyped, or the job was never saved. <Link href="/">Go to the start</Link> or <Link href="/new">create a job</Link>.
    </Empty>
  );
}
