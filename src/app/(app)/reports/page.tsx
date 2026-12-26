import { redirect } from "next/navigation";

// Reports across projects have one page so far (11_reports BR-10); a project's
// own reports live under the project.
export default function ReportsPage() {
  redirect("/reports/delivery");
}
