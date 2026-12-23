import { NextResponse } from "next/server";
import { callGeminiJson } from "@/lib/gemini";
import type { DetectedStudentGroup } from "@/lib/types";

export const maxDuration = 60;

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      imagesBase64?: string[];
      preferredModel?: string;
    };

    const images = body.imagesBase64 || [];
    if (images.length === 0) {
      return NextResponse.json({ students: [] });
    }

    const chunkSize = 10;
    const allPages: Array<{
      page_index: number;
      is_new_student: boolean;
      student_name: string;
      roll_no: string;
    }> = [];

    for (let start = 0; start < images.length; start += chunkSize) {
      const chunk = images.slice(start, start + chunkSize);
      const pageNums = chunk.map((_, i) => start + i + 1).join(", ");

      const prompt = `
You are an exam sheet organizer inspecting pages (${pageNums}) from a combined class answer-sheet PDF.
Look at the header/top and content of EACH page image provided in order.

For EACH page, determine:
1. "page_index": global 1-based page number (${start + 1} to ${start + chunk.length}).
2. "is_new_student": true if this page starts a NEW student's answer sheet (student name/roll header, exam header, or restarts at Q1/Ans 1); false if it is a continuation page of the previous student. (Page 1 is always true.)
3. "student_name": Student's full name written on the page (or "" if not visible).
4. "roll_no": Student's roll number / ID (or "" if not visible).

OUTPUT STRICTLY VALID JSON ONLY:
{
  "pages": [
    { "page_index": ${start + 1}, "is_new_student": true, "student_name": "Ali Hassan", "roll_no": "CS-101" }
  ]
}`;

      const { data } = await callGeminiJson({
        prompt,
        imagesBase64: chunk,
        preferredModel: body.preferredModel || "gemini-3.5-flash-lite",
        temperature: 0.0,
      });

      const chunkPages = Array.isArray(data.pages)
        ? (data.pages as Array<Record<string, unknown>>)
        : [];

      for (let i = 0; i < chunk.length; i++) {
        const globalIdx = start + i + 1;
        const matched =
          chunkPages.find((p) => Number(p.page_index) === globalIdx) ||
          chunkPages[i] ||
          {};
        allPages.push({
          page_index: globalIdx,
          is_new_student:
            globalIdx === 1 ? true : Boolean(matched.is_new_student),
          student_name: String(matched.student_name || "").trim(),
          roll_no: String(matched.roll_no || "").trim(),
        });
      }
    }

    const students: DetectedStudentGroup[] = [];
    let current: DetectedStudentGroup | null = null;
    let unnamed = 1;

    for (const p of allPages) {
      const idx = p.page_index - 1;
      let isNew = p.is_new_student;
      if (current && p.student_name) {
        const prev = current.student_name.toLowerCase();
        if (
          prev &&
          !prev.startsWith("student ") &&
          p.student_name.toLowerCase() !== prev
        ) {
          isNew = true;
        }
      }

      if (!current || isNew) {
        const name = p.student_name || `Student ${unnamed++}`;
        current = {
          student_name: name,
          roll_no: p.roll_no || "N/A",
          page_indices: [idx],
        };
        students.push(current);
      } else {
        current.page_indices.push(idx);
        if (current.roll_no === "N/A" && p.roll_no) {
          current.roll_no = p.roll_no;
        }
      }
    }

    return NextResponse.json({ students });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    );
  }
}
