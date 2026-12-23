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
        approval_status: null,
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
        approval_status: null,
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

    // Determine approval status securely from auth app_metadata (Admins are always approved)
    let approvalStatus: "approved" | "pending" | "rejected" | "deactivated" = "approved";
    if (profile?.role !== "admin") {
      const metaStatus = (user.app_metadata as Record<string, unknown> | undefined)
        ?.approval_status;
      if (
        metaStatus === "approved" ||
        metaStatus === "rejected" ||
        metaStatus === "deactivated" ||
        metaStatus === "pending"
      ) {
        approvalStatus = metaStatus;
      } else {
        approvalStatus = "pending";
      }
    }

    return NextResponse.json({
      configured: true,
      user: { id: user.id, email: user.email },
      profile: profile || null,
      approval_status: approvalStatus,
      settings: settings || null,
    });
  } catch {
    return NextResponse.json({
      configured: false,
      user: null,
      profile: null,
      approval_status: null,
      settings: null,
    });
  }
}
