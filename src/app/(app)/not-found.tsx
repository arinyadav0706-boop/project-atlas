import { buttonVariants } from "@/shared/components/ui/button";
import { MissingPageArt, StatePage } from "@/shared/components/ui/state-page";

// Also what people see for something they may not open: another organization's
// item is "not found", never "no access" (F-1).
//
// A plain link, not `next/link`, on purpose. This boundary is part of every
// page under (app), and a `next/link` rendered here took its chunks from the
// page's client manifest; on a page that renders no server Link itself Next
// picked a sibling route's, so /timesheets/reports loaded the whole My
// timesheet page (PERF-26). Leaving a 404 with a full load costs nothing.
export default function AppNotFound() {
  return (
    <StatePage
      art={<MissingPageArt />}
      title="Not found"
      description="This page doesn't exist, or the item was deleted."
      action={
        // eslint-disable-next-line @next/next/no-html-link-for-pages -- see above (PERF-26)
        <a href="/home" className={buttonVariants({ size: "lg" })}>
          Back to home
        </a>
      }
    />
  );
}
