import { NextResponse } from "next/server";
import { createAdminSupabase } from "@/lib/supabase/server";

export async function GET() {
  try {
    const admin = createAdminSupabase();
    if (!admin) {
      return NextResponse.json({ ok: true, mode: "no-db" });
    }
    const { data, error } = await admin
      .from("system_settings")
      .select("id, updated_at")
      .limit(1);
    if (error) {
      return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    }
    return NextResponse.json({
      ok: true,
      pingedAt: new Date().toISOString(),
      rows: data?.length ?? 0,
    });
  } catch (err) {
    return NextResponse.json({ ok: false, error: String(err) }, { status: 500 });
  }
}
