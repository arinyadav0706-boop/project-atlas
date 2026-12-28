import { NextResponse } from "next/server";
import { HealthRepository } from "@/shared/lib/health.repository";

// Used by Docker/Azure liveness checks — docs/06_Infrastructure/01_Infrastructure_Overview.md §5.
export async function GET() {
  try {
    await HealthRepository.ping();
    return NextResponse.json({ status: "ok" });
  } catch {
    return NextResponse.json({ status: "error" }, { status: 503 });
  }
}
