"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  GraduationCap,
  LogIn,
  LogOut,
  Sparkles,
  Users,
  User,
  Download,
  FileSpreadsheet,
  FileText,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  Globe,
  Scale,
  Search,
} from "lucide-react";
import { AceternityDropzone } from "@/components/AceternityDropzone";
import { BoxLoader3D } from "@/components/BoxLoader3D";
import { BullseyeToggle } from "@/components/BullseyeToggle";
import { MathFormula } from "@/components/MathFormula";
import { CameraCapture } from "@/components/CameraCapture";
import {
  ingestFilesInBrowser,
  runWithConcurrency,
  type IngestedPage,
} from "@/lib/pdf-utils";
import { downloadExcelReport, downloadPdfReport } from "@/lib/export-utils";
import { createClient } from "@/lib/supabase/client";
import type {
  DetectedStudentGroup,
  MasterKey,
  RagSource,
  StrictnessMode,
  StudentEvaluationResult,
  UserProfile,
} from "@/lib/types";

function computeGrade(pct: number): string {
  if (pct >= 90) return "A+";
  if (pct >= 80) return "A";
  if (pct >= 70) return "B";
  if (pct >= 60) return "C";
  if (pct >= 50) return "D";
  return "F";
}

export default function HomePage() {
  const router = useRouter();
  // Auth & Profile state
  const [authChecking, setAuthChecking] = useState(true);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [approvalStatus, setApprovalStatus] = useState<
    "approved" | "pending" | "rejected" | "deactivated" | null
  >(null);
  const [dbConfigured, setDbConfigured] = useState(false);

  // Sidebar grading settings (API key is 100% server-side & hidden!)
  const [modelName, setModelName] = useState("gemini-3.5-flash-lite");
  const [strictness, setStrictness] = useState<StrictnessMode>("Moderate");
  const [passPercentage, setPassPercentage] = useState(50);
  const [enableWebSearch, setEnableWebSearch] = useState(true);
  const [negativeMarking, setNegativeMarking] = useState(false);
  const [penaltyValue, setPenaltyValue] = useState(0.25);
  const [mcqMode, setMcqMode] = useState(true);
  const [mathSolverMode, setMathSolverMode] = useState(true);

  // Step 1: Question Paper state
  const [qTab, setQTab] = useState<"upload" | "camera" | "text">("upload");
  const [qFiles, setQFiles] = useState<File[]>([]);
  const [qText, setQText] = useState("");
  const [desiredTotalInput, setDesiredTotalInput] = useState("");
  const [analyzingPaper, setAnalyzingPaper] = useState(false);
  const [masterKey, setMasterKey] = useState<MasterKey | null>(null);
  const [ragSources, setRagSources] = useState<RagSource[]>([]);
  const [marksConfirmed, setMarksConfirmed] = useState(false);
  const [quickTotalEdit, setQuickTotalEdit] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Step 2: Student Papers state
  const [submissionMode, setSubmissionMode] = useState<"single" | "batch">("single");
  const [sTab, setSTab] = useState<"upload" | "camera" | "text">("upload");
  const [sFiles, setSFiles] = useState<File[]>([]);
  const [sText, setSText] = useState("");

  // Batch state
  const [batchFiles, setBatchFiles] = useState<File[]>([]);
  const [batchPages, setBatchPages] = useState<IngestedPage[]>([]);
  const [splitMethod, setSplitMethod] = useState<"auto" | "fixed" | "file">("auto");
  const [pagesPerStudent, setPagesPerStudent] = useState(1);
  const [detectedGroups, setDetectedGroups] = useState<DetectedStudentGroup[]>([]);
  const [detectingStudents, setDetectingStudents] = useState(false);

  // Grading progress & results
  const [grading, setGrading] = useState(false);
  const [gradingStatus, setGradingStatus] = useState("");
  const [gradingProgress, setGradingProgress] = useState(0);
  const [results, setResults] = useState<StudentEvaluationResult[]>([]);
  const [lastGradedStrictness, setLastGradedStrictness] =
    useState<StrictnessMode | null>(null);
  const [selectedStudentIdx, setSelectedStudentIdx] = useState(0);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  // Cache last single-student pages for instant 1-click Re-Grade
  const [lastSingleImages, setLastSingleImages] = useState<string[]>([]);

  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => r.json())
      .then((d) => {
        setDbConfigured(Boolean(d.configured));
        if (d.configured && !d.user) {
          router.replace("/login");
          return;
        }
        if (d.profile) setProfile(d.profile);
        if (d.approval_status) setApprovalStatus(d.approval_status);
        if (d.settings) {
          if (d.settings.default_strictness) setStrictness(d.settings.default_strictness);
          if (d.settings.default_pass_percentage)
            setPassPercentage(Number(d.settings.default_pass_percentage));
          if (typeof d.settings.default_negative_marking === "boolean")
            setNegativeMarking(d.settings.default_negative_marking);
          if (d.settings.default_penalty)
            setPenaltyValue(Number(d.settings.default_penalty));
          if (d.settings.default_model) setModelName(d.settings.default_model);
        }
        setAuthChecking(false);
      })
      .catch(() => {
        setAuthChecking(false);
      });

    // Silent real-time approval / deactivation watcher every 5 seconds
    const poll = setInterval(() => {
      if (document.visibilityState !== "visible") return;
      fetch("/api/auth/me", { cache: "no-store" })
        .then((r) => r.json())
        .then((d) => {
          if (d.configured && !d.user) {
            router.replace("/login");
            return;
          }
          if (d.profile) setProfile(d.profile);
          if (d.approval_status) setApprovalStatus(d.approval_status);
        })
        .catch(() => {});
    }, 5000);

    return () => clearInterval(poll);
  }, [router]);

  const handleSignOut = async () => {
    const sb = createClient();
    if (sb) await sb.auth.signOut();
    setProfile(null);
    router.push("/login");
    router.refresh();
  };

  // STEP 1: Analyze Question Paper
  const handleAnalyzePaper = async () => {
    setErrorMsg(null);
    if (qFiles.length === 0 && !qText.trim()) {
      setErrorMsg("Please upload a Question Paper (PDF/Image) or paste questions.");
      return;
    }

    setAnalyzingPaper(true);
    try {
      const pages = qFiles.length > 0 ? await ingestFilesInBrowser(qFiles) : [];
      const desiredTotal = desiredTotalInput.trim()
        ? Number(desiredTotalInput.trim())
        : null;

      const res = await fetch("/api/analyze-paper", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          imagesBase64: pages.map((p) => p.dataUrl),
          questionText: qText,
          teacherDesiredTotal:
            desiredTotal && !Number.isNaN(desiredTotal) && desiredTotal > 0
              ? desiredTotal
              : null,
          enableWebSearch,
          preferredModel: modelName,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to analyze paper");

      setMasterKey(json.masterKey);
      setRagSources(json.ragSources || []);
      setQuickTotalEdit(String(json.masterKey.total_marks || 10));
      setMarksConfirmed(Boolean(json.masterKey.marks_detected_in_paper));
      setResults([]);
      setSavedNotice(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setAnalyzingPaper(false);
    }
  };

  // Auto-Distribute Total Marks
  const handleAutoDistribute = () => {
    if (!masterKey || !masterKey.questions.length) return;
    const target = Number(quickTotalEdit);
    if (!target || target <= 0) return;

    const qs = masterKey.questions.map((q) => ({ ...q }));
    const currSum = qs.reduce((a, q) => a + Number(q.max_marks || 1), 0) || qs.length;
    let running = 0;
    qs.forEach((q, idx) => {
      if (idx < qs.length - 1) {
        const val = Math.max(0.5, Math.round(((q.max_marks * target) / currSum) * 10) / 10);
        q.max_marks = val;
        running += val;
      } else {
        q.max_marks = Math.max(0.5, Math.round((target - running) * 10) / 10);
      }
    });
    const newTotal = Math.round(qs.reduce((a, q) => a + q.max_marks, 0) * 100) / 100;
    setMasterKey({ ...masterKey, questions: qs, total_marks: newTotal });
  };

  const handleQuestionMarkEdit = (idx: number, val: number) => {
    if (!masterKey) return;
    const qs = masterKey.questions.map((q, i) =>
      i === idx ? { ...q, max_marks: Math.max(0.5, val) } : q
    );
    const newTotal = Math.round(qs.reduce((a, q) => a + q.max_marks, 0) * 100) / 100;
    setMasterKey({ ...masterKey, questions: qs, total_marks: newTotal });
    setQuickTotalEdit(String(newTotal));
  };

  // Auto-save to Supabase Cloud if logged in
  const saveResultsToCloud = async (
    mk: MasterKey,
    resList: StudentEvaluationResult[]
  ) => {
    try {
      const saveRes = await fetch("/api/results/save", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          examTitle: mk.rag_search_topics?.[0] || "Exam Paper Evaluation",
          masterKey: mk,
          results: resList,
        }),
      });
      const saveJson = await saveRes.json();
      if (saveJson.saved) {
        setSavedNotice(
          `Saved ${saveJson.savedCount} graded paper(s) to Cloud Admin Dashboard!`
        );
      }
    } catch {
      // Non-blocking fail-safe
    }
  };

  // STEP 2A: Single Student Grading
  const handleGradeSingle = async (overrideStrictness?: StrictnessMode) => {
    const activeStrictness = overrideStrictness || strictness;
    setErrorMsg(null);
    if (!masterKey) {
      setErrorMsg("Please analyze the Question Paper in Step 1 first.");
      return;
    }
    if (!marksConfirmed) {
      setErrorMsg("Please review and click 'Confirm Marks' in Step 1B first.");
      return;
    }

    const useCached = Boolean(overrideStrictness && lastSingleImages.length > 0);
    if (!useCached && sFiles.length === 0 && !sText.trim()) {
      setErrorMsg("Please upload the student's answer sheet or paste text.");
      return;
    }

    setGrading(true);
    setGradingStatus(`Evaluating Student Paper (${activeStrictness} Mode)...`);
    setGradingProgress(35);
    try {
      const imagesBase64 = useCached
        ? lastSingleImages
        : sFiles.length > 0
        ? (await ingestFilesInBrowser(sFiles)).map((p) => p.dataUrl)
        : [];
      setLastSingleImages(imagesBase64);

      const res = await fetch("/api/grade-student", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          masterKey,
          strictness: activeStrictness,
          negativeMarking,
          penaltyValue,
          passPercentage,
          mcqMode,
          mathSolverMode,
          preferredModel: modelName,
          imagesBase64,
          studentText: sText,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Grading failed");

      setResults([json.result]);
      setSelectedStudentIdx(0);
      setLastGradedStrictness(activeStrictness);
      setGradingProgress(100);
      await saveResultsToCloud(masterKey, [json.result]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setGrading(false);
    }
  };

  // STEP 2B: Batch Detect Students
  const buildBatchGroups = async (
    pages: IngestedPage[]
  ): Promise<DetectedStudentGroup[]> => {
    if (splitMethod === "auto") {
      const res = await fetch("/api/detect-students", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          imagesBase64: pages.map((p) => p.dataUrl),
          preferredModel: modelName,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Student detection failed");
      return json.students || [];
    } else if (splitMethod === "fixed") {
      const groups: DetectedStudentGroup[] = [];
      for (let i = 0; i < pages.length; i += pagesPerStudent) {
        const idxs: number[] = [];
        for (let j = i; j < Math.min(i + pagesPerStudent, pages.length); j++) {
          idxs.push(j);
        }
        groups.push({
          student_name: `Student ${groups.length + 1}`,
          roll_no: "Auto",
          page_indices: idxs,
        });
      }
      return groups;
    } else {
      const map = new Map<string, number[]>();
      pages.forEach((p, idx) => {
        const list = map.get(p.sourceFile) || [];
        list.push(idx);
        map.set(p.sourceFile, list);
      });
      return Array.from(map.entries()).map(([fname, idxs]) => ({
        student_name: fname.replace(/\.[^/.]+$/, ""),
        roll_no: "Auto",
        page_indices: idxs,
      }));
    }
  };

  const handleDetectStudents = async () => {
    setErrorMsg(null);
    if (batchFiles.length === 0) {
      setErrorMsg("Please upload the combined class PDF or multiple student files first.");
      return;
    }
    setDetectingStudents(true);
    try {
      const pages = await ingestFilesInBrowser(batchFiles);
      setBatchPages(pages);
      const groups = await buildBatchGroups(pages);
      setDetectedGroups(groups);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setDetectingStudents(false);
    }
  };

  // STEP 2C: Parallel Whole-Class Grading (3 students simultaneously!)
  const handleGradeBatch = async (overrideStrictness?: StrictnessMode) => {
    const activeStrictness = overrideStrictness || strictness;
    setErrorMsg(null);
    if (!masterKey) {
      setErrorMsg("Please analyze the Question Paper in Step 1 first.");
      return;
    }
    if (!marksConfirmed) {
      setErrorMsg("Please confirm marks in Step 1B first.");
      return;
    }
    if (batchFiles.length === 0 && batchPages.length === 0) {
      setErrorMsg("Please upload the class answer sheets PDF first.");
      return;
    }

    setGrading(true);
    setGradingProgress(5);
    setGradingStatus("Preparing class pages...");

    try {
      const pages =
        batchPages.length > 0 ? batchPages : await ingestFilesInBrowser(batchFiles);
      setBatchPages(pages);

      const groups =
        detectedGroups.length > 0 ? detectedGroups : await buildBatchGroups(pages);
      setDetectedGroups(groups);

      setGradingStatus(
        `Grading ${groups.length} students in parallel (${activeStrictness} Mode)...`
      );

      const gradedList = await runWithConcurrency(
        groups,
        3, // 3x parallel speed!
        async (grp) => {
          const imgs = grp.page_indices
            .filter((idx) => idx < pages.length)
            .map((idx) => pages[idx].dataUrl);

          const res = await fetch("/api/grade-student", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              masterKey,
              strictness: activeStrictness,
              negativeMarking,
              penaltyValue,
              passPercentage,
              mcqMode,
              mathSolverMode,
              preferredModel: modelName,
              imagesBase64: imgs,
              hintStudentName: grp.student_name.startsWith("Student ")
                ? ""
                : grp.student_name,
              hintRollNo: grp.roll_no === "Auto" ? "" : grp.roll_no,
            }),
          });
          const json = await res.json();
          if (!res.ok) throw new Error(json.error || `Failed for ${grp.student_name}`);
          return {
            ...json.result,
            pages_used: grp.page_indices.map((i) => i + 1),
          } as StudentEvaluationResult;
        },
        (done, total) => {
          setGradingProgress(Math.round((done / total) * 100));
          setGradingStatus(
            `Graded ${done} / ${total} students (${activeStrictness} Mode)...`
          );
        }
      );

      setResults(gradedList);
      setSelectedStudentIdx(0);
      setLastGradedStrictness(activeStrictness);
      await saveResultsToCloud(masterKey, gradedList);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setGrading(false);
    }
  };

  // Instant 0ms Teacher Score Override
  const handleTeacherOverride = (qIdx: number, newScore: number) => {
    setResults((prev) =>
      prev.map((student, sIdx) => {
        if (sIdx !== selectedStudentIdx) return student;
        const updatedQs = student.per_question_results.map((q, idx) => {
          if (idx !== qIdx) return q;
          const clamped = Math.max(0, Math.min(q.max_marks, newScore));
          const status: "Correct" | "Partial" | "Incorrect" =
            clamped >= q.max_marks * 0.99
              ? "Correct"
              : clamped > 0
              ? "Partial"
              : "Incorrect";
          const qPen =
            negativeMarking && penaltyValue > 0 && status === "Incorrect"
              ? penaltyValue
              : 0;
          return { ...q, marks_obtained: clamped, status, penalty_deducted: qPen };
        });

        const rawObt = updatedQs.reduce((a, q) => a + q.marks_obtained, 0);
        const totPen = updatedQs.reduce((a, q) => a + q.penalty_deducted, 0);
        const totMax = updatedQs.reduce((a, q) => a + q.max_marks, 0) || 1;
        const netObt = Math.round(Math.max(0, rawObt - totPen) * 100) / 100;
        const pct = Math.round((netObt / totMax) * 1000) / 10;

        return {
          ...student,
          per_question_results: updatedQs,
          total_marks_obtained: netObt,
          total_penalty_deducted: Math.round(totPen * 100) / 100,
          percentage: pct,
          grade: computeGrade(pct),
          pass_status: pct >= passPercentage ? "Pass" : "Fail",
        };
      })
    );
  };

  const activeResult = results[selectedStudentIdx] || null;

  if (authChecking) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-slate-600 font-semibold text-sm">
        Checking account session...
      </div>
    );
  }

  if (profile && profile.role !== "admin" && approvalStatus === "pending") {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 p-6">
        <div className="max-w-md w-full bg-white border border-amber-200 rounded-2xl p-7 text-center shadow-sm space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center mx-auto text-2xl">
            ⏳
          </div>
          <h1 className="text-xl font-extrabold text-slate-900">
            Waiting for Admin Approval
          </h1>
          <p className="text-sm text-slate-600">
            Hello <b>{profile.full_name}</b> ({profile.email}). Your Instructor account request has been sent to the Admin. Once approved, you will be able to access the AI Exam Paper Checker.
          </p>
          <div className="flex justify-center gap-3 pt-2">
            <button
              onClick={() => window.location.reload()}
              className="px-4 py-2 rounded-xl bg-blue-900 text-white text-xs font-bold hover:bg-blue-800"
            >
              🔄 Check Approval Status
            </button>
            <button
              onClick={handleSignOut}
              className="px-4 py-2 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs font-bold hover:bg-slate-50"
            >
              Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (
    profile &&
    profile.role !== "admin" &&
    (approvalStatus === "rejected" || approvalStatus === "deactivated")
  ) {
    const isDeactivated = approvalStatus === "deactivated";
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 p-6">
        <div className="max-w-md w-full bg-white border border-red-200 rounded-2xl p-7 text-center shadow-sm space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-red-100 text-red-700 flex items-center justify-center mx-auto text-2xl">
            🚫
          </div>
          <h1 className="text-xl font-extrabold text-red-900">
            {isDeactivated
              ? "Account Deactivated by Admin"
              : "Account Access Declined"}
          </h1>
          <p className="text-sm text-slate-600">
            {isDeactivated
              ? `Hello ${profile.full_name} (${profile.email}). Your Instructor account has been deactivated by the Admin. Please contact the Admin to reactivate your access.`
              : `Your Instructor account (${profile.email}) was not approved by the Admin. Please contact your department administrator for access.`}
          </p>
          <button
            onClick={handleSignOut}
            className="px-5 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800"
          >
            Sign Out
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 bg-white/90 backdrop-blur border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-900 to-blue-600 flex items-center justify-center text-white shadow-sm">
              <GraduationCap className="w-5 h-5" />
            </div>
            <div>
              <div className="font-extrabold text-slate-900 text-base leading-tight">
                AI Exam Paper Checker
              </div>
              <div className="text-xs text-slate-500 hidden sm:block">
                Fast Parallel Grading • Whole-Class PDF • PDF &amp; Excel Reports
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {profile ? (
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-blue-50 border border-blue-100 text-blue-900 text-xs font-bold">
                  {profile.role === "admin" ? "🛡️" : "👤"} {profile.full_name} (
                  {profile.role === "admin" ? "Admin" : "Instructor"})
                </span>
                <button
                  onClick={handleSignOut}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 text-sm font-medium hover:bg-slate-50 transition"
                >
                  <LogOut className="w-4 h-4" />
                  Sign Out
                </button>
              </div>
            ) : (
              <Link
                href="/login"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-slate-800 text-sm font-semibold hover:bg-slate-50 transition"
              >
                <LogIn className="w-4 h-4" />
                {dbConfigured ? "Sign In" : "Sign In"}
              </Link>
            )}
          </div>
        </div>
      </header>

      {/* Main Layout: Sidebar + Content */}
      <div className="max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 grid grid-cols-1 lg:grid-cols-12 gap-6 flex-1">
        {/* Sidebar Controls (API Key 100% Hidden) */}
        <aside className="lg:col-span-3 space-y-5">
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-5 sticky top-22">
            <div>
              <h2 className="font-bold text-slate-900 text-base">
                ⚙️ Grading Controls
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Fast Cloud Vision &amp; Rubric Engine
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
                AI Vision Model
              </label>
              <select
                value={modelName}
                onChange={(e) => setModelName(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="gemini-3.5-flash-lite">gemini-3.5-flash-lite (Fastest)</option>
                <option value="gemini-4-hydrogen">gemini-4-hydrogen (Balanced)</option>
                <option value="gemini-4-argon">gemini-4-argon (Deep Reasoning)</option>
                <option value="gemini-3.1-flash-lite">gemini-3.1-flash-lite (Backup)</option>
              </select>
            </div>

            {/* 3-Mode Strictness Selector */}
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
                Evaluation Strictness
              </label>
              <div className="grid grid-cols-3 gap-1.5 bg-slate-100 p-1 rounded-xl">
                {(["Lenient", "Moderate", "Strict"] as StrictnessMode[]).map(
                  (mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setStrictness(mode)}
                      className={`py-1.5 rounded-lg text-xs font-bold transition ${
                        strictness === mode
                          ? mode === "Lenient"
                            ? "bg-emerald-600 text-white shadow-xs"
                            : mode === "Moderate"
                            ? "bg-blue-700 text-white shadow-xs"
                            : "bg-red-600 text-white shadow-xs"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      {mode}
                    </button>
                  )
                )}
              </div>
              <p className="text-xs text-slate-500 mt-2">
                {strictness === "Lenient" &&
                  "🟢 Conceptual focus; minor units & spelling forgiven."}
                {strictness === "Moderate" &&
                  "🔵 Balanced university standard; fair step/unit deductions."}
                {strictness === "Strict" &&
                  "🔴 Exact keywords, derivations, SI units & labels required."}
              </p>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs font-semibold text-slate-600 mb-1">
                <span>Passing Threshold</span>
                <span className="text-blue-700">{passPercentage}%</span>
              </div>
              <input
                type="range"
                min={30}
                max={75}
                step={5}
                value={passPercentage}
                onChange={(e) => setPassPercentage(Number(e.target.value))}
                className="w-full accent-blue-700"
              />
            </div>

            <div className="border-t border-slate-100 pt-3 space-y-1">
              <BullseyeToggle
                label="Live Web Search (RAG)"
                checked={enableWebSearch}
                onChange={setEnableWebSearch}
              />
              <BullseyeToggle
                label="Negative Marking"
                checked={negativeMarking}
                onChange={setNegativeMarking}
              />
              {negativeMarking && (
                <div className="pt-1 pb-2">
                  <label className="text-xs text-slate-500 block mb-1">
                    Penalty per Wrong Answer
                  </label>
                  <select
                    value={penaltyValue}
                    onChange={(e) => setPenaltyValue(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold"
                  >
                    <option value={0.25}>-0.25 Marks</option>
                    <option value={0.33}>-0.33 Marks</option>
                    <option value={0.5}>-0.50 Marks</option>
                    <option value={1.0}>-1.00 Mark</option>
                  </select>
                </div>
              )}
              <BullseyeToggle
                label="MCQ Optical Mode"
                checked={mcqMode}
                onChange={setMcqMode}
              />
              <BullseyeToggle
                label="LaTeX Math Solver"
                checked={mathSolverMode}
                onChange={setMathSolverMode}
              />
            </div>
          </div>
        </aside>

        {/* Main Workspace */}
        <main className="lg:col-span-9 space-y-6">
          {errorMsg && (
            <div className="bg-red-50 border border-red-200 text-red-800 rounded-2xl px-4 py-3 text-sm flex items-start gap-2.5">
              <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5 text-red-600" />
              <div>{errorMsg}</div>
            </div>
          )}

          {/* STEP 1: QUESTION PAPER */}
          <section className="bg-white border border-slate-200 rounded-2xl p-6 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  📋 Step 1: Upload Question Paper
                </h2>
                <p className="text-xs text-slate-500">
                  Upload PDF/Images or paste text — marks are auto-detected unless you type a total below.
                </p>
              </div>
              <div className="inline-flex bg-slate-100 p-1 rounded-xl text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setQTab("upload")}
                  className={`px-3 py-1.5 rounded-lg transition ${
                    qTab === "upload" ? "bg-white text-blue-900 shadow-xs" : "text-slate-600"
                  }`}
                >
                  📁 Upload PDF / Images
                </button>
                <button
                  type="button"
                  onClick={() => setQTab("camera")}
                  className={`px-3 py-1.5 rounded-lg transition ${
                    qTab === "camera" ? "bg-white text-blue-900 shadow-xs" : "text-slate-600"
                  }`}
                >
                  📷 Camera
                </button>
                <button
                  type="button"
                  onClick={() => setQTab("text")}
                  className={`px-3 py-1.5 rounded-lg transition ${
                    qTab === "text" ? "bg-white text-blue-900 shadow-xs" : "text-slate-600"
                  }`}
                >
                  ✍️ Type / Paste
                </button>
              </div>
            </div>

            {qTab === "upload" ? (
              <AceternityDropzone
                label="Upload Question Paper"
                sublabel="Drag or drop PDF / PNG / JPG here or click to browse"
                files={qFiles}
                onFilesChange={setQFiles}
              />
            ) : qTab === "camera" ? (
              <div className="space-y-2">
                <CameraCapture
                  label="Capture Question Paper Photo"
                  onCapture={(file) => {
                    setQFiles((prev) => [...prev, file]);
                    setQTab("upload");
                  }}
                />
              </div>
            ) : (
              <textarea
                rows={5}
                value={qText}
                onChange={(e) => setQText(e.target.value)}
                placeholder="Example:\nQ1. Define inertia and give one real-world example. [5 Marks]\nQ2. State Ohm's Law and calculate voltage for I=2A, R=5 Ohms. [5 Marks]"
                className="w-full rounded-xl border border-slate-200 p-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            )}

            {/* Single automatic optional Total Marks field (no radio buttons!) */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
              <div className="sm:col-span-5">
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Total Marks (Optional — leave blank to auto-detect)
                </label>
                <input
                  type="number"
                  min={1}
                  max={500}
                  step={1}
                  value={desiredTotalInput}
                  onChange={(e) => setDesiredTotalInput(e.target.value)}
                  placeholder="Auto-detect from paper (or type e.g. 20, 50)"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div className="sm:col-span-7">
                <button
                  type="button"
                  disabled={analyzingPaper}
                  onClick={handleAnalyzePaper}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-5 rounded-xl bg-gradient-to-r from-blue-900 to-blue-600 text-white font-semibold text-sm shadow-md hover:shadow-lg hover:-translate-y-0.5 transition disabled:opacity-60"
                >
                  <Sparkles className="w-4 h-4" />
                  {analyzingPaper
                    ? "Analyzing Question Paper..."
                    : "Analyze Questions & Generate Master Answer Key"}
                </button>
              </div>
            </div>

            {analyzingPaper && (
              <BoxLoader3D
                caption="Analyzing Question Paper, Detecting Marks & Fetching RAG Sources..."
                subcaption="Extracting questions, checking printed marks, and grounding definitions with Wikipedia..."
              />
            )}

            {/* RAG Sources */}
            {ragSources.length > 0 && (
              <details className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm">
                <summary className="cursor-pointer font-semibold text-slate-700 flex items-center gap-2">
                  <Globe className="w-4 h-4 text-blue-600" />
                  Live Academic Web Search Sources Used (RAG) — {ragSources.length} Sources
                </summary>
                <ul className="mt-2.5 space-y-1.5 text-xs text-slate-600">
                  {ragSources.map((s) => (
                    <li key={s.url}>
                      <a
                        href={s.url}
                        target="_blank"
                        rel="noreferrer"
                        className="font-semibold text-blue-700 hover:underline"
                      >
                        {s.title}
                      </a>
                      : {s.snippet}
                    </li>
                  ))}
                </ul>
              </details>
            )}

            {/* Step 1B: Smart Marks Confirmation & Editor */}
            {masterKey && (
              <div className="space-y-3 pt-2">
                {!masterKey.marks_detected_in_paper && !marksConfirmed ? (
                  <div className="rounded-xl border-2 border-amber-400 bg-amber-50 p-4 text-sm text-amber-950">
                    <div className="font-bold flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 text-amber-600" />
                      No Marks Detected on the Question Paper
                    </div>
                    <p className="text-xs mt-1 text-amber-900">
                      AI could not find printed marks on this paper. Please review or edit the suggested marks below (or enter Total Marks and click Auto-Distribute), then click <b>Confirm Marks</b>.
                    </p>
                  </div>
                ) : (
                  <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-3.5 text-sm text-emerald-950 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-semibold">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                      Marks Ready — Total: {masterKey.total_marks} Marks ({masterKey.total_questions} Questions)
                    </div>
                    <span className="text-xs bg-white/80 px-2.5 py-1 rounded-full border border-emerald-200">
                      Model: {masterKey._model_used || modelName}
                    </span>
                  </div>
                )}

                <div className="rounded-xl border border-slate-200 p-4 bg-slate-50/70 space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="number"
                      min={1}
                      max={500}
                      value={quickTotalEdit}
                      onChange={(e) => setQuickTotalEdit(e.target.value)}
                      className="w-36 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-semibold"
                    />
                    <button
                      type="button"
                      onClick={handleAutoDistribute}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      <Scale className="w-3.5 h-3.5" />
                      Auto-Distribute Total Marks
                    </button>
                  </div>

                  <div className="space-y-2">
                    {masterKey.questions.map((q, idx) => (
                      <div
                        key={`${q.q_num}-${idx}`}
                        className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white border border-slate-200 rounded-xl p-3"
                      >
                        <div className="text-sm">
                          <div className="font-semibold text-slate-900">
                            {q.q_num}: {q.question_text}
                            {q.is_mcq && (
                              <span className="ml-2 text-xs px-2 py-0.5 rounded-full bg-purple-100 text-purple-800">
                                MCQ
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-slate-500 mt-0.5">
                            Key points: {q.key_concepts?.join(", ") || "Conceptual"}
                          </div>
                          {q.latex_formulas && q.latex_formulas.length > 0 && (
                            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-blue-900 bg-blue-50/70 px-2.5 py-1 rounded-lg">
                              <span className="font-semibold">Formulas:</span>
                              {q.latex_formulas.map((f, fIdx) => (
                                <MathFormula key={fIdx} tex={f} />
                              ))}
                            </div>
                          )}
                          {q.diagram_rubric?.requires_diagram && (
                            <div className="mt-1 text-xs text-purple-800">
                              🎨 <b>Diagram Required ({q.diagram_rubric.diagram_marks}m):</b>{" "}
                              {q.diagram_rubric.required_elements?.join(", ")}
                            </div>
                          )}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-xs text-slate-500 font-medium">Marks:</span>
                          <input
                            type="number"
                            min={0.5}
                            step={0.5}
                            value={q.max_marks}
                            onChange={(e) =>
                              handleQuestionMarkEdit(idx, Number(e.target.value))
                            }
                            className="w-20 rounded-lg border border-slate-300 px-2.5 py-1 text-sm font-bold text-center"
                          />
                        </div>
                      </div>
                    ))}
                  </div>

                  {!marksConfirmed && (
                    <button
                      type="button"
                      onClick={() => setMarksConfirmed(true)}
                      className="w-full py-2.5 rounded-xl bg-emerald-600 text-white font-semibold text-sm hover:bg-emerald-700 transition"
                    >
                      ✅ Confirm Marks ({masterKey.total_marks} Total Marks) &amp; Proceed
                    </button>
                  )}
                </div>
              </div>
            )}
          </section>

          {/* STEP 2: STUDENT ANSWER SHEETS */}
          <section className="bg-white border border-slate-200 rounded-2xl p-6 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  ✍️ Step 2: Upload Student Answer Sheet(s)
                </h2>
                <p className="text-xs text-slate-500">
                  Grade 1 student or upload a single combined PDF for the whole class (graded 3x faster in parallel!).
                </p>
              </div>
              <div className="inline-flex bg-slate-100 p-1 rounded-xl text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setSubmissionMode("single")}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg transition ${
                    submissionMode === "single"
                      ? "bg-white text-blue-900 shadow-xs"
                      : "text-slate-600"
                  }`}
                >
                  <User className="w-3.5 h-3.5" />
                  Single Student
                </button>
                <button
                  type="button"
                  onClick={() => setSubmissionMode("batch")}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg transition ${
                    submissionMode === "batch"
                      ? "bg-white text-blue-900 shadow-xs"
                      : "text-slate-600"
                  }`}
                >
                  <Users className="w-3.5 h-3.5" />
                  Whole Class (Combined PDF)
                </button>
              </div>
            </div>

            {submissionMode === "single" ? (
              <div className="space-y-4">
                <div className="inline-flex bg-slate-100 p-1 rounded-xl text-xs font-semibold">
                  <button
                    type="button"
                    onClick={() => setSTab("upload")}
                    className={`px-3 py-1.5 rounded-lg transition ${
                      sTab === "upload" ? "bg-white text-blue-900 shadow-xs" : "text-slate-600"
                    }`}
                  >
                    📁 Upload PDF / Images
                  </button>
                  <button
                    type="button"
                    onClick={() => setSTab("camera")}
                    className={`px-3 py-1.5 rounded-lg transition ${
                      sTab === "camera" ? "bg-white text-blue-900 shadow-xs" : "text-slate-600"
                    }`}
                  >
                    📷 Camera
                  </button>
                  <button
                    type="button"
                    onClick={() => setSTab("text")}
                    className={`px-3 py-1.5 rounded-lg transition ${
                      sTab === "text" ? "bg-white text-blue-900 shadow-xs" : "text-slate-600"
                    }`}
                  >
                    ✍️ Type / Paste Answer
                  </button>
                </div>

                {sTab === "upload" ? (
                  <AceternityDropzone
                    label="Upload Student Answer Sheet"
                    sublabel="PDF, PNG, JPG supported (auto-compressed for fast grading)"
                    files={sFiles}
                    onFilesChange={setSFiles}
                  />
                ) : sTab === "camera" ? (
                  <CameraCapture
                    label="Capture Student Answer Sheet Photo"
                    onCapture={(file) => {
                      setSFiles((prev) => [...prev, file]);
                      setSTab("upload");
                    }}
                  />
                ) : (
                  <textarea
                    rows={5}
                    value={sText}
                    onChange={(e) => setSText(e.target.value)}
                    placeholder="Name: Ali Hassan | Roll No: CS-101\nAns 1. Inertia is...\nAns 2. V = I * R = ..."
                    className="w-full rounded-xl border border-slate-200 p-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                )}

                <button
                  type="button"
                  disabled={grading}
                  onClick={() => handleGradeSingle()}
                  className="w-full py-3 rounded-xl bg-gradient-to-r from-blue-900 to-blue-600 text-white font-semibold text-sm shadow-md hover:shadow-lg hover:-translate-y-0.5 transition disabled:opacity-60"
                >
                  🔍 Check Paper &amp; Calculate Marks ({strictness} Mode)
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                <AceternityDropzone
                  label="Upload Combined Class PDF (or Multiple Sheets)"
                  sublabel="AI auto-detects each student's Name & Roll No and grades 3 students in parallel!"
                  files={batchFiles}
                  onFilesChange={(fl) => {
                    setBatchFiles(fl);
                    setBatchPages([]);
                    setDetectedGroups([]);
                  }}
                />

                <div className="flex flex-wrap items-center gap-4 text-xs font-medium text-slate-700 bg-slate-50 p-3 rounded-xl border border-slate-200">
                  <span className="font-bold text-slate-900">Split Mode:</span>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="radio"
                      checked={splitMethod === "auto"}
                      onChange={() => {
                        setSplitMethod("auto");
                        setDetectedGroups([]);
                      }}
                    />
                    🤖 Auto-Detect by Name / Roll No
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="radio"
                      checked={splitMethod === "fixed"}
                      onChange={() => {
                        setSplitMethod("fixed");
                        setDetectedGroups([]);
                      }}
                    />
                    📄 Fixed Pages/Student
                  </label>
                  {splitMethod === "fixed" && (
                    <input
                      type="number"
                      min={1}
                      max={20}
                      value={pagesPerStudent}
                      onChange={(e) => {
                        setPagesPerStudent(Number(e.target.value) || 1);
                        setDetectedGroups([]);
                      }}
                      className="w-16 rounded-lg border border-slate-300 bg-white px-2 py-1 text-center font-bold"
                    />
                  )}
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="radio"
                      checked={splitMethod === "file"}
                      onChange={() => {
                        setSplitMethod("file");
                        setDetectedGroups([]);
                      }}
                    />
                    📁 1 File = 1 Student
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    disabled={detectingStudents || batchFiles.length === 0}
                    onClick={handleDetectStudents}
                    className="py-2.5 px-4 rounded-xl border border-slate-300 bg-white text-slate-800 font-semibold text-sm hover:bg-slate-50 transition disabled:opacity-50 inline-flex items-center justify-center gap-2"
                  >
                    <Search className="w-4 h-4" />
                    {detectingStudents ? "Detecting Students..." : "Preview / Detect Students"}
                  </button>
                  <button
                    type="button"
                    disabled={grading || batchFiles.length === 0}
                    onClick={() => handleGradeBatch()}
                    className="py-2.5 px-4 rounded-xl bg-gradient-to-r from-blue-900 to-blue-600 text-white font-semibold text-sm shadow-md hover:shadow-lg transition disabled:opacity-50"
                  >
                    🚀 Grade Entire Class ({strictness} Mode)
                  </button>
                </div>

                {detectedGroups.length > 0 && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-2">
                    <div className="text-xs font-bold text-slate-700">
                      👥 Detected Students ({detectedGroups.length}):
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {detectedGroups.map((g, idx) => (
                        <div
                          key={idx}
                          className="flex items-center gap-2 bg-white border border-slate-200 rounded-lg px-3 py-2 text-xs"
                        >
                          <input
                            value={g.student_name}
                            onChange={(e) =>
                              setDetectedGroups((prev) =>
                                prev.map((it, i) =>
                                  i === idx ? { ...it, student_name: e.target.value } : it
                                )
                              )
                            }
                            className="font-semibold text-slate-800 flex-1 border-b border-transparent focus:border-blue-500 focus:outline-none"
                          />
                          <span className="text-slate-400">
                            Pg {g.page_indices.map((p) => p + 1).join(",")}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {grading && (
              <div className="space-y-2">
                <BoxLoader3D caption={gradingStatus} />
                <div className="w-full h-2.5 bg-slate-200 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-blue-600 transition-all duration-300"
                    style={{ width: `${gradingProgress}%` }}
                  />
                </div>
              </div>
            )}
          </section>

          {/* STEP 3: RESULTS, MISTAKES & INSTANT EXPORTS */}
          {results.length > 0 && activeResult && (
            <section className="bg-white border border-slate-200 rounded-2xl p-6 shadow-xs space-y-5">
              {savedNotice && (
                <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-xs font-semibold text-emerald-800 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  {savedNotice}
                </div>
              )}

              {/* 1-Click Re-Grade Banner when Strictness Changes */}
              {lastGradedStrictness && lastGradedStrictness !== strictness && (
                <div className="rounded-xl bg-amber-50 border border-amber-300 p-3.5 flex flex-wrap items-center justify-between gap-3">
                  <span className="text-xs sm:text-sm font-medium text-amber-900">
                    ⚠️ Results were graded in <b>{lastGradedStrictness}</b> mode, but sidebar is now set to <b>{strictness}</b>.
                  </span>
                  <button
                    type="button"
                    disabled={grading}
                    onClick={() =>
                      submissionMode === "batch"
                        ? handleGradeBatch(strictness)
                        : handleGradeSingle(strictness)
                    }
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-blue-900 text-white text-xs font-semibold hover:bg-blue-800 transition"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Re-Grade Now in {strictness} Mode
                  </button>
                </div>
              )}

              {/* Whole-Class Leaderboard */}
              {results.length > 1 && (
                <div className="space-y-3">
                  <h3 className="text-base font-bold text-slate-900">
                    🏫 Whole-Class Summary &amp; Leaderboard
                  </h3>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="rounded-xl border border-slate-200 p-3 bg-slate-50">
                      <div className="text-xs text-slate-500">Total Students</div>
                      <div className="text-xl font-extrabold text-slate-900">
                        {results.length}
                      </div>
                    </div>
                    <div className="rounded-xl border border-slate-200 p-3 bg-slate-50">
                      <div className="text-xs text-slate-500">Class Average</div>
                      <div className="text-xl font-extrabold text-blue-700">
                        {(
                          results.reduce((a, r) => a + r.percentage, 0) /
                          results.length
                        ).toFixed(1)}
                        %
                      </div>
                    </div>
                    <div className="rounded-xl border border-slate-200 p-3 bg-slate-50">
                      <div className="text-xs text-slate-500">Passed / Failed</div>
                      <div className="text-xl font-extrabold text-emerald-700">
                        {results.filter((r) => r.pass_status === "Pass").length} /{" "}
                        <span className="text-red-600">
                          {results.filter((r) => r.pass_status === "Fail").length}
                        </span>
                      </div>
                    </div>
                    <div className="rounded-xl border border-slate-200 p-3 bg-slate-50">
                      <div className="text-xs text-slate-500">Top Scorer</div>
                      <div className="text-sm font-bold text-slate-900 truncate mt-1">
                        {[...results].sort((a, b) => b.percentage - a.percentage)[0]
                          ?.student_name}
                      </div>
                    </div>
                  </div>

                  <div className="overflow-x-auto rounded-xl border border-slate-200">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-blue-900 text-white">
                        <tr>
                          <th className="px-3 py-2.5">#</th>
                          <th className="px-3 py-2.5">Student Name</th>
                          <th className="px-3 py-2.5">Roll No</th>
                          <th className="px-3 py-2.5">Score</th>
                          <th className="px-3 py-2.5">%</th>
                          <th className="px-3 py-2.5">Grade</th>
                          <th className="px-3 py-2.5">Status</th>
                          <th className="px-3 py-2.5">Mistakes</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {results.map((r, idx) => (
                          <tr
                            key={idx}
                            onClick={() => setSelectedStudentIdx(idx)}
                            className={`cursor-pointer transition ${
                              selectedStudentIdx === idx
                                ? "bg-blue-50 font-semibold"
                                : "hover:bg-slate-50"
                            }`}
                          >
                            <td className="px-3 py-2">{idx + 1}</td>
                            <td className="px-3 py-2 text-slate-900">{r.student_name}</td>
                            <td className="px-3 py-2 text-slate-600">{r.roll_no}</td>
                            <td className="px-3 py-2">
                              {r.total_marks_obtained} / {r.total_max_marks}
                            </td>
                            <td className="px-3 py-2">{r.percentage}%</td>
                            <td className="px-3 py-2 font-bold">{r.grade}</td>
                            <td className="px-3 py-2">
                              <span
                                className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                                  r.pass_status === "Pass"
                                    ? "bg-emerald-100 text-emerald-800"
                                    : "bg-red-100 text-red-800"
                                }`}
                              >
                                {r.pass_status}
                              </span>
                            </td>
                            <td className="px-3 py-2">{r.all_mistakes_list.length}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Individual Student Scorecard */}
              <div className="border-t border-slate-100 pt-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-lg font-extrabold text-slate-900">
                      👤 {activeResult.student_name}
                    </h3>
                    <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-700">
                      Roll: {activeResult.roll_no}
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-100 text-blue-800">
                      Mode: {activeResult.strictness_used}
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-purple-100 text-purple-800">
                      Grade: {activeResult.grade}
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-500">
                      {activeResult.model_used}
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="text-2xl font-black text-blue-900">
                      {activeResult.total_marks_obtained} / {activeResult.total_max_marks}
                    </span>
                    <span className="ml-2 text-sm font-bold text-slate-600">
                      ({activeResult.percentage}%)
                    </span>
                    {activeResult.total_penalty_deducted > 0 && (
                      <div className="text-xs font-bold text-red-600">
                        Negative Marking Penalty: -{activeResult.total_penalty_deducted.toFixed(2)} Marks
                      </div>
                    )}
                  </div>
                </div>

                <div className="rounded-xl bg-blue-50 border border-blue-100 p-3.5 text-sm text-slate-800">
                  <b>Overall Feedback:</b> {activeResult.overall_feedback}
                </div>

                {/* MCQ Performance Summary Card & Table */}
                {activeResult.mcq_summary && activeResult.mcq_summary.total_mcqs > 0 && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="text-sm font-bold text-slate-900">
                        ⭕ Multiple-Choice (MCQ) Performance Summary
                      </h4>
                      <div className="flex flex-wrap gap-2 text-xs font-bold">
                        <span className="px-2.5 py-1 rounded-full bg-white border border-slate-200 text-slate-700">
                          Total: {activeResult.mcq_summary.total_mcqs}
                        </span>
                        <span className="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800">
                          Correct: {activeResult.mcq_summary.correct}
                        </span>
                        <span className="px-2.5 py-1 rounded-full bg-red-100 text-red-800">
                          Incorrect: {activeResult.mcq_summary.incorrect}
                        </span>
                        {activeResult.mcq_summary.penalty_deducted > 0 && (
                          <span className="px-2.5 py-1 rounded-full bg-amber-100 text-amber-900">
                            Penalty: -{activeResult.mcq_summary.penalty_deducted.toFixed(2)}
                          </span>
                        )}
                        <span className="px-2.5 py-1 rounded-full bg-blue-100 text-blue-900">
                          Accuracy: {activeResult.mcq_summary.accuracy_pct}%
                        </span>
                      </div>
                    </div>

                    <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
                      <table className="w-full text-xs text-left">
                        <thead className="bg-slate-100 text-slate-700 font-bold">
                          <tr>
                            <th className="px-3 py-2">Q#</th>
                            <th className="px-3 py-2">Student Choice</th>
                            <th className="px-3 py-2">Correct Answer</th>
                            <th className="px-3 py-2">Marks</th>
                            <th className="px-3 py-2">Penalty</th>
                            <th className="px-3 py-2">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {activeResult.per_question_results
                            .filter((q) => q.is_mcq)
                            .map((q, idx) => (
                              <tr key={idx}>
                                <td className="px-3 py-2 font-bold">{q.q_num}</td>
                                <td className="px-3 py-2 font-semibold">
                                  {q.student_chosen_option || "None"}
                                </td>
                                <td className="px-3 py-2 font-semibold text-emerald-700">
                                  {q.correct_option || "-"}
                                </td>
                                <td className="px-3 py-2">
                                  {q.marks_obtained}/{q.max_marks}
                                </td>
                                <td className="px-3 py-2 text-red-600 font-semibold">
                                  {q.penalty_deducted > 0
                                    ? `-${q.penalty_deducted.toFixed(2)}`
                                    : "0.00"}
                                </td>
                                <td className="px-3 py-2 font-bold">
                                  {q.status === "Correct"
                                    ? "✅ Correct"
                                    : q.status === "Incorrect"
                                    ? "❌ Incorrect"
                                    : "⚪ Unattempted"}
                                </td>
                              </tr>
                            ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {/* Highlighted Mistakes Card */}
                {activeResult.all_mistakes_list.length > 0 ? (
                  <div className="rounded-xl bg-red-50 border-l-4 border-red-600 p-4 text-sm">
                    <div className="font-bold text-red-900 mb-1.5">
                      ❌ Mistakes Identified ({activeResult.all_mistakes_list.length}):
                    </div>
                    <ul className="list-disc pl-5 space-y-1 text-xs text-red-900">
                      {activeResult.all_mistakes_list.map((m, i) => (
                        <li key={i}>{m}</li>
                      ))}
                    </ul>
                  </div>
                ) : (
                  <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3.5 text-sm font-semibold text-emerald-800">
                    ✅ No mistakes found — flawless paper!
                  </div>
                )}

                {/* Per-Question Cards + Live Teacher Override */}
                <div className="space-y-3">
                  {activeResult.per_question_results.map((q, qIdx) => (
                    <div
                      key={`${q.q_num}-${qIdx}`}
                      className="rounded-xl border border-slate-200 p-4 space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="font-bold text-slate-900 text-sm">
                          {q.q_num}: {q.question_text}
                        </div>
                        <div className="flex items-center gap-2">
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
                              q.status === "Correct"
                                ? "bg-emerald-100 text-emerald-800"
                                : q.status === "Partial"
                                ? "bg-amber-100 text-amber-800"
                                : "bg-red-100 text-red-800"
                            }`}
                          >
                            {q.status}
                          </span>
                          {q.penalty_deducted > 0 && (
                            <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-red-100 text-red-700">
                              -{q.penalty_deducted.toFixed(2)} Penalty
                            </span>
                          )}
                          <span className="text-xs text-slate-500">Override:</span>
                          <input
                            type="number"
                            min={0}
                            max={q.max_marks}
                            step={0.5}
                            value={q.marks_obtained}
                            onChange={(e) =>
                              handleTeacherOverride(qIdx, Number(e.target.value))
                            }
                            className="w-16 rounded-lg border border-slate-300 px-2 py-1 text-xs font-bold text-center"
                          />
                          <span className="text-xs font-semibold text-slate-600">
                            / {q.max_marks}
                          </span>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                        <div className="bg-slate-50 rounded-lg p-3 border border-slate-100">
                          <div className="font-bold text-slate-700 mb-1">
                            ✍️ Student Answer (Deciphered)
                          </div>
                          <div className="text-slate-700 whitespace-pre-wrap">
                            {q.student_answer_extracted}
                          </div>
                        </div>
                        <div className="bg-slate-50 rounded-lg p-3 border border-slate-100 space-y-2">
                          <div>
                            <div className="font-bold text-slate-700 mb-1">
                              🧑‍🏫 Examiner Feedback
                            </div>
                            <div className="text-slate-700">{q.examiner_feedback}</div>
                          </div>
                          {q.semantic_similarity_pct != null && (
                            <div className="text-[11px] font-semibold text-blue-700">
                              Semantic Match: {q.semantic_similarity_pct}%
                            </div>
                          )}
                          {q.mistakes.length > 0 && (
                            <div className="text-red-700">
                              <b>Mistakes:</b> {q.mistakes.join("; ")}
                            </div>
                          )}
                          {q.corrections.length > 0 && (
                            <div className="text-emerald-700">
                              <b>Corrections:</b> {q.corrections.join("; ")}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Step-by-Step LaTeX Math Verification Card */}
                      {q.step_by_step_math && q.step_by_step_math.length > 0 && (
                        <div className="rounded-xl bg-blue-50/50 border border-blue-100 p-3.5 space-y-2">
                          <div className="text-xs font-bold text-blue-950">
                            🧮 Step-by-Step LaTeX Mathematical Verification
                          </div>
                          <div className="space-y-2">
                            {q.step_by_step_math.map((stItem, sIdx) => (
                              <div
                                key={sIdx}
                                className="bg-white border-l-4 border-blue-600 rounded-lg px-3 py-2 text-xs shadow-2xs"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <span className="font-bold text-slate-800">
                                    Step {sIdx + 1}
                                  </span>
                                  <span
                                    className={`px-2 py-0.5 rounded-full font-bold text-[11px] ${
                                      stItem.is_correct
                                        ? "bg-emerald-100 text-emerald-800"
                                        : "bg-red-100 text-red-800"
                                    }`}
                                  >
                                    {stItem.is_correct ? "✅ Valid Step" : "❌ Inaccurate Step"}
                                  </span>
                                </div>
                                <div className="py-1 text-slate-900">
                                  <MathFormula tex={stItem.step} block />
                                </div>
                                {stItem.comment && (
                                  <div className="text-slate-500 italic">
                                    💬 {stItem.comment}
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Visual Diagram / Circuit / Graph Analysis Card */}
                      {q.diagram_analysis &&
                        (q.diagram_analysis.has_diagram ||
                          q.diagram_analysis.recognized_elements?.length > 0 ||
                          q.diagram_analysis.missing_or_incorrect_elements?.length > 0) && (
                          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-2.5 text-xs">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="font-bold text-blue-950">
                                🎨 Visual Diagram / Circuit / Graph Analysis
                              </div>
                              {q.diagram_analysis.diagram_max > 0 && (
                                <span className="px-2.5 py-0.5 rounded-full bg-blue-100 text-blue-900 font-bold">
                                  Diagram Score: {q.diagram_analysis.diagram_score} /{" "}
                                  {q.diagram_analysis.diagram_max}
                                </span>
                              )}
                            </div>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                              <div className="bg-white rounded-lg p-2.5 border border-slate-200">
                                <div className="font-bold text-emerald-800 mb-1">
                                  🟢 Recognized Elements / Labels
                                </div>
                                {q.diagram_analysis.recognized_elements?.length > 0 ? (
                                  <ul className="space-y-1 text-emerald-900">
                                    {q.diagram_analysis.recognized_elements.map((el, i) => (
                                      <li key={i}>✓ {el}</li>
                                    ))}
                                  </ul>
                                ) : (
                                  <div className="text-slate-400">None recognized.</div>
                                )}
                              </div>
                              <div className="bg-white rounded-lg p-2.5 border border-slate-200">
                                <div className="font-bold text-red-800 mb-1">
                                  🔴 Missing / Incorrect Elements
                                </div>
                                {q.diagram_analysis.missing_or_incorrect_elements?.length > 0 ? (
                                  <ul className="space-y-1 text-red-900">
                                    {q.diagram_analysis.missing_or_incorrect_elements.map(
                                      (el, i) => (
                                        <li key={i}>✗ {el}</li>
                                      )
                                    )}
                                  </ul>
                                ) : (
                                  <div className="text-emerald-700">
                                    All required diagram elements present!
                                  </div>
                                )}
                              </div>
                            </div>
                            {q.diagram_analysis.comment && (
                              <div className="text-slate-600">
                                📌 <b>Diagram Notes:</b> {q.diagram_analysis.comment}
                              </div>
                            )}
                          </div>
                        )}
                    </div>
                  ))}
                </div>

                {/* Instant Download Buttons (Excel + PDF + JSON) */}
                <div className="pt-3 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <button
                    type="button"
                    onClick={() => downloadExcelReport(results)}
                    className="inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-emerald-600 text-white font-semibold text-sm hover:bg-emerald-700 transition"
                  >
                    <FileSpreadsheet className="w-4 h-4" />
                    Download Excel (.xlsx)
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      downloadPdfReport(
                        results,
                        results.length > 1
                          ? "Whole-Class Exam Marks & Mistakes Report"
                          : `Exam Report - ${activeResult.student_name}`
                      )
                    }
                    className="inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-blue-900 text-white font-semibold text-sm hover:bg-blue-800 transition"
                  >
                    <FileText className="w-4 h-4" />
                    {results.length > 1 ? "Download Full Class PDF" : "Download Report (PDF)"}
                  </button>
                  {results.length > 1 ? (
                    <button
                      type="button"
                      onClick={() =>
                        downloadPdfReport(
                          [activeResult],
                          `Exam Report - ${activeResult.student_name}`
                        )
                      }
                      className="inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl border border-slate-300 bg-white text-slate-800 font-semibold text-sm hover:bg-slate-50 transition"
                    >
                      <Download className="w-4 h-4" />
                      {activeResult.student_name.slice(0, 14)}&apos;s PDF
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        const blob = new Blob([JSON.stringify(activeResult, null, 2)], {
                          type: "application/json",
                        });
                        const url = URL.createObjectURL(blob);
                        const a = document.createElement("a");
                        a.href = url;
                        a.download = "grading_report.json";
                        a.click();
                        URL.revokeObjectURL(url);
                      }}
                      className="inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl border border-slate-300 bg-white text-slate-800 font-semibold text-sm hover:bg-slate-50 transition"
                    >
                      <Download className="w-4 h-4" />
                      Download JSON
                    </button>
                  )}
                </div>
              </div>
            </section>
          )}
        </main>
      </div>
    </div>
  );
}
