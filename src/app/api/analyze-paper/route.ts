import { NextResponse } from "next/server";
import { callGeminiJson, searchWikipediaRag } from "@/lib/gemini";
import type { MasterKey, MasterQuestion, RagSource } from "@/lib/types";

export const maxDuration = 60;

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      imagesBase64?: string[];
      questionText?: string;
      teacherDesiredTotal?: number | null;
      enableWebSearch?: boolean;
      preferredModel?: string;
    };

    const images = body.imagesBase64 || [];
    const questionText = (body.questionText || "").trim();
    const desiredTotal =
      typeof body.teacherDesiredTotal === "number" && body.teacherDesiredTotal > 0
        ? body.teacherDesiredTotal
        : null;

    if (images.length === 0 && !questionText) {
      return NextResponse.json(
        { error: "Please upload a question paper or enter question text." },
        { status: 400 }
      );
    }

    const customTotalNote =
      desiredTotal !== null
        ? `IMPORTANT: The teacher wants the paper graded out of a TOTAL of ${desiredTotal} marks. Distribute max_marks across all extracted questions so they sum EXACTLY to ${desiredTotal}.`
        : `Detect whether marks are explicitly printed/written on the paper for each question. If NOT written on the paper, set marks_detected_in_paper = false and suggest reasonable marks (e.g. 5 per theory question, 1-2 per MCQ) so the teacher can confirm.`;

    const prompt = `
You are an expert academic examiner analyzing a Question Paper (from images and/or text).

Tasks:
1. Extract every distinct question accurately.
2. Check carefully whether marks (e.g. "[5 Marks]", "(10)", "Total Marks: 20") are EXPLICITLY printed/written on the paper.
   - Set "marks_detected_in_paper": true ONLY if marks are visibly written on the paper.
   - Set "marks_detected_in_paper": false if NO marks are printed/written on the paper.
   - For each question, set "marks_found_on_paper": true/false.
3. ${customTotalNote}
4. Generate 2-3 core academic search keywords ("rag_search_topics") covering the main topics in the paper.
5. Formulate the ideal expected answer, required keywords/concepts, LaTeX formulas, MCQ correct_option (if MCQ), and diagram_rubric (if a diagram is required).

OUTPUT STRICTLY VALID RAW JSON:
{
  "marks_detected_in_paper": true,
  "detected_total_marks_note": "Summary of detected marks or note that none were printed",
  "rag_search_topics": ["Topic 1", "Topic 2"],
  "total_questions": 2,
  "total_marks": 10.0,
  "questions": [
    {
      "q_num": "Q1",
      "question_text": "...",
      "is_mcq": false,
      "correct_option": null,
      "marks_found_on_paper": true,
      "max_marks": 5.0,
      "ideal_answer": "...",
      "key_concepts": ["keyword 1", "keyword 2"],
      "latex_formulas": ["$V = I \\\\times R$"],
      "diagram_rubric": {
        "requires_diagram": false,
        "required_elements": [],
        "diagram_marks": 0.0
      }
    }
  ]
}`;

    const { data, modelUsed } = await callGeminiJson({
      prompt,
      imagesBase64: images,
      extraText: questionText ? `Typed Question Paper Text:\n${questionText}` : "",
      preferredModel: body.preferredModel || "gemini-3.5-flash-lite",
      temperature: 0.1,
    });

    const questions = Array.isArray(data.questions)
      ? (data.questions as MasterQuestion[])
      : [];

    if (desiredTotal !== null && questions.length > 0) {
      const currSum =
        questions.reduce((acc, q) => acc + Number(q.max_marks || 1), 0) || 1;
      let running = 0;
      questions.forEach((q, idx) => {
        if (idx < questions.length - 1) {
          const scaled = Math.max(
            0.5,
            Math.round(((Number(q.max_marks || 1) * desiredTotal) / currSum) * 10) /
              10
          );
          q.max_marks = scaled;
          running += scaled;
        } else {
          q.max_marks = Math.max(
            0.5,
            Math.round((desiredTotal - running) * 10) / 10
          );
        }
      });
      data.marks_detected_in_paper = true;
      data.detected_total_marks_note = `Teacher set Total Marks = ${desiredTotal}.`;
    }

    const totalMarks =
      Math.round(
        questions.reduce((acc, q) => acc + Number(q.max_marks || 5), 0) * 100
      ) / 100;

    // Parallel Wikipedia RAG grounding
    let ragSources: RagSource[] = [];
    if (body.enableWebSearch !== false) {
      const topics = Array.isArray(data.rag_search_topics)
        ? (data.rag_search_topics as string[]).slice(0, 3)
        : questions.slice(0, 2).map((q) => q.question_text);
      const settled = await Promise.all(
        topics.map((t) => searchWikipediaRag(String(t), 2))
      );
      const seen = new Set<string>();
      ragSources = settled.flat().filter((r) => {
        if (seen.has(r.title)) return false;
        seen.add(r.title);
        return true;
      });
    }

    const masterKey: MasterKey = {
      marks_detected_in_paper: Boolean(data.marks_detected_in_paper),
      detected_total_marks_note: String(data.detected_total_marks_note || ""),
      rag_search_topics: Array.isArray(data.rag_search_topics)
        ? (data.rag_search_topics as string[])
        : [],
      total_questions: questions.length,
      total_marks: totalMarks,
      questions,
      rag_verified_sources: ragSources,
      _model_used: modelUsed,
    };

    return NextResponse.json({ masterKey, ragSources, modelUsed });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    );
  }
}
