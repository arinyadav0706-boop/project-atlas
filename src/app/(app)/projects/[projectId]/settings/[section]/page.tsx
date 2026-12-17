import { notFound } from "next/navigation";

// Every section has a folder of its own (ADR-0078, PERF-16), and a static
// segment wins over this one, so anything that lands here is not a section.
export default function UnknownSettingsSectionPage() {
  notFound();
}
