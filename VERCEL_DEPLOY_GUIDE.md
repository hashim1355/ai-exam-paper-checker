# 🚀 Vercel + Supabase Deployment Guide (AI Exam Paper Checker Pro)

## Step 1: Run Database Schema in Supabase (30 Seconds)
1. Open your Supabase project (`Startup` → `qpbkfmlqzriqzorcnhno`).
2. Click **SQL Editor** in the left sidebar → **New Query**.
3. Copy the entire contents of `supabase_schema.sql` → Paste → Click **Run**.
4. *(Optional for instant login without email verification)*: Go to **Authentication → Providers → Email** and turn OFF **"Confirm email"** so your instructor can sign up and log in immediately!

## Step 2: Push `vercel-app` to GitHub
1. Create a new GitHub repository (e.g., `ai-exam-paper-checker`).
2. Upload/push all files inside `C:\Users\Alli\Desktop\Ai project\vercel-app\` to that repository.
3. *(Optional)* Add your instructor as a **Collaborator** on GitHub if they want code access too.

## Step 3: Deploy on Vercel (2 Minutes)
1. Go to [vercel.com](https://vercel.com) → **Add New Project** → Import your GitHub repository.
2. In **Environment Variables**, add these 5 keys:
   - `GEMINI_API_KEY` = Your Google AI Studio Gemini API Key
   - `NEXT_PUBLIC_SUPABASE_URL` = `https://qpbkfmlqzriqzorcnhno.supabase.co`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` = From Supabase → Project Settings → API (`anon` / publishable key)
   - `SUPABASE_SERVICE_ROLE_KEY` = From Supabase → Project Settings → API (`service_role` secret key)
   - `ADMIN_EMAIL` = Your instructor's email address (e.g., `sir@university.edu`)
3. Click **Deploy**!

## Step 4: Make Your Instructor Admin
- **Automatic Method 1:** The **very first account** created on `/login` automatically becomes `admin`!
- **Automatic Method 2:** Any account that signs up with the email in `ADMIN_EMAIL` automatically becomes `admin`!
- **Manual SQL Method:** Anytime in Supabase SQL Editor, run:
  ```sql
  UPDATE public.profiles SET role = 'admin' WHERE email = 'sir@university.edu';
  ```
- Give your instructor the live Vercel URL + their Admin login — they will see the **🛡️ Admin Dashboard** button in the top navbar!
