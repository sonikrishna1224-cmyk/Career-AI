export type Profile = {
  email: string;
  full_name: string;
  college: string;
  target_role: string;
  graduation_year: number | null;
};

export type ResumeAnalysis = {
  id: number;
  filename: string;
  score: number;
  skills: string[];
  sections: string[];
  suggestions: string[];
  methodology: string;
};

export type DashboardData = {
  student_name: string;
  target_role: string;
  metrics: {
    resume_score: number | null;
    job_match_percent: number | null;
    skill_coverage_percent: number | null;
    interview_score_out_of_15: number | null;
    roadmap_progress_percent: number | null;
  };
  recommendations: { title: string; detail: string }[];
};

export type SkillGap = {
  name: string;
  category: string;
  status: string;
  proficiency: string;
};

export type SkillGapResult = {
  target_role: string;
  has_resume: boolean;
  requirements: SkillGap[];
  matched_skills: string[];
  missing_skills: string[];
  completion_percent: number | null;
  methodology: string;
};

export type RoadmapTask = {
  id: number;
  day_number: number;
  category: string;
  title: string;
  description: string;
  resource_url: string;
  completed: boolean;
};

export type Roadmap = {
  id: number;
  target_role: string;
  duration_days: number;
  completed_count: number;
  progress_percent: number;
  tasks: RoadmapTask[];
};

export type InterviewQuestion = {
  category: string;
  question: string;
  feedback: string[] | null;
  scores: { clarity: number; relevance: number; evidence: number; out_of: number } | null;
};

export type Interview = {
  id: number;
  target_role: string;
  category: string;
  questions: InterviewQuestion[];
  methodology: string;
};

export type JobMatch = {
  id: number;
  title: string;
  similarity_percent: number;
  matched_skills: string[];
  missing_skills: string[];
  methodology: string;
};
