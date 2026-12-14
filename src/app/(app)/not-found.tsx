import Link from "next/link";
import { Button } from "@/shared/components/ui/button";
import { MissingPageArt, StatePage } from "@/shared/components/ui/state-page";

// Also what people see for something they may not open: another organization's
// item is "not found", never "no access" (F-1).
export default function AppNotFound() {
  return (
    <StatePage
      art={<MissingPageArt />}
      title="Not found"
      description="This page doesn't exist, or the item was deleted."
      action={
        <Button size="lg" asChild>
          <Link href="/home">Back to home</Link>
        </Button>
      }
    />
  );
}
