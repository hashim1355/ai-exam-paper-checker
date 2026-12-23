import { NextResponse } from "next/server";
import {
  STRICTNESS_RULES,
  callGeminiJson,
  recalculateStudentResult,
} from "@/lib/gemini";
import type { MasterKey, StrictnessMode } from "@/lib/types";

export const maxDuration = 60;

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      masterKey: MasterKey;
      strictness: StrictnessMode;
      negativeMarking?: boolean;
      penaltyValue?: number;
      passPercentage?: number;
      mcqMode?: boolean;
      mathSolverMode?: boolean;
      preferredModel?: string;
      imagesBase64?: string[];
      studentText?: string;
      hintStudentName?: string;
      hintRollNo?: string;
    };

    if (!body.masterKey || !body.masterKey.questions?.length) {
      return NextResponse.json(
        { error: "Master Answer Key is missing." },
        { status: 400 }
      );
    }

    const strictness: StrictnessMode =
      body.strictness === "Lenient" || body.strictness === "Strict"
        ? body.strictness
        : "Moderate";

    const negativeMarking = Boolean(body.negativeMarking);
    const penaltyValue = Number(body.penaltyValue || 0);
    const passPercentage = Number(body.passPercentage || 50);

    const negativeRule =
      negativeMarking && penaltyValue > 0
        ? `NEGATIVE MARKING ENABLED: Mark completely wrong answers as status 'Incorrect' (marks_obtained = 0). Penalty of -${penaltyValue.toFixed(2)} will be deducted for 'Incorrect' answers ONLY.`
        : `NEGATIVE MARKING DISABLED: Set penalty_deducted to 0.0.`;

    const mathRule =
      body.mathSolverMode !== false
        ? `STEP-BY-STEP MATH VERIFICATION: For calculation questions, list each intermediate step in 'step_by_step_math' as {"step": "LaTeX expression", "is_correct": true/false, "comment": "..."}.`
        : "";

    const mcqRule =
      body.mcqMode !== false
        ? `MCQ OPTICAL RECOGNITION: Identify the option letter (A/B/C/D) selected by the student in 'student_chosen_option'.`
        : "";

    const nameHint = body.hintStudentName
      ? `Detected Student Name Hint: ${body.hintStudentName} (Roll No: ${body.hintRollNo || "N/A"}). Verify from the answer sheet header if printed.`
      : "";

    const prompt = `
You are an expert academic examiner grading ONE student's exam answer sheet.

${STRICTNESS_RULES[strictness]}

MASTER ANSWER KEY & CONFIRMED MARKS RUBRIC:
${JSON.stringify(body.masterKey, null, 2)}

${nameHint}

MANDATORY EVALUATION RULES:
1. Read the student's Name and Roll Number from the top of the answer sheet (use "Unknown Student" / "N/A" only if absent).
2. Transcribe handwriting/text accurately. Ignore crossed-out text.
3. Match student answers to the right questions even if answered out of order.
4. Respect EACH question's exact max_marks from the Master Key. NEVER exceed max_marks.
5. For EVERY question, list every specific error, missing keyword, missing SI unit, arithmetic slip, or missing diagram label in "mistakes": [...], and concise fixes in "corrections": [...]. If flawless under the selected strictness mode, set "mistakes": [].
6. Strictly enforce the selected STRICTNESS MODE rules above so Lenient, Moderate, and Strict produce genuinely distinct, calibrated marks!
7. If a question is unattempted, set marks_obtained = 0, status = "Unattempted", mistakes = ["Question was not attempted"].
${negativeRule}
${mathRule}
${mcqRule}

DIAGRAM EVALUATION:
- If a question involves a drawing, circuit, or graph, inspect visually and populate diagram_analysis.

OUTPUT STRICTLY VALID RAW JSON:
{
  "student_name": "Full Name",
  "roll_no": "Roll No or N/A",
  "overall_feedback": "Constructive overall summary...",
  "per_question_results": [
    {
      "q_num": "Q1",
      "question_text": "...",
      "is_mcq": false,
      "student_chosen_option": null,
      "correct_option": null,
      "max_marks": 5.0,
      "marks_obtained": 4.0,
      "penalty_deducted": 0.0,
      "student_answer_extracted": "...",
      "status": "Correct | Partial | Incorrect | Unattempted",
      "mistakes": ["Specific mistake 1"],
      "corrections": ["How to fix mistake 1"],
      "step_by_step_math": [
        { "step": "$V = I \\\\times R$", "is_correct": true, "comment": "Correct formula" }
      ],
      "diagram_analysis": {
        "has_diagram": false,
        "recognized_elements": [],
        "missing_or_incorrect_elements": [],
        "diagram_score": 0.0,
        "diagram_max": 0.0,
        "comment": ""
      },
      "examiner_feedback": "Justification under selected strictness mode."
    }
  ]
}`;

    const { data, modelUsed } = await callGeminiJson({
      prompt,
      imagesBase64: body.imagesBase64 || [],
      extraText: body.studentText?.trim()
        ? `Student Submitted Text:\n${body.studentText.trim()}`
        : "",
      preferredModel: body.preferredModel || "gemini-3.5-flash-lite",
      temperature: 0.1,
    });

    if (
      (!data.student_name || data.student_name === "Unknown Student") &&
      body.hintStudentName
    ) {
      data.student_name = body.hintStudentName;
    }
    if ((!data.roll_no || data.roll_no === "N/A") && body.hintRollNo) {
      data.roll_no = body.hintRollNo;
    }

    const result = recalculateStudentResult(data, body.masterKey, {
      strictness,
      modelUsed,
      negativeMarking,
      penaltyValue,
      passPercentage,
    });

    return NextResponse.json({ result });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    );
  }
}
