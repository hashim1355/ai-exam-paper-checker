import * as XLSX from "xlsx";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import type { StudentEvaluationResult } from "./types";

export function downloadExcelReport(
  resultsList: StudentEvaluationResult[],
  fileName?: string
) {
  const summaryRows = resultsList.map((r, idx) => ({
    "S.No": idx + 1,
    "Student Name": r.student_name,
    "Roll No": r.roll_no,
    "Marks Obtained": r.total_marks_obtained,
    "Total Marks": r.total_max_marks,
    "Penalty Deducted": r.total_penalty_deducted,
    "Percentage (%)": r.percentage,
    Grade: r.grade,
    Status: r.pass_status,
    "Strictness Mode": r.strictness_used,
    "Mistakes Count": r.all_mistakes_list?.length || 0,
    "Key Mistakes Summary":
      r.all_mistakes_list?.length > 0
        ? r.all_mistakes_list.join(" | ")
        : "No major mistakes",
    "Overall Feedback": r.overall_feedback,
  }));

  const detailRows: Array<Record<string, unknown>> = [];
  resultsList.forEach((r) => {
    (r.per_question_results || []).forEach((q) => {
      detailRows.push({
        "Student Name": r.student_name,
        "Roll No": r.roll_no,
        Question: q.q_num,
        "Question Text": q.question_text,
        "Marks Obtained": q.marks_obtained,
        "Max Marks": q.max_marks,
        Penalty: q.penalty_deducted,
        Status: q.status,
        "Semantic Match (%)": q.semantic_similarity_pct ?? "N/A",
        "Mistakes Made": q.mistakes?.length ? q.mistakes.join("; ") : "None",
        "Suggested Corrections": q.corrections?.length
          ? q.corrections.join("; ")
          : "-",
        "Examiner Feedback": q.examiner_feedback,
      });
    });
  });

  const wb = XLSX.utils.book_new();
  const wsSummary = XLSX.utils.json_to_sheet(summaryRows);
  const wsDetails = XLSX.utils.json_to_sheet(detailRows);

  wsSummary["!cols"] = [
    { wch: 6 },
    { wch: 22 },
    { wch: 12 },
    { wch: 15 },
    { wch: 12 },
    { wch: 15 },
    { wch: 14 },
    { wch: 8 },
    { wch: 10 },
    { wch: 14 },
    { wch: 14 },
    { wch: 45 },
    { wch: 45 },
  ];
  wsDetails["!cols"] = [
    { wch: 20 },
    { wch: 12 },
    { wch: 10 },
    { wch: 35 },
    { wch: 14 },
    { wch: 10 },
    { wch: 10 },
    { wch: 12 },
    { wch: 16 },
    { wch: 40 },
    { wch: 35 },
    { wch: 40 },
  ];

  XLSX.utils.book_append_sheet(wb, wsSummary, "Class_Gradebook");
  XLSX.utils.book_append_sheet(wb, wsDetails, "Mistakes_Breakdown");

  const defaultName =
    resultsList.length > 1
      ? "class_marks_and_mistakes.xlsx"
      : `${resultsList[0]?.student_name.replace(/[^a-zA-Z0-9_-]/g, "_") || "student"}_report.xlsx`;

  XLSX.writeFile(wb, fileName || defaultName);
}

export function downloadPdfReport(
  resultsList: StudentEvaluationResult[],
  title = "Official Exam Grading & Mistakes Report",
  fileName?: string
) {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const nowStr = new Date().toLocaleString();

  if (resultsList.length > 1) {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(16);
    doc.setTextColor(30, 58, 138);
    doc.text(title, 105, 18, { align: "center" });

    doc.setFont("helvetica", "normal");
    doc.setFontSize(9.5);
    doc.setTextColor(90, 90, 90);
    doc.text(
      `Generated: ${nowStr}  |  Strictness: ${resultsList[0].strictness_used}  |  Total Students: ${resultsList.length}`,
      105,
      25,
      { align: "center" }
    );

    const avg =
      Math.round(
        (resultsList.reduce((a, b) => a + b.percentage, 0) / resultsList.length) *
          10
      ) / 10;
    const passed = resultsList.filter((r) => r.pass_status === "Pass").length;

    autoTable(doc, {
      startY: 32,
      head: [
        ["#", "Student Name", "Roll No", "Score", "%", "Grade", "Status", "Mistakes"],
      ],
      body: resultsList.map((r, i) => [
        String(i + 1),
        r.student_name,
        r.roll_no,
        `${r.total_marks_obtained} / ${r.total_max_marks}`,
        `${r.percentage}%`,
        r.grade,
        r.pass_status,
        String(r.all_mistakes_list?.length || 0),
      ]),
      headStyles: { fillColor: [30, 58, 138], textColor: 255, fontStyle: "bold" },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      styles: { fontSize: 9, cellPadding: 2.5 },
      foot: [[
        "",
        `Class Average: ${avg}%`,
        "",
        `Passed: ${passed}/${resultsList.length}`,
        "",
        "",
        "",
        "",
      ]],
      footStyles: { fillColor: [239, 246, 255], textColor: [30, 58, 138], fontStyle: "bold" },
    });
  }

  resultsList.forEach((r, idx) => {
    if (idx > 0 || resultsList.length > 1) {
      doc.addPage();
    }

    doc.setFont("helvetica", "bold");
    doc.setFontSize(15);
    doc.setTextColor(30, 58, 138);
    doc.text("Student Evaluation & Mistakes Report", 105, 16, { align: "center" });

    autoTable(doc, {
      startY: 22,
      body: [
        [
          `Student: ${r.student_name}`,
          `Roll No: ${r.roll_no}`,
          `Mode: ${r.strictness_used}`,
        ],
        [
          `Score: ${r.total_marks_obtained} / ${r.total_max_marks} (${r.percentage}%)`,
          `Grade: ${r.grade}`,
          `Status: ${r.pass_status}`,
        ],
      ],
      theme: "grid",
      styles: {
        fillColor: [239, 246, 255],
        textColor: [15, 23, 42],
        fontStyle: "bold",
        fontSize: 9.5,
      },
    });

    let y = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || 44;
    y += 6;

    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.setTextColor(30, 58, 138);
    doc.text("Overall Feedback:", 14, y);
    y += 5;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9.5);
    doc.setTextColor(40, 40, 40);
    const fbLines = doc.splitTextToSize(r.overall_feedback || "N/A", 180);
    doc.text(fbLines, 14, y);
    y += fbLines.length * 4.8 + 4;

    // Mistakes Summary
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.setTextColor(185, 28, 28);
    const mistakes = r.all_mistakes_list || [];
    doc.text(`Mistakes Identified (${mistakes.length}):`, 14, y);
    y += 5;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    if (mistakes.length === 0) {
      doc.setTextColor(21, 128, 61);
      doc.text("No mistakes found. Excellent work!", 16, y);
      y += 6;
    } else {
      doc.setTextColor(80, 20, 20);
      mistakes.forEach((m) => {
        const lines = doc.splitTextToSize(`- ${m}`, 178);
        doc.text(lines, 16, y);
        y += lines.length * 4.5 + 1;
      });
    }

    // Question breakdown table
    autoTable(doc, {
      startY: y + 3,
      head: [["Q#", "Marks", "Status", "Mistakes & Examiner Feedback"]],
      body: (r.per_question_results || []).map((q) => {
        const parts: string[] = [];
        if (q.mistakes?.length) parts.push(`Mistakes: ${q.mistakes.join("; ")}`);
        if (q.corrections?.length) parts.push(`Fix: ${q.corrections.join("; ")}`);
        if (q.examiner_feedback) parts.push(`Feedback: ${q.examiner_feedback}`);
        return [
          q.q_num,
          `${q.marks_obtained}/${q.max_marks}`,
          q.status,
          parts.join("\n"),
        ];
      }),
      headStyles: { fillColor: [30, 58, 138], textColor: 255 },
      columnStyles: {
        0: { cellWidth: 16 },
        1: { cellWidth: 22 },
        2: { cellWidth: 24 },
        3: { cellWidth: 120 },
      },
      styles: { fontSize: 8.5, cellPadding: 2.5, overflow: "linebreak" },
    });
  });

  const defaultName =
    resultsList.length > 1
      ? "class_full_report.pdf"
      : `${resultsList[0]?.student_name.replace(/[^a-zA-Z0-9_-]/g, "_") || "student"}_mistakes_report.pdf`;

  doc.save(fileName || defaultName);
}
