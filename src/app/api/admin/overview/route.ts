import { NextResponse } from "next/server";
import { createAdminSupabase, createServerSupabase } from "@/lib/supabase/server";

async function verifyAdmin() {
  const supabase = await createServerSupabase();
  if (!supabase) return { error: "Supabase not configured", status: 503 as const };
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Unauthorized", status: 401 as const };

  const admin = createAdminSupabase() || supabase;
  const { data: profile } = await admin
    .from("profiles")
    .select("id, email, full_name, role")
    .eq("id", user.id)
    .single();

  // Also auto-promote if email matches ADMIN_EMAIL env var
  const envAdmin = (process.env.ADMIN_EMAIL || "").trim().toLowerCase();
  if (
    profile &&
    profile.role !== "admin" &&
    envAdmin &&
    profile.email?.toLowerCase() === envAdmin
  ) {
    await admin.from("profiles").update({ role: "admin" }).eq("id", user.id);
    profile.role = "admin";
  }

  if (!profile || profile.role !== "admin") {
    return { error: "Forbidden — Instructor Admin access required", status: 403 as const };
  }
  return { user, profile, admin };
}

export async function GET() {
  const check = await verifyAdmin();
  if ("error" in check) {
    return NextResponse.json({ error: check.error }, { status: check.status });
  }
  const { admin } = check;

  const [papersRes, profilesRes, settingsRes, examsRes] = await Promise.all([
    admin
      .from("graded_papers")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(200),
    admin
      .from("profiles")
      .select("id, email, full_name, role, created_at")
      .order("created_at", { ascending: false }),
    admin.from("system_settings").select("*").eq("id", 1).single(),
    admin
      .from("exams")
      .select("id, title, total_questions, total_marks, created_at")
      .order("created_at", { ascending: false })
      .limit(50),
  ]);

  return NextResponse.json({
    papers: papersRes.data || [],
    users: profilesRes.data || [],
    settings: settingsRes.data || {
      default_strictness: "Moderate",
      default_pass_percentage: 50,
      default_negative_marking: false,
      default_penalty: 0.25,
      default_model: "gemini-3.5-flash-lite",
    },
    exams: examsRes.data || [],
  });
}

export async function PATCH(req: Request) {
  const check = await verifyAdmin();
  if ("error" in check) {
    return NextResponse.json({ error: check.error }, { status: check.status });
  }
  const { admin, user } = check;
  const body = (await req.json()) as Record<string, unknown>;

  if (body.action === "update_settings") {
    const { error } = await admin
      .from("system_settings")
      .upsert({
        id: 1,
        default_strictness: body.default_strictness,
        default_pass_percentage: Number(body.default_pass_percentage),
        default_negative_marking: Boolean(body.default_negative_marking),
        default_penalty: Number(body.default_penalty || 0.25),
        default_model: String(body.default_model || "gemini-3.5-flash-lite"),
        updated_at: new Date().toISOString(),
        updated_by: user.id,
      });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  }

  if (body.action === "update_user_role") {
    const targetId = String(body.userId || "");
    const newRole = body.role === "admin" ? "admin" : "teacher";
    const { error } = await admin
      .from("profiles")
      .update({ role: newRole })
      .eq("id", targetId);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  }

  if (body.action === "update_paper") {
    const paperId = String(body.paperId || "");
    const marksObt = Number(body.marks_obtained);
    const totalM = Number(body.total_marks) || 1;
    const pct = Math.round((marksObt / totalM) * 1000) / 10;
    const grade =
      pct >= 90 ? "A+" : pct >= 80 ? "A" : pct >= 70 ? "B" : pct >= 60 ? "C" : pct >= 50 ? "D" : "F";
    const passStatus = pct >= Number(body.pass_percentage || 50) ? "Pass" : "Fail";

    const { error } = await admin
      .from("graded_papers")
      .update({
        marks_obtained: marksObt,
        percentage: pct,
        grade,
        pass_status: passStatus,
        admin_approved: Boolean(body.admin_approved),
        admin_remarks: String(body.admin_remarks || ""),
      })
      .eq("id", paperId);

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true, percentage: pct, grade, pass_status: passStatus });
  }

  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}

export async function DELETE(req: Request) {
  const check = await verifyAdmin();
  if ("error" in check) {
    return NextResponse.json({ error: check.error }, { status: check.status });
  }
  const { admin } = check;
  const { searchParams } = new URL(req.url);
  const paperId = searchParams.get("paperId");
  if (!paperId) {
    return NextResponse.json({ error: "Missing paperId" }, { status: 400 });
  }
  const { error } = await admin.from("graded_papers").delete().eq("id", paperId);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
