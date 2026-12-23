import { NextResponse } from "next/server";
import { createAdminSupabase, createServerSupabase } from "@/lib/supabase/server";

export async function GET() {
  try {
    const supabase = await createServerSupabase();
    if (!supabase) {
      return NextResponse.json({
        configured: false,
        user: null,
        profile: null,
        settings: null,
      });
    }

    const {
      data: { user },
    } = await supabase.auth.getUser();

    const admin = createAdminSupabase() || supabase;
    const { data: settings } = await admin
      .from("system_settings")
      .select("*")
      .eq("id", 1)
      .single();

    if (!user) {
      return NextResponse.json({
        configured: true,
        user: null,
        profile: null,
        settings: settings || null,
      });
    }

    const { data: profile } = await admin
      .from("profiles")
      .select("id, email, full_name, role, created_at")
      .eq("id", user.id)
      .single();

    // Auto-promote if email matches ADMIN_EMAIL env var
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

    return NextResponse.json({
      configured: true,
      user: { id: user.id, email: user.email },
      profile: profile || null,
      settings: settings || null,
    });
  } catch {
    return NextResponse.json({
      configured: false,
      user: null,
      profile: null,
      settings: null,
    });
  }
}
