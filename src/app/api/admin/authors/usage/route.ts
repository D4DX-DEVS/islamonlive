import { NextResponse } from "next/server";
import { requireAdministrator, privateNoStore } from "@/lib/auth/actor";
import { authorUsage, DeleteAuthorsError } from "@/lib/admin-authors";

export const dynamic = "force-dynamic";

/** How many articles the authors in ?ids=1,2 have, asked before they are deleted. */
export async function GET(request: Request) {
  const actor = await requireAdministrator();
  if (actor instanceof Response) return actor;
  try {
    const ids = (new URL(request.url).searchParams.get("ids") ?? "").split(",").map(Number);
    return NextResponse.json(await authorUsage(ids), { headers: privateNoStore });
  } catch (error) {
    if (error instanceof DeleteAuthorsError) return NextResponse.json({ error: error.message }, { status: error.status, headers: privateNoStore });
    console.error("[authors] usage failed:", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Could not check this author's articles. Try again in a moment." }, { status: 502, headers: privateNoStore });
  }
}
