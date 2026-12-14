import { notFound } from "next/navigation";

// An address that matches no page. Without this it falls through to Next's own
// 404, which has no sidebar and no way back.
export default function MissingPage() {
  notFound();
}
