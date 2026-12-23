export type StrictnessMode = "Lenient" | "Moderate" | "Strict";

export interface DiagramRubric {
  requires_diagram: boolean;
  required_elements: string[];
  diagram_marks: number;
}

export interface MasterQuestion {
  q_num: string;
  question_text: string;
  is_mcq: boolean;
  correct_option: string | null;
  marks_found_on_paper: boolean;
  max_marks: number;
  ideal_answer: string;
  key_concepts: string[];
  latex_formulas: string[];
  diagram_rubric: DiagramRubric;
}

export interface RagSource {
  title: string;
  snippet: string;
  url: string;
}

export interface MasterKey {
  marks_detected_in_paper: boolean;
  detected_total_marks_note: string;
  rag_search_topics: string[];
  total_questions: number;
  total_marks: number;
  questions: MasterQuestion[];
  rag_verified_sources?: RagSource[];
  _model_used?: string;
}

export interface MathStep {
  step: string;
  is_correct: boolean;
  comment: string;
}

export interface DiagramAnalysis {
  has_diagram: boolean;
  recognized_elements: string[];
  missing_or_incorrect_elements: string[];
  diagram_score: number;
  diagram_max: number;
  comment: string;
}

export interface QuestionResult {
  q_num: string;
  question_text: string;
  is_mcq: boolean;
  student_chosen_option: string | null;
  correct_option: string | null;
  max_marks: number;
  marks_obtained: number;
  penalty_deducted: number;
  student_answer_extracted: string;
  status: "Correct" | "Partial" | "Incorrect" | "Unattempted";
  mistakes: string[];
  corrections: string[];
  step_by_step_math: MathStep[];
  diagram_analysis: DiagramAnalysis;
  examiner_feedback: string;
  semantic_similarity_pct?: number | null;
}

export interface StudentEvaluationResult {
  id?: string;
  exam_id?: string;
  student_name: string;
  roll_no: string;
  strictness_used: StrictnessMode;
  model_used: string;
  total_marks_obtained: number;
  total_max_marks: number;
  total_penalty_deducted: number;
  percentage: number;
  grade: string;
  pass_status: "Pass" | "Fail";
  overall_feedback: string;
  all_mistakes_list: string[];
  mcq_summary: {
    total_mcqs: number;
    correct: number;
    incorrect: number;
    unattempted: number;
    penalty_deducted: number;
    accuracy_pct: number;
  };
  per_question_results: QuestionResult[];
  pages_used?: number[];
  admin_approved?: boolean;
  admin_remarks?: string;
  graded_at?: string;
}

export interface DetectedStudentGroup {
  student_name: string;
  roll_no: string;
  page_indices: number[];
}

export interface SystemSettings {
  default_strictness: StrictnessMode;
  default_pass_percentage: number;
  default_negative_marking: boolean;
  default_penalty: number;
  default_model: string;
}

export interface UserProfile {
  id: string;
  email: string;
  full_name: string;
  role: "admin" | "teacher";
  approval_status?: "approved" | "pending" | "rejected" | "deactivated";
  created_at: string;
}
