import { GoogleGenAI } from "@google/genai";
import type {
  MasterKey,
  RagSource,
  StrictnessMode,
  StudentEvaluationResult,
} from "./types";

export const STRICTNESS_RULES: Record<StrictnessMode, string> = {
  Lenient: `
STRICTNESS MODE: LENIENT
You are a supportive examiner using LENIENT grading standards:
1. FOCUS ON CORE CONCEPT: If the student conveys the right general idea or final answer, award 90% to 100% of the marks even if wording is informal or textbook keywords are missing.
2. FORGIVE MINOR SLIPS: Do NOT deduct marks for minor spelling, grammar, missing SI units, or slightly skipped intermediate steps if the final answer/method is right.
3. GENEROUS PARTIAL CREDIT: Partially correct answers or right direction/formula receive 55% to 75% partial marks. Relevant attempts with wrong arithmetic get at least 40% credit.
4. DIAGRAMS: Award 85% to 100% if the main diagram structure is recognizable even if minor labels, arrows, or polarity signs are missing.
5. CALIBRATION: Lenient mode MUST give noticeably higher scores than Moderate and Strict on imperfect answers.`,

  Moderate: `
STRICTNESS MODE: MODERATE
You are a fair, balanced university examiner using MODERATE grading standards:
1. CONCEPT + KEY STEPS: Full marks (100%) require a clear conceptual explanation AND key supporting details/formulas/units.
2. MEASURED DEDUCTIONS:
   - Missing SI units on numerical answers: deduct 0.5 marks (or ~10-15%).
   - Missing 1 key concept/keyword from rubric or incomplete definition: deduct 15-25%.
   - Skipped intermediate math steps with correct final answer: deduct 15-20%.
   - Diagram missing minor labels (e.g., polarity +/- or current arrow): deduct 15-25% of diagram marks.
3. PARTIAL CREDIT: Proportional credit (35% to 75%) based on rubric points satisfied.
4. CALIBRATION: Moderate mode MUST sit strictly between Lenient and Strict.`,

  Strict: `
STRICTNESS MODE: STRICT
You are a rigorous external board examiner using STRICT grading standards:
1. EXACT TERMINOLOGY & KEYWORDS REQUIRED: Full marks (100%) ONLY if the student includes EVERY required scientific keyword/concept from the rubric, exact formulas, complete step-by-step derivation, AND proper SI units.
2. HEAVY DEDUCTIONS (ZERO BENEFIT OF DOUBT):
   - Missing ANY required scientific keyword/condition (e.g., forgetting "at constant temperature" in Ohm's Law or "unbalanced external force" in Newton's First Law): deduct 30-40% immediately.
   - Missing SI units or wrong units on ANY calculation: deduct at least 1.0 full mark (or 25%).
   - Skipped intermediate formula or substitution steps: deduct 30-40% even if final number is right.
   - Informal or vague wording instead of precise academic phrasing: cap score at 50% maximum.
   - Arithmetic error: award at most 30% for formula only.
   - Diagrams: Missing ANY required label, polarity (+/-), switch state, or arrow MUST deduct 40-50% of diagram marks.
3. CALIBRATION: Strict mode MUST give noticeably lower scores than Moderate and Lenient on any answer with missing keywords, units, steps, informal wording, or missing diagram labels.`,
};

export const MODEL_FALLBACK_ORDER = [
  "gemini-3.5-flash-lite",
  "gemini-4-hydrogen",
  "gemini-4-argon",
  "gemini-3.1-flash-lite",
];

function extractJsonObject(rawText: string | null | undefined): Record<string, unknown> {
  if (!rawText) {
    throw new Error("Empty response received from Gemini API.");
  }
  let text = rawText.trim();
  text = text.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  try {
    return JSON.parse(text);
  } catch {
    const start = text.indexOf("{");
    const end = text.lastIndexOf("}");
    if (start !== -1 && end !== -1 && end > start) {
      return JSON.parse(text.slice(start, end + 1));
    }
    throw new Error("Model did not return valid JSON.");
  }
}

export async function callGeminiJson(params: {
  prompt: string;
  imagesBase64?: string[];
  extraText?: string;
  preferredModel?: string;
  temperature?: number;
}): Promise<{ data: Record<string, unknown>; modelUsed: string }> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured in server environment variables.");
  }

  const client = new GoogleGenAI({ apiKey });

  const inputParts: Array<Record<string, unknown>> = [
    { type: "text", text: params.prompt },
  ];

  if (params.imagesBase64 && params.imagesBase64.length > 0) {
    params.imagesBase64.forEach((b64, idx) => {
      const cleanB64 = b64.includes(",") ? b64.split(",")[1] : b64;
      inputParts.push({ type: "text", text: `[Image / Page ${idx + 1}]` });
      inputParts.push({
        type: "image",
        data: cleanB64,
        mime_type: "image/jpeg",
      });
    });
  }

  if (params.extraText && params.extraText.trim()) {
    inputParts.push({ type: "text", text: params.extraText.trim() });
  }

  const modelsToTry = [
    params.preferredModel || "gemini-3.5-flash-lite",
    ...MODEL_FALLBACK_ORDER,
  ].filter((m, idx, arr) => Boolean(m) && arr.indexOf(m) === idx);

  let lastError: unknown = null;

  for (const currentModel of modelsToTry) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const interaction = await client.interactions.create({
          model: currentModel,
          input: inputParts as never,
          response_format: {
            type: "text",
            mime_type: "application/json",
          } as never,
          generation_config: {
            temperature: params.temperature ?? 0.1,
          } as never,
          store: false,
        });
        return {
          data: extractJsonObject(interaction.output_text),
          modelUsed: currentModel,
        };
      } catch (err) {
        lastError = err;
        const msg = String(err).toLowerCase();
        if (
          msg.includes("503") ||
          msg.includes("service_unavailable") ||
          msg.includes("high demand") ||
          msg.includes("overloaded") ||
          msg.includes("429") ||
          msg.includes("resource_exhausted")
        ) {
          if (attempt === 0) {
            await new Promise((r) => setTimeout(r, 1200));
            continue;
          }
          break;
        }
        // Fallback without response_format
        try {
          const interaction = await client.interactions.create({
            model: currentModel,
            input: inputParts as never,
            generation_config: {
              temperature: params.temperature ?? 0.1,
            } as never,
            store: false,
          });
          return {
            data: extractJsonObject(interaction.output_text),
            modelUsed: currentModel,
          };
        } catch (err2) {
          lastError = err2;
          break;
        }
      }
    }
  }

  throw new Error(
    `Gemini API failed across models (${modelsToTry.join(", ")}): ${String(lastError)}`
  );
}

/**
 * Fast lexical + embedding semantic similarity (instant fallback if embedding call fails)
 */
export function computeFastTokenSimilarity(ideal: string, student: string): number {
  if (!ideal || !student) return 0;
  const norm = (s: string) =>
    new Set(
      s
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, " ")
        .split(/\s+/)
        .filter((w) => w.length > 2)
    );
  const a = norm(ideal);
  const b = norm(student);
  if (a.size === 0 || b.size === 0) return 0;
  let inter = 0;
  a.forEach((w) => {
    if (b.has(w)) inter++;
  });
  const dice = (2 * inter) / (a.size + b.size);
  return Math.round(Math.min(1, Math.max(0, dice)) * 1000) / 10;
}

export async function searchWikipediaRag(
  query: string,
  maxResults = 2
): Promise<RagSource[]> {
  const clean = query.replace(/[^a-zA-Z0-9\s]/g, " ").trim();
  if (!clean) return [];

  const stop = new Set([
    "section", "question", "questions", "marks", "state", "define",
    "describe", "what", "is", "are", "was", "by", "the", "of", "and",
    "in", "terms", "theory", "paper", "ans", "total", "part", "calculate",
    "explain", "draw", "give", "one", "two", "using", "find", "write",
    "following", "which", "with", "from", "that", "this", "for", "mcq",
  ]);
  const words = clean.split(/\s+/);
  const salient = words.filter((w) => !stop.has(w.toLowerCase()) && w.length > 2);
  const q = (salient.length ? salient.slice(0, 6) : words.slice(0, 5)).join(" ");
  if (!q) return [];

  try {
    const url = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(q)}&format=json&utf8=1`;
    const res = await fetch(url, {
      headers: { "User-Agent": "AcademicExamCheckerPro/4.0 (university.project@edu)" },
      signal: AbortSignal.timeout(4500),
    });
    if (!res.ok) return [];
    const json = (await res.json()) as {
      query?: { search?: Array<{ title: string; snippet: string }> };
    };
    const items = json.query?.search?.slice(0, maxResults) ?? [];
    return items.map((it) => ({
      title: it.title,
      snippet: (it.snippet || "").replace(/<[^>]+>/g, ""),
      url: `https://en.wikipedia.org/wiki/${encodeURIComponent(it.title.replace(/ /g, "_"))}`,
    }));
  } catch {
    return [];
  }
}

export function computeLetterGrade(pct: number): string {
  if (pct >= 90) return "A+";
  if (pct >= 80) return "A";
  if (pct >= 70) return "B";
  if (pct >= 60) return "C";
  if (pct >= 50) return "D";
  return "F";
}

export function recalculateStudentResult(
  raw: Record<string, unknown>,
  masterKey: MasterKey,
  opts: {
    strictness: StrictnessMode;
    modelUsed: string;
    negativeMarking: boolean;
    penaltyValue: number;
    passPercentage: number;
  }
): StudentEvaluationResult {
  const mkMap = new Map(
    (masterKey.questions || []).map((q, i) => [q.q_num || `Q${i + 1}`, q])
  );
  const perQRaw = Array.isArray(raw.per_question_results)
    ? (raw.per_question_results as Array<Record<string, unknown>>)
    : [];

  let totalMax = 0;
  let rawObt = 0;
  let totalPenalty = 0;
  let mcqTotal = 0;
  let mcqCorrect = 0;
  let mcqIncorrect = 0;
  let mcqUnattempted = 0;
  let mcqPenalty = 0;
  const allMistakes: string[] = [];

  const per_question_results = perQRaw.map((q, idx) => {
    const qNum = String(q.q_num || `Q${idx + 1}`);
    const mkQ = mkMap.get(qNum);
    const maxM = Number(mkQ?.max_marks ?? q.max_marks ?? 5);
    totalMax += maxM;

    const obt = Math.round(Math.max(0, Math.min(maxM, Number(q.marks_obtained ?? 0))) * 100) / 100;
    rawObt += obt;

    let status = String(q.status || "").trim() as
      | "Correct"
      | "Partial"
      | "Incorrect"
      | "Unattempted";
    if (!["Correct", "Partial", "Incorrect", "Unattempted"].includes(status)) {
      if (obt >= maxM * 0.99) status = "Correct";
      else if (obt > 0) status = "Partial";
      else status = "Incorrect";
    }

    const qPen =
      opts.negativeMarking && opts.penaltyValue > 0 && status === "Incorrect"
        ? Math.round(opts.penaltyValue * 100) / 100
        : 0;
    totalPenalty += qPen;

    const isMcq = Boolean(q.is_mcq || mkQ?.is_mcq);
    if (isMcq) {
      mcqTotal++;
      if (status === "Correct") mcqCorrect++;
      else if (status === "Incorrect") {
        mcqIncorrect++;
        mcqPenalty += qPen;
      } else if (status === "Unattempted") mcqUnattempted++;
    }

    const mistakes = Array.isArray(q.mistakes)
      ? q.mistakes.map((m) => String(m).trim()).filter(Boolean)
      : typeof q.mistakes === "string" && q.mistakes.trim()
      ? [q.mistakes.trim()]
      : [];
    mistakes.forEach((m) => allMistakes.push(`${qNum}: ${m}`));

    const corrections = Array.isArray(q.corrections)
      ? q.corrections.map((c) => String(c).trim()).filter(Boolean)
      : [];

    const studentExtracted = String(q.student_answer_extracted || "N/A");
    const sim =
      mkQ?.ideal_answer && studentExtracted
        ? computeFastTokenSimilarity(mkQ.ideal_answer, studentExtracted)
        : null;

    const diagRaw = (q.diagram_analysis || {}) as Record<string, unknown>;

    return {
      q_num: qNum,
      question_text: String(q.question_text || mkQ?.question_text || ""),
      is_mcq: isMcq,
      student_chosen_option: q.student_chosen_option
        ? String(q.student_chosen_option)
        : null,
      correct_option: q.correct_option
        ? String(q.correct_option)
        : mkQ?.correct_option ?? null,
      max_marks: maxM,
      marks_obtained: obt,
      penalty_deducted: qPen,
      student_answer_extracted: studentExtracted,
      status,
      mistakes,
      corrections,
      step_by_step_math: Array.isArray(q.step_by_step_math)
        ? (q.step_by_step_math as Array<{
            step: string;
            is_correct: boolean;
            comment: string;
          }>)
        : [],
      diagram_analysis: {
        has_diagram: Boolean(diagRaw.has_diagram),
        recognized_elements: Array.isArray(diagRaw.recognized_elements)
          ? diagRaw.recognized_elements.map(String)
          : [],
        missing_or_incorrect_elements: Array.isArray(
          diagRaw.missing_or_incorrect_elements
        )
          ? diagRaw.missing_or_incorrect_elements.map(String)
          : [],
        diagram_score: Number(diagRaw.diagram_score || 0),
        diagram_max: Number(diagRaw.diagram_max || 0),
        comment: String(diagRaw.comment || ""),
      },
      examiner_feedback: String(q.examiner_feedback || ""),
      semantic_similarity_pct: sim,
    };
  });

  if (totalMax <= 0) {
    totalMax =
      (masterKey.questions || []).reduce(
        (acc, q) => acc + Number(q.max_marks || 0),
        0
      ) || 1;
  }

  const netObt = Math.round(Math.max(0, rawObt - totalPenalty) * 100) / 100;
  const pct = Math.round((netObt / totalMax) * 1000) / 10;

  return {
    student_name: String(raw.student_name || "Student").trim() || "Student",
    roll_no: String(raw.roll_no || "N/A").trim() || "N/A",
    strictness_used: opts.strictness,
    model_used: opts.modelUsed,
    total_marks_obtained: netObt,
    total_max_marks: Math.round(totalMax * 100) / 100,
    total_penalty_deducted: Math.round(totalPenalty * 100) / 100,
    percentage: pct,
    grade: computeLetterGrade(pct),
    pass_status: pct >= opts.passPercentage ? "Pass" : "Fail",
    overall_feedback: String(raw.overall_feedback || ""),
    all_mistakes_list: allMistakes,
    mcq_summary: {
      total_mcqs: mcqTotal,
      correct: mcqCorrect,
      incorrect: mcqIncorrect,
      unattempted: mcqUnattempted,
      penalty_deducted: Math.round(mcqPenalty * 100) / 100,
      accuracy_pct:
        mcqTotal > 0 ? Math.round((mcqCorrect / mcqTotal) * 1000) / 10 : 0,
    },
    per_question_results,
    graded_at: new Date().toISOString(),
  };
}
