import { NextResponse } from "next/server";
import { authenticate } from "@/lib/api-auth";

export async function GET(request: Request) {
  const caller = await authenticate(request);
  if (caller instanceof Response) return caller;
  return NextResponse.json(caller);
}
