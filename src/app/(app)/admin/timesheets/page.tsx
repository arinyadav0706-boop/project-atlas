import { redirect } from "next/navigation";

// Activities is the section's first tab (39 §5).
export default function AdminTimesheetsPage() {
  redirect("/admin/timesheets/activities");
}
