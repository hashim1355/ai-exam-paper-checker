import { NextResponse } from "next/server";
import { createServerSupabase } from "@/lib/supabase/server";
import type { MasterKey, StudentEvaluationResult } from "@/lib/types";

export async function POST(req: Request) {
  try {
    const supabase = await createServerSupabase();
    if (!supabase) {
      return NextResponse.json({ saved: false, reason: "supabase_not_configured" });
    }

    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ saved: false, reason: "not_logged_in" });
    }

    const body = (await req.json()) as {
      examTitle?: string;
      masterKey: MasterKey;
      results: StudentEvaluationResult[];
    };

    const { data: examRow, error: examErr } = await supabase
      .from("exams")
      .insert({
        created_by: user.id,
        title:
          body.examTitle?.trim() ||
          body.masterKey.rag_search_topics?.[0] ||
          "Exam Paper Evaluation",
        total_questions: body.masterKey.total_questions,
        total_marks: body.masterKey.total_marks,
        marks_detected_in_paper: body.masterKey.marks_detected_in_paper,
        master_key: body.masterKey,
        rag_sources: body.masterKey.rag_verified_sources || [],
      })
      .select("id")
      .single();

    if (examErr) {
      return NextResponse.json({ saved: false, error: examErr.message }, { status: 500 });
    }

    const rows = body.results.map((r) => ({
      exam_id: examRow.id,
      graded_by: user.id,
      student_name: r.student_name,
      roll_no: r.roll_no,
      strictness_used: r.strictness_used,
      model_used: r.model_used,
      marks_obtained: r.total_marks_obtained,
      total_marks: r.total_max_marks,
      penalty_deducted: r.total_penalty_deducted,
      percentage: r.percentage,
      grade: r.grade,
      pass_status: r.pass_status,
      mistakes_count: r.all_mistakes_list?.length || 0,
      mistakes_list: r.all_mistakes_list || [],
      per_question_results: r.per_question_results || [],
      overall_feedback: r.overall_feedback || "",
    }));

    const { data: inserted, error: paperErr } = await supabase
      .from("graded_papers")
      .insert(rows)
      .select("id");

    if (paperErr) {
      return NextResponse.json({ saved: false, error: paperErr.message }, { status: 500 });
    }

    return NextResponse.json({
      saved: true,
      examId: examRow.id,
      savedCount: inserted?.length || 0,
    });
  } catch (err) {
    return NextResponse.json(
      { saved: false, error: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    );
  }
}
