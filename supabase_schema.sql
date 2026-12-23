-- ============================================================================
-- AI EXAM PAPER CHECKER PRO — SUPABASE SCHEMA (Run once in Supabase SQL Editor)
-- Project: Startup -> ai-paper-checker (qpbkfmlqzriqzorcnhno)
-- ============================================================================

-- 1. PROFILES TABLE (Admin vs Teacher roles)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT UNIQUE NOT NULL,
  full_name TEXT DEFAULT 'User',
  role TEXT NOT NULL DEFAULT 'teacher' CHECK (role IN ('admin', 'teacher')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. GLOBAL SYSTEM SETTINGS (Controlled by Instructor Admin)
CREATE TABLE IF NOT EXISTS public.system_settings (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  default_strictness TEXT NOT NULL DEFAULT 'Moderate' CHECK (default_strictness IN ('Lenient', 'Moderate', 'Strict')),
  default_pass_percentage INTEGER NOT NULL DEFAULT 50 CHECK (default_pass_percentage BETWEEN 20 AND 90),
  default_negative_marking BOOLEAN NOT NULL DEFAULT FALSE,
  default_penalty NUMERIC(4,2) NOT NULL DEFAULT 0.25,
  default_model TEXT NOT NULL DEFAULT 'gemini-3.5-flash-lite',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL
);

INSERT INTO public.system_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

-- 3. EXAMS / MASTER RUBRICS TABLE
CREATE TABLE IF NOT EXISTS public.exams (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  title TEXT NOT NULL DEFAULT 'Untitled Exam',
  total_questions INTEGER NOT NULL DEFAULT 0,
  total_marks NUMERIC(6,2) NOT NULL DEFAULT 0,
  marks_detected_in_paper BOOLEAN NOT NULL DEFAULT FALSE,
  master_key JSONB NOT NULL DEFAULT '{}'::jsonb,
  rag_sources JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. GRADED STUDENT PAPERS TABLE
CREATE TABLE IF NOT EXISTS public.graded_papers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  exam_id UUID REFERENCES public.exams(id) ON DELETE CASCADE,
  graded_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  student_name TEXT NOT NULL DEFAULT 'Student',
  roll_no TEXT NOT NULL DEFAULT 'N/A',
  strictness_used TEXT NOT NULL DEFAULT 'Moderate',
  model_used TEXT NOT NULL DEFAULT 'gemini-3.5-flash-lite',
  marks_obtained NUMERIC(6,2) NOT NULL DEFAULT 0,
  total_marks NUMERIC(6,2) NOT NULL DEFAULT 0,
  penalty_deducted NUMERIC(6,2) NOT NULL DEFAULT 0,
  percentage NUMERIC(5,1) NOT NULL DEFAULT 0,
  grade TEXT NOT NULL DEFAULT 'F',
  pass_status TEXT NOT NULL DEFAULT 'Fail',
  mistakes_count INTEGER NOT NULL DEFAULT 0,
  mistakes_list JSONB NOT NULL DEFAULT '[]'::jsonb,
  per_question_results JSONB NOT NULL DEFAULT '[]'::jsonb,
  overall_feedback TEXT DEFAULT '',
  admin_approved BOOLEAN NOT NULL DEFAULT FALSE,
  admin_remarks TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. AUTO-CREATE PROFILE ON NEW USER SIGNUP
-- First user ever registered automatically becomes 'admin'!
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  existing_count INTEGER;
  assigned_role TEXT;
BEGIN
  SELECT COUNT(*) INTO existing_count FROM public.profiles;
  IF existing_count = 0 THEN
    assigned_role := 'admin';
  ELSE
    assigned_role := COALESCE(NEW.raw_user_meta_data->>'role', 'teacher');
    IF assigned_role NOT IN ('admin', 'teacher') THEN
      assigned_role := 'teacher';
    END IF;
  END IF;

  INSERT INTO public.profiles (id, email, full_name, role)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1)),
    assigned_role
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 6. HELPER FUNCTION TO CHECK ADMIN ROLE
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'admin'
  );
$$;

-- 7. ROW LEVEL SECURITY (RLS)
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.system_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exams ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.graded_papers ENABLE ROW LEVEL SECURITY;

-- Profiles policies
CREATE POLICY "Users can view own profile or admin views all"
  ON public.profiles FOR SELECT
  USING (auth.uid() = id OR public.is_admin());

CREATE POLICY "Admins can update any profile role"
  ON public.profiles FOR UPDATE
  USING (public.is_admin());

-- System settings policies
CREATE POLICY "Anyone authenticated can read system settings"
  ON public.system_settings FOR SELECT
  USING (TRUE);

CREATE POLICY "Only admins can update system settings"
  ON public.system_settings FOR UPDATE
  USING (public.is_admin());

-- Exams policies
CREATE POLICY "Users read own exams or admin reads all"
  ON public.exams FOR SELECT
  USING (auth.uid() = created_by OR public.is_admin());

CREATE POLICY "Authenticated users can insert exams"
  ON public.exams FOR INSERT
  WITH CHECK (auth.uid() = created_by);

CREATE POLICY "Owner or admin can update exams"
  ON public.exams FOR UPDATE
  USING (auth.uid() = created_by OR public.is_admin());

-- Graded papers policies
CREATE POLICY "Users read own graded papers or admin reads all"
  ON public.graded_papers FOR SELECT
  USING (auth.uid() = graded_by OR public.is_admin());

CREATE POLICY "Authenticated users can insert graded papers"
  ON public.graded_papers FOR INSERT
  WITH CHECK (auth.uid() = graded_by);

CREATE POLICY "Owner or admin can update graded papers"
  ON public.graded_papers FOR UPDATE
  USING (auth.uid() = graded_by OR public.is_admin());

CREATE POLICY "Only admin can delete graded papers"
  ON public.graded_papers FOR DELETE
  USING (public.is_admin());

-- ============================================================================
-- QUICK TIP: To manually promote your Instructor's email to Admin anytime:
-- UPDATE public.profiles SET role = 'admin' WHERE email = 'sir@university.edu';
-- ============================================================================
