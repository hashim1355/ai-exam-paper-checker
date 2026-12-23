"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ShieldCheck,
  FileSpreadsheet,
  FileText,
  Users,
  Settings,
  CheckCircle2,
  XCircle,
  Clock,
  Trash2,
  Search,
  RefreshCw,
  LogOut,
  ClipboardCheck,
} from "lucide-react";
import { downloadExcelReport, downloadPdfReport } from "@/lib/export-utils";
import { createClient } from "@/lib/supabase/client";
import type {
  StrictnessMode,
  StudentEvaluationResult,
  SystemSettings,
  UserProfile,
} from "@/lib/types";

interface DbPaperRow {
  id: string;
  exam_id: string;
  student_name: string;
  roll_no: string;
  strictness_used: StrictnessMode;
  model_used: string;
  marks_obtained: number;
  total_marks: number;
  penalty_deducted: number;
  percentage: number;
  grade: string;
  pass_status: "Pass" | "Fail";
  mistakes_count: number;
  mistakes_list: string[];
  per_question_results: StudentEvaluationResult["per_question_results"];
  overall_feedback: string;
  admin_approved: boolean;
  admin_remarks: string;
  created_at: string;
}

export default function AdminDashboardPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<"papers" | "users" | "settings">("papers");

  const [papers, setPapers] = useState<DbPaperRow[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [settings, setSettings] = useState<SystemSettings>({
    default_strictness: "Moderate",
    default_pass_percentage: 50,
    default_negative_marking: false,
    default_penalty: 0.25,
    default_model: "gemini-3.5-flash-lite",
  });

  const [searchQuery, setSearchQuery] = useState("");
  const [editingPaper, setEditingPaper] = useState<DbPaperRow | null>(null);
  const [editMarks, setEditMarks] = useState(0);
  const [editApproved, setEditApproved] = useState(false);
  const [editRemarks, setEditRemarks] = useState("");
  const [toast, setToast] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/overview");
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Access denied");
      setPapers(json.papers || []);
      setUsers(json.users || []);
      if (json.settings) setSettings(json.settings);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3200);
  };

  const handleSignOut = async () => {
    const sb = createClient();
    if (sb) await sb.auth.signOut();
    router.push("/login");
    router.refresh();
  };

  const handleSaveSettings = async () => {
    const res = await fetch("/api/admin/overview", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "update_settings", ...settings }),
    });
    if (res.ok) showToast("✅ Global grading policy saved!");
    else showToast("❌ Failed to save settings");
  };

  const handleApproval = async (
    u: UserProfile,
    status: "approved" | "rejected"
  ) => {
    const res = await fetch("/api/admin/overview", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "update_approval",
        userId: u.id,
        approval_status: status,
      }),
    });
    if (res.ok) {
      setUsers((prev) =>
        prev.map((x) => (x.id === u.id ? { ...x, approval_status: status } : x))
      );
      showToast(
        status === "approved"
          ? `✅ Approved ${u.full_name} — they can now check papers!`
          : `❌ Rejected / Blocked ${u.full_name}`
      );
    } else {
      showToast("❌ Action failed");
    }
  };

  const handleToggleRole = async (u: UserProfile) => {
    const newRole = u.role === "admin" ? "teacher" : "admin";
    const res = await fetch("/api/admin/overview", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "update_user_role",
        userId: u.id,
        role: newRole,
      }),
    });
    if (res.ok) {
      setUsers((prev) =>
        prev.map((x) =>
          x.id === u.id
            ? {
                ...x,
                role: newRole,
                approval_status:
                  newRole === "admin" ? "approved" : x.approval_status,
              }
            : x
        )
      );
      showToast(
        `Updated ${u.email} to ${newRole === "admin" ? "Admin" : "Instructor"}`
      );
    }
  };

  const handleDeleteUser = async (u: UserProfile) => {
    if (!confirm(`Permanently remove account for ${u.full_name} (${u.email})?`))
      return;
    const res = await fetch(`/api/admin/overview?userId=${u.id}`, {
      method: "DELETE",
    });
    const json = await res.json();
    if (res.ok) {
      setUsers((prev) => prev.filter((x) => x.id !== u.id));
      showToast(`🗑️ Removed ${u.full_name}`);
    } else {
      showToast(`❌ ${json.error || "Failed to delete user"}`);
    }
  };

  const handleSavePaperEdit = async () => {
    if (!editingPaper) return;
    const res = await fetch("/api/admin/overview", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "update_paper",
        paperId: editingPaper.id,
        marks_obtained: editMarks,
        total_marks: editingPaper.total_marks,
        pass_percentage: settings.default_pass_percentage,
        admin_approved: editApproved,
        admin_remarks: editRemarks,
      }),
    });
    const json = await res.json();
    if (res.ok) {
      setPapers((prev) =>
        prev.map((p) =>
          p.id === editingPaper.id
            ? {
                ...p,
                marks_obtained: editMarks,
                percentage: json.percentage,
                grade: json.grade,
                pass_status: json.pass_status,
                admin_approved: editApproved,
                admin_remarks: editRemarks,
              }
            : p
        )
      );
      setEditingPaper(null);
      showToast("✅ Student marks & approval updated!");
    }
  };

  const handleDeletePaper = async (id: string) => {
    if (!confirm("Delete this graded paper record?")) return;
    const res = await fetch(`/api/admin/overview?paperId=${id}`, {
      method: "DELETE",
    });
    if (res.ok) {
      setPapers((prev) => prev.filter((p) => p.id !== id));
      showToast("Deleted record.");
    }
  };

  const filteredPapers = papers.filter((p) => {
    const q = searchQuery.toLowerCase();
    return (
      !q ||
      p.student_name.toLowerCase().includes(q) ||
      p.roll_no.toLowerCase().includes(q) ||
      p.strictness_used.toLowerCase().includes(q)
    );
  });

  const pendingUsersCount = users.filter(
    (u) => u.role !== "admin" && u.approval_status === "pending"
  ).length;

  const toExportFormat = (rows: DbPaperRow[]): StudentEvaluationResult[] =>
    rows.map((p) => ({
      student_name: p.student_name,
      roll_no: p.roll_no,
      strictness_used: p.strictness_used,
      model_used: p.model_used,
      total_marks_obtained: p.marks_obtained,
      total_max_marks: p.total_marks,
      total_penalty_deducted: p.penalty_deducted,
      percentage: p.percentage,
      grade: p.grade,
      pass_status: p.pass_status,
      overall_feedback: p.admin_remarks
        ? `${p.overall_feedback} | Admin Remarks: ${p.admin_remarks}`
        : p.overall_feedback,
      all_mistakes_list: p.mistakes_list || [],
      mcq_summary: {
        total_mcqs: 0,
        correct: 0,
        incorrect: 0,
        unattempted: 0,
        penalty_deducted: 0,
        accuracy_pct: 0,
      },
      per_question_results: p.per_question_results || [],
    }));

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-slate-600 font-semibold">
        Loading Admin Dashboard...
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 p-6 text-center space-y-4">
        <div className="text-red-700 font-bold text-lg">🔒 {error}</div>
        <p className="text-sm text-slate-500 max-w-md">
          Please sign in with an Admin account to access this control panel.
        </p>
        <div className="flex gap-3">
          <Link
            href="/login"
            className="px-4 py-2 rounded-xl bg-blue-900 text-white text-sm font-semibold"
          >
            Go to Login
          </Link>
        </div>
      </div>
    );
  }

  const avgPct =
    papers.length > 0
      ? (
          papers.reduce((a, b) => a + Number(b.percentage || 0), 0) /
          papers.length
        ).toFixed(1)
      : "0.0";
  const passCount = papers.filter((p) => p.pass_status === "Pass").length;

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="bg-white border-b border-slate-200 sticky top-0 z-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-900 text-white flex items-center justify-center shadow-xs">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h1 className="font-extrabold text-slate-900 text-base leading-tight">
                Admin Dashboard
              </h1>
              <p className="text-xs text-slate-500 hidden sm:block">
                Approve Instructors • Override Marks • Global Policies • Reports
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-50 border border-blue-200 text-blue-900 text-xs font-bold hover:bg-blue-100 transition"
            >
              <ClipboardCheck className="w-3.5 h-3.5" />
              Check Papers
            </Link>
            <button
              onClick={loadData}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Refresh
            </button>
            <button
              onClick={() => downloadExcelReport(toExportFormat(filteredPapers))}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Excel
            </button>
            <button
              onClick={() =>
                downloadPdfReport(
                  toExportFormat(filteredPapers),
                  "Admin Master Gradebook Report"
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-900 text-white text-xs font-semibold hover:bg-blue-800"
            >
              <FileText className="w-3.5 h-3.5" />
              PDF
            </button>
            <button
              onClick={handleSignOut}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-600 hover:text-red-600"
            >
              <LogOut className="w-3.5 h-3.5" />
              Logout
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {toast && (
          <div className="fixed bottom-5 right-5 z-50 bg-slate-900 text-white px-4 py-2.5 rounded-xl text-sm font-semibold shadow-lg">
            {toast}
          </div>
        )}

        {/* Pending Approval Alert Banner */}
        {pendingUsersCount > 0 && (
          <div className="rounded-2xl bg-amber-50 border border-amber-300 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-sm">
            <div className="font-semibold text-amber-950 flex items-center gap-2">
              <Clock className="w-4 h-4 text-amber-600" />
              {pendingUsersCount} Instructor account request
              {pendingUsersCount > 1 ? "s are" : " is"} waiting for your approval!
            </div>
            <button
              onClick={() => setTab("users")}
              className="px-3 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-bold hover:bg-amber-700"
            >
              Review Requests →
            </button>
          </div>
        )}

        {/* Stats Row */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
            <div className="text-xs text-slate-500">Total Graded Papers</div>
            <div className="text-2xl font-black text-slate-900 mt-1">
              {papers.length}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
            <div className="text-xs text-slate-500">Overall Average</div>
            <div className="text-2xl font-black text-blue-700 mt-1">{avgPct}%</div>
          </div>
          <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
            <div className="text-xs text-slate-500">Passed / Failed</div>
            <div className="text-2xl font-black text-emerald-700 mt-1">
              {passCount} <span className="text-slate-300">/</span>{" "}
              <span className="text-red-600">{papers.length - passCount}</span>
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
            <div className="text-xs text-slate-500">
              Instructors / Pending
            </div>
            <div className="text-2xl font-black text-slate-900 mt-1">
              {users.length}{" "}
              {pendingUsersCount > 0 && (
                <span className="text-sm font-bold text-amber-600">
                  ({pendingUsersCount} pending)
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Admin Tabs */}
        <div className="inline-flex bg-white border border-slate-200 p-1 rounded-xl text-xs font-bold shadow-xs">
          <button
            onClick={() => setTab("papers")}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg transition ${
              tab === "papers" ? "bg-blue-900 text-white" : "text-slate-600"
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            All Graded Papers ({papers.length})
          </button>
          <button
            onClick={() => setTab("users")}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg transition ${
              tab === "users" ? "bg-blue-900 text-white" : "text-slate-600"
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            Instructors &amp; Approvals ({users.length})
            {pendingUsersCount > 0 && (
              <span className="ml-1 px-1.5 py-0.5 rounded-full bg-amber-500 text-white text-[10px]">
                {pendingUsersCount}
              </span>
            )}
          </button>
          <button
            onClick={() => setTab("settings")}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg transition ${
              tab === "settings" ? "bg-blue-900 text-white" : "text-slate-600"
            }`}
          >
            <Settings className="w-3.5 h-3.5" />
            Global Grading Policy
          </button>
        </div>

        {/* TAB 1: PAPERS */}
        {tab === "papers" && (
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4">
            <div className="relative max-w-sm">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search student name, roll no, mode..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-100 text-slate-700 font-bold">
                  <tr>
                    <th className="px-3 py-2.5">Student</th>
                    <th className="px-3 py-2.5">Roll No</th>
                    <th className="px-3 py-2.5">Score</th>
                    <th className="px-3 py-2.5">Grade</th>
                    <th className="px-3 py-2.5">Mode</th>
                    <th className="px-3 py-2.5">Mistakes</th>
                    <th className="px-3 py-2.5">Status</th>
                    <th className="px-3 py-2.5">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredPapers.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50">
                      <td className="px-3 py-2.5 font-semibold text-slate-900">
                        {p.student_name}
                      </td>
                      <td className="px-3 py-2.5 text-slate-600">{p.roll_no}</td>
                      <td className="px-3 py-2.5 font-bold">
                        {p.marks_obtained}/{p.total_marks} ({p.percentage}%)
                      </td>
                      <td className="px-3 py-2.5">{p.grade}</td>
                      <td className="px-3 py-2.5">{p.strictness_used}</td>
                      <td className="px-3 py-2.5">{p.mistakes_count}</td>
                      <td className="px-3 py-2.5">
                        {p.admin_approved ? (
                          <span className="inline-flex items-center gap-1 text-emerald-700 font-bold">
                            <CheckCircle2 className="w-3.5 h-3.5" /> Approved
                          </span>
                        ) : (
                          <span className="text-slate-400">Pending</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 flex items-center gap-2">
                        <button
                          onClick={() => {
                            setEditingPaper(p);
                            setEditMarks(p.marks_obtained);
                            setEditApproved(p.admin_approved);
                            setEditRemarks(p.admin_remarks || "");
                          }}
                          className="px-2.5 py-1 rounded-lg bg-blue-50 text-blue-700 font-semibold hover:bg-blue-100"
                        >
                          Edit / Approve
                        </button>
                        <button
                          onClick={() => handleDeletePaper(p.id)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                  {filteredPapers.length === 0 && (
                    <tr>
                      <td
                        colSpan={8}
                        className="px-4 py-8 text-center text-slate-400"
                      >
                        No graded papers found yet. Click &quot;Check Papers&quot; above to grade a paper!
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 2: INSTRUCTORS & APPROVALS */}
        {tab === "users" && (
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-3">
            <p className="text-xs text-slate-500">
              Approve or reject new Instructor accounts. Only <b>Approved</b> instructors and <b>Admins</b> can access the Paper Checker.
            </p>
            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-100 text-slate-700 font-bold">
                  <tr>
                    <th className="px-3 py-2.5">Name</th>
                    <th className="px-3 py-2.5">Email</th>
                    <th className="px-3 py-2.5">Role</th>
                    <th className="px-3 py-2.5">Access Status</th>
                    <th className="px-3 py-2.5">Admin Controls</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {users.map((u) => (
                    <tr key={u.id} className="hover:bg-slate-50">
                      <td className="px-3 py-2.5 font-semibold text-slate-900">
                        {u.full_name}
                      </td>
                      <td className="px-3 py-2.5 text-slate-600">{u.email}</td>
                      <td className="px-3 py-2.5">
                        <span
                          className={`px-2 py-0.5 rounded-full font-bold ${
                            u.role === "admin"
                              ? "bg-blue-100 text-blue-900"
                              : "bg-slate-100 text-slate-700"
                          }`}
                        >
                          {u.role === "admin" ? "Admin" : "Instructor"}
                        </span>
                      </td>
                      <td className="px-3 py-2.5">
                        {u.approval_status === "approved" ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold">
                            <CheckCircle2 className="w-3 h-3" /> Approved
                          </span>
                        ) : u.approval_status === "rejected" ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-100 text-red-800 font-bold">
                            <XCircle className="w-3 h-3" /> Rejected
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 font-bold">
                            <Clock className="w-3 h-3" /> Pending Approval
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 flex flex-wrap items-center gap-1.5">
                        {u.role !== "admin" && (
                          <>
                            {u.approval_status !== "approved" && (
                              <button
                                onClick={() => handleApproval(u, "approved")}
                                className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-semibold hover:bg-emerald-700"
                              >
                                ✅ Approve
                              </button>
                            )}
                            {u.approval_status !== "rejected" && (
                              <button
                                onClick={() => handleApproval(u, "rejected")}
                                className="px-2.5 py-1 rounded-lg bg-red-50 text-red-700 border border-red-200 font-semibold hover:bg-red-100"
                              >
                                ❌ Reject
                              </button>
                            )}
                          </>
                        )}
                        <button
                          onClick={() => handleToggleRole(u)}
                          className="px-2.5 py-1 rounded-lg border border-slate-300 bg-white font-semibold hover:bg-slate-50"
                        >
                          {u.role === "admin"
                            ? "Set as Instructor"
                            : "Promote to Admin"}
                        </button>
                        {u.role !== "admin" && (
                          <button
                            onClick={() => handleDeleteUser(u)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50"
                            title="Remove user"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 3: GLOBAL SETTINGS */}
        {tab === "settings" && (
          <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-xs max-w-xl space-y-4">
            <h2 className="font-bold text-slate-900">
              Global Default Grading Policy
            </h2>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Default Strictness Mode
              </label>
              <select
                value={settings.default_strictness}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    default_strictness: e.target.value as StrictnessMode,
                  })
                }
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              >
                <option value="Lenient">Lenient</option>
                <option value="Moderate">Moderate</option>
                <option value="Strict">Strict</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Default Passing Percentage (%)
              </label>
              <input
                type="number"
                min={20}
                max={90}
                value={settings.default_pass_percentage}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    default_pass_percentage: Number(e.target.value),
                  })
                }
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Default AI Model
              </label>
              <select
                value={settings.default_model}
                onChange={(e) =>
                  setSettings({ ...settings, default_model: e.target.value })
                }
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              >
                <option value="gemini-3.5-flash-lite">gemini-3.5-flash-lite</option>
                <option value="gemini-4-hydrogen">gemini-4-hydrogen</option>
                <option value="gemini-4-argon">gemini-4-argon</option>
              </select>
            </div>

            <button
              onClick={handleSaveSettings}
              className="px-5 py-2.5 rounded-xl bg-blue-900 text-white font-semibold text-sm hover:bg-blue-800"
            >
              Save Global Settings
            </button>
          </div>
        )}
      </main>

      {/* Edit / Approve Paper Modal */}
      {editingPaper && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-xl">
            <h3 className="font-bold text-slate-900 text-base">
              Review &amp; Override: {editingPaper.student_name} (
              {editingPaper.roll_no})
            </h3>
            <div className="text-xs text-red-800 bg-red-50 rounded-xl p-3">
              <b>Mistakes:</b>{" "}
              {editingPaper.mistakes_list?.length
                ? editingPaper.mistakes_list.join(" | ")
                : "None"}
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Marks Obtained (Out of {editingPaper.total_marks})
              </label>
              <input
                type="number"
                min={0}
                max={editingPaper.total_marks}
                step={0.5}
                value={editMarks}
                onChange={(e) => setEditMarks(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-bold"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Admin Remarks
              </label>
              <textarea
                rows={3}
                value={editRemarks}
                onChange={(e) => setEditRemarks(e.target.value)}
                placeholder="Optional admin verification note..."
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <label className="inline-flex items-center gap-2 text-sm font-semibold text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={editApproved}
                onChange={(e) => setEditApproved(e.target.checked)}
              />
              Mark Result as Officially Approved
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setEditingPaper(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-sm font-semibold text-slate-600"
              >
                Cancel
              </button>
              <button
                onClick={handleSavePaperEdit}
                className="px-4 py-2 rounded-xl bg-blue-900 text-white text-sm font-semibold hover:bg-blue-800"
              >
                Save &amp; Update
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
