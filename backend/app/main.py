import io
import os
import re
from contextlib import asynccontextmanager
from pathlib import Path
from zipfile import BadZipFile

import fitz
from docx import Document
from docx.opc.exceptions import PackageNotFoundError
from fastapi import Depends, FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import PlainTextResponse
from fastapi.security import OAuth2PasswordRequestForm
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity
from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from .auth import create_access_token, current_user, hash_password, verify_password
from .db import Base, engine, get_db
from .models import (
    ExtractedSkill,
    InterviewFeedback,
    JobDescription,
    JobMatch,
    LearningRoadmap,
    MockInterview,
    Resume,
    RoadmapTask,
    StudentProfile,
    User,
)
from .schemas import (
    InterviewAnswerRequest,
    InterviewRequest,
    JobMatchRequest,
    ProfileUpdate,
    RegisterRequest,
    RoadmapRequest,
    TaskCompletionRequest,
    TokenResponse,
)


@asynccontextmanager
async def lifespan(_: FastAPI):
    Base.metadata.create_all(bind=engine)
    yield


app = FastAPI(
    title="CareerAI API",
    description="Resume-grounded placement preparation APIs with transparent scoring methods.",
    version="1.0.0",
    lifespan=lifespan,
)
origins = os.getenv("FRONTEND_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173").split(",")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[origin.strip() for origin in origins if origin.strip()],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["Authorization", "Content-Type"],
)


SKILLS = [
    "Python", "Java", "JavaScript", "TypeScript", "React", "Node.js", "FastAPI",
    "Django", "Flask", "SQL", "PostgreSQL", "MongoDB", "AWS", "Docker",
    "Kubernetes", "Git", "REST API", "HTML", "CSS", "Tailwind CSS",
    "scikit-learn", "TensorFlow", "PyTorch", "NLP", "machine learning",
    "data structures", "algorithms", "communication", "leadership",
    "problem solving", "statistics", "Excel", "Power BI", "Tableau", "Figma",
]
SOFT_SKILLS = {"communication", "leadership", "problem solving"}
ROLE_SKILLS = {
    "software engineer": ["Python", "Java", "data structures", "algorithms", "Git", "SQL"],
    "frontend developer": ["JavaScript", "TypeScript", "React", "HTML", "CSS", "Git"],
    "backend developer": ["Python", "FastAPI", "REST API", "PostgreSQL", "Docker", "Git"],
    "data scientist": ["Python", "SQL", "machine learning", "scikit-learn", "statistics", "communication"],
    "machine learning engineer": ["Python", "machine learning", "scikit-learn", "TensorFlow", "Docker", "SQL"],
    "product manager": ["communication", "leadership", "SQL", "problem solving", "Figma", "Excel"],
}
SECTION_RULES = {
    "Contact details": re.compile(r"[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}|(?:\+?\d[\d\s().-]{7,}\d)"),
    "Summary": re.compile(r"(?im)^\s*(professional\s+)?(summary|profile|objective)\s*:?\s*$"),
    "Education": re.compile(r"(?im)^\s*(education|academic background)\s*:?\s*$"),
    "Skills": re.compile(r"(?im)^\s*(technical\s+)?skills\s*:?\s*$"),
    "Projects": re.compile(r"(?im)^\s*(projects|personal projects)\s*:?\s*$"),
    "Experience": re.compile(r"(?im)^\s*(work\s+)?(experience|employment|internships?)\s*:?\s*$"),
}
SECTION_ADVICE = {
    "Contact details": "Add a professional email address and phone number near the top.",
    "Summary": "Add a concise 2-3 line summary tailored to your target role.",
    "Education": "List your degree, college, graduation year, and relevant coursework.",
    "Skills": "Group relevant technical and soft skills; keep every listed skill truthful.",
    "Projects": "Describe 2-3 projects with your contribution, tools, and measurable outcomes.",
    "Experience": "Add internships, work, volunteering, or leadership experience with clear outcomes.",
}
SECTION_TIPS = {
    "Contact details": "Check that your professional email and phone number are current and easy to find.",
    "Summary": "Tailor your summary to the target role and support claims with specific strengths.",
    "Education": "Include degree, institution, graduation year, and relevant coursework or honors.",
    "Skills": "Prioritize role-relevant skills and be ready to discuss a real example for each.",
    "Projects": "State your contribution, tools used, and a measurable result for each project.",
    "Experience": "Lead with action verbs and describe your contribution and outcomes.",
}
RESOURCE_URLS = {
    "DSA": "https://leetcode.com/problemset/",
    "Programming": "https://docs.python.org/3/tutorial/",
    "Aptitude": "https://www.indiabix.com/",
    "Communication": "https://owl.purdue.edu/",
    "Technical": "https://developer.mozilla.org/",
}
STOP_WORDS = {
    "about", "after", "also", "and", "are", "because", "been", "being", "can",
    "could", "describe", "does", "during", "explain", "for", "from", "have",
    "how", "into", "its", "more", "most", "that", "the", "their", "them",
    "then", "there", "these", "this", "through", "used", "using", "what",
    "when", "where", "which", "while", "with", "would", "your",
}


def extract_skills(text: str) -> list[str]:
    found = []
    for skill in SKILLS:
        pattern = r"(?<![A-Za-z0-9])" + re.escape(skill) + r"(?![A-Za-z0-9])"
        if re.search(pattern, text, re.IGNORECASE):
            found.append(skill)
    return found


def role_requirements(role: str) -> list[str]:
    role_key = role.strip().lower()
    for known_role, skills in ROLE_SKILLS.items():
        if known_role in role_key or role_key in known_role:
            return skills
    return ROLE_SKILLS["software engineer"]


def skill_gap_result(resume: Resume | None, role: str) -> dict:
    present = {skill.lower() for skill in (resume.extracted_skills if resume else [])}
    requirements = role_requirements(role)
    matched = [skill for skill in requirements if skill.lower() in present]
    missing = [skill for skill in requirements if skill.lower() not in present]
    return {
        "target_role": role,
        "has_resume": resume is not None,
        "requirements": [
            {
                "name": skill,
                "category": "Soft skill" if skill.lower() in SOFT_SKILLS else "Technical",
                "status": (
                    "Mentioned in resume" if skill in matched else
                    "Not found in resume" if resume is not None else
                    "Resume not analyzed"
                ),
                "proficiency": "Not inferred from keyword presence",
            }
            for skill in requirements
        ],
        "matched_skills": matched,
        "missing_skills": missing,
        "completion_percent": (
            round(len(matched) / len(requirements) * 100)
            if resume is not None and requirements
            else None
        ),
        "methodology": "Role requirements are a transparent built-in checklist. Presence means a keyword was found, not that proficiency was verified.",
    }


def get_latest_resume(db: Session, user_id: int) -> Resume | None:
    return db.scalar(
        select(Resume).where(Resume.user_id == user_id).order_by(desc(Resume.created_at), desc(Resume.id)).limit(1)
    )


def resume_payload(resume: Resume) -> dict:
    return {
        "id": resume.id,
        "filename": resume.filename,
        "score": resume.score,
        "skills": resume.extracted_skills,
        "sections": resume.sections,
        "suggestions": resume.suggestions,
        "created_at": resume.created_at,
        "methodology": "One point is awarded for each detected section (contact, summary, education, skills, projects, experience); score = detected sections / 6 × 100. This checks structure only, not writing quality.",
    }


def owned_or_404(db: Session, model, item_id: int, user_id: int, detail: str):
    item = db.get(model, item_id)
    if item is None or getattr(item, "user_id", None) != user_id:
        raise HTTPException(status_code=404, detail=detail)
    return item


@app.get("/health")
def health():
    return {"status": "ok"}


@app.post("/auth/register", response_model=TokenResponse, status_code=201)
def register(payload: RegisterRequest, db: Session = Depends(get_db)):
    email = str(payload.email).lower()
    full_name = payload.full_name.strip()
    if not full_name:
        raise HTTPException(status_code=422, detail="Full name cannot be blank.")
    if len(payload.password.encode("utf-8")) > 72:
        raise HTTPException(status_code=422, detail="Password must be at most 72 UTF-8 bytes.")
    if db.scalar(select(User).where(User.email == email)):
        raise HTTPException(status_code=409, detail="An account with this email already exists.")
    user = User(email=email, password_hash=hash_password(payload.password))
    db.add(user)
    db.flush()
    db.add(StudentProfile(user_id=user.id, full_name=full_name))
    db.commit()
    return {"access_token": create_access_token(user.id)}


from fastapi import Request

@app.post("/auth/login", response_model=TokenResponse)
async def login(
    request: Request,
    db: Session = Depends(get_db),
):
    content_type = request.headers.get("content-type", "")
    if "application/json" in content_type:
        data = await request.json()
    else:
        form = await request.form()
        data = dict(form)
    email = str(data.get("email") or data.get("username") or "").strip().lower()
    password = str(data.get("password") or "")
    if not email or not password:
        raise HTTPException(status_code=422, detail="Email and password are required")
    if len(password.encode("utf-8")) > 72:
        raise HTTPException(status_code=401, detail="Email or password is incorrect")
    user = db.scalar(select(User).where(User.email == email))
    if user is None or not verify_password(password, user.password_hash):
        raise HTTPException(status_code=401, detail="Email or password is incorrect")
    return {"access_token": create_access_token(user.id)}
    


@app.get("/profile")
def get_profile(user: User = Depends(current_user), db: Session = Depends(get_db)):
    profile = db.scalar(select(StudentProfile).where(StudentProfile.user_id == user.id))
    if profile is None:
        raise HTTPException(status_code=404, detail="Student profile not found.")
    return {
        "email": user.email,
        "full_name": profile.full_name,
        "college": profile.college,
        "target_role": profile.target_role,
        "graduation_year": profile.graduation_year,
    }


@app.put("/profile")
def update_profile(payload: ProfileUpdate, user: User = Depends(current_user), db: Session = Depends(get_db)):
    profile = db.scalar(select(StudentProfile).where(StudentProfile.user_id == user.id))
    if profile is None:
        raise HTTPException(status_code=404, detail="Student profile not found.")
    full_name = payload.full_name.strip()
    target_role = payload.target_role.strip()
    if not full_name or not target_role:
        raise HTTPException(status_code=422, detail="Name and target role cannot be blank.")
    profile.full_name = full_name
    profile.college = payload.college.strip()
    profile.target_role = target_role
    profile.graduation_year = payload.graduation_year
    db.commit()
    return get_profile(user, db)


@app.post("/resumes/upload", status_code=201)
async def upload_resume(
    file: UploadFile = File(...),
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    filename = Path(file.filename or "resume").name
    extension = Path(filename).suffix.lower()
    if extension not in {".pdf", ".docx"}:
        raise HTTPException(status_code=415, detail="Upload a PDF or DOCX resume.")
    data = await file.read(8 * 1024 * 1024 + 1)
    if len(data) > 8 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="Resume must be 8 MB or smaller.")
    if not data:
        raise HTTPException(status_code=400, detail="The uploaded file is empty.")
    try:
        if extension == ".pdf":
            document = fitz.open(stream=data, filetype="pdf")
            if document.page_count > 100:
                document.close()
                raise HTTPException(status_code=413, detail="Resume must contain 100 pages or fewer.")
            text = "\n".join(page.get_text() for page in document)
            document.close()
        else:
            document = Document(io.BytesIO(data))
            paragraphs = [paragraph.text for paragraph in document.paragraphs]
            table_cells = [
                cell.text
                for table in document.tables
                for row in table.rows
                for cell in row.cells
            ]
            text = "\n".join(paragraphs + table_cells)
    except (fitz.FileDataError, ValueError, OSError, BadZipFile, PackageNotFoundError) as exc:
        raise HTTPException(status_code=400, detail="The file could not be read. Check that it is a valid PDF or DOCX.") from exc
    text = text.strip()
    if len(text) < 40:
        raise HTTPException(
            status_code=422,
            detail="Not enough selectable text was found. Scanned PDFs need OCR before they can be analyzed.",
        )
    skills = extract_skills(text)
    section_names = [name for name, pattern in SECTION_RULES.items() if pattern.search(text)]
    resume = Resume(
        user_id=user.id,
        filename=filename[:255],
        extracted_text=text[:100000],
        sections=section_names,
        score=round(len(section_names) / len(SECTION_RULES) * 100),
        suggestions=[
            f"{name}: {SECTION_TIPS[name] if name in section_names else SECTION_ADVICE[name]}"
            for name in SECTION_RULES
        ],
    )
    db.add(resume)
    db.flush()
    db.add_all(
        ExtractedSkill(
            resume_id=resume.id,
            name=skill,
            category="Soft skill" if skill.lower() in SOFT_SKILLS else "Technical",
        )
        for skill in skills
    )
    db.commit()
    db.refresh(resume)
    return resume_payload(resume)


@app.get("/resumes/latest")
def latest_resume(user: User = Depends(current_user), db: Session = Depends(get_db)):
    resume = get_latest_resume(db, user.id)
    if resume is None:
        raise HTTPException(status_code=404, detail="Upload a resume to see your analysis.")
    return resume_payload(resume)


@app.get("/resumes/{resume_id}/report")
def download_resume_report(resume_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)):
    resume = owned_or_404(db, Resume, resume_id, user.id, "Resume not found.")
    sections = "\n".join(f"- {section}" for section in resume.sections) or "- None detected"
    suggestions = "\n".join(f"- {suggestion}" for suggestion in resume.suggestions) or "- No missing structural sections detected."
    skills = ", ".join(resume.extracted_skills) or "No supported skills were detected."
    report = (
        "CareerAI Resume Structure Report\n"
        f"File: {resume.filename}\n"
        f"Structure score: {resume.score}/100\n\n"
        "Detected sections:\n"
        f"{sections}\n\n"
        "Detected skill keywords:\n"
        f"{skills}\n\n"
        "Suggestions:\n"
        f"{suggestions}\n\n"
        "Scoring note: this score represents structural coverage only (detected sections / six). It does not judge writing quality, "
        "truthfulness, seniority, or likelihood of getting hired. Skill keywords are not proof of proficiency.\n"
    )
    return PlainTextResponse(
        report,
        headers={"Content-Disposition": f'attachment; filename="careerai-resume-report-{resume.id}.txt"'},
    )


@app.post("/jobs/match", status_code=201)
def match_job(payload: JobMatchRequest, user: User = Depends(current_user), db: Session = Depends(get_db)):
    resume = get_latest_resume(db, user.id)
    if resume is None:
        raise HTTPException(status_code=409, detail="Upload a resume before matching a job description.")
    description = payload.description.strip()
    title = payload.title.strip()
    if not title:
        raise HTTPException(status_code=422, detail="Job title cannot be blank.")
    if len(description) < 50:
        raise HTTPException(status_code=422, detail="Add at least 50 characters of job requirements.")
    try:
        matrix = TfidfVectorizer(stop_words="english", ngram_range=(1, 2)).fit_transform(
            [resume.extracted_text, description]
        )
    except ValueError as exc:
        raise HTTPException(
            status_code=422,
            detail="Could not compare this text. Add readable words to both your resume and the job description.",
        ) from exc
    similarity = round(float(cosine_similarity(matrix[0:1], matrix[1:2])[0][0]) * 100, 1)
    job_skills = extract_skills(description)
    resume_skills = {skill.lower() for skill in resume.extracted_skills}
    matched = [skill for skill in job_skills if skill.lower() in resume_skills]
    missing = [skill for skill in job_skills if skill.lower() not in resume_skills]
    job = JobDescription(user_id=user.id, title=title, description=description)
    db.add(job)
    db.flush()
    match = JobMatch(
        user_id=user.id,
        resume_id=resume.id,
        job_description_id=job.id,
        similarity_percent=similarity,
        matched_skills=matched,
        missing_skills=missing,
    )
    db.add(match)
    db.commit()
    db.refresh(match)
    return {
        "id": match.id,
        "title": job.title,
        "similarity_percent": similarity,
        "matched_skills": matched,
        "missing_skills": missing,
        "methodology": "TF-IDF unigram/bigram cosine similarity on extracted resume text and the supplied job description. Skill lists use exact supported keyword matches. This is a text-overlap signal, not a hiring probability or a measure of skill proficiency.",
    }


@app.get("/skills/gaps")
def get_skill_gaps(
    target_role: str | None = None,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    profile = db.scalar(select(StudentProfile).where(StudentProfile.user_id == user.id))
    role = (target_role or (profile.target_role if profile else "Software Engineer")).strip()
    return skill_gap_result(get_latest_resume(db, user.id), role)


@app.post("/roadmaps", status_code=201)
def create_roadmap(
    payload: RoadmapRequest,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    role = (payload.target_role or "").strip() or "Software Engineer"
    profile = db.scalar(select(StudentProfile).where(StudentProfile.user_id == user.id))
    if payload.target_role is None and profile:
        role = profile.target_role
    resume = get_latest_resume(db, user.id)
    gaps = skill_gap_result(resume, role)
    has_missing_skills = bool(gaps["missing_skills"])
    has_resume = gaps["has_resume"]
    focus_skills = gaps["missing_skills"] or role_requirements(role)
    categories = ["DSA", "Programming", "Aptitude", "Communication", "Technical"]
    roadmap = LearningRoadmap(user_id=user.id, target_role=role, duration_days=payload.duration_days)
    db.add(roadmap)
    db.flush()
    tasks = []
    for day in range(1, payload.duration_days + 1):
        category = categories[(day - 1) % len(categories)]
        if category == "Technical":
            skill = focus_skills[((day - 1) // len(categories)) % len(focus_skills)]
            title = f"Practice {skill} for {role}"
            description = (
                f"Study one core {skill} concept, then write a short example or solve a small exercise. No resume has been uploaded, so the role checklist cannot confirm this skill yet."
                if not has_resume
                else f"Study one core {skill} concept, then write a short example or solve a small exercise. Your resume does not yet list this role requirement."
                if has_missing_skills
                else f"Deepen your {skill} knowledge with one advanced concept, then write a short example or solve a small exercise."
            )
        elif category == "DSA":
            title = "Solve one data-structures problem"
            description = "Attempt one array, string, stack, queue, tree, or graph problem. Write down the approach and complexity."
        elif category == "Programming":
            title = f"Build a small {role} coding exercise"
            description = "Implement a focused exercise in your preferred language, test edge cases, and save the result in version control."
        elif category == "Aptitude":
            title = "Practice quantitative and logical aptitude"
            description = "Complete a timed set of 10 questions, then review each mistake and its underlying concept."
        else:
            title = "Practice a structured communication answer"
            description = "Answer one behavioral or technical prompt using Situation, Task, Action, and Result; keep it under two minutes."
        tasks.append(
            RoadmapTask(
                roadmap_id=roadmap.id,
                day_number=day,
                category=category,
                title=title,
                description=description,
                resource_url=RESOURCE_URLS[category],
            )
        )
    db.add_all(tasks)
    db.commit()
    db.refresh(roadmap)
    return roadmap_payload(roadmap, tasks)


def roadmap_payload(roadmap: LearningRoadmap, tasks: list[RoadmapTask] | None = None) -> dict:
    if tasks is None:
        tasks = []
    completed = sum(1 for task in tasks if task.completed)
    return {
        "id": roadmap.id,
        "target_role": roadmap.target_role,
        "duration_days": roadmap.duration_days,
        "completed_count": completed,
        "progress_percent": round(completed / len(tasks) * 100) if tasks else 0,
        "tasks": [
            {
                "id": task.id,
                "day_number": task.day_number,
                "category": task.category,
                "title": task.title,
                "description": task.description,
                "resource_url": task.resource_url,
                "completed": task.completed,
            }
            for task in tasks
        ],
    }


@app.get("/roadmaps/latest")
def latest_roadmap(user: User = Depends(current_user), db: Session = Depends(get_db)):
    roadmap = db.scalar(
        select(LearningRoadmap)
        .where(LearningRoadmap.user_id == user.id)
        .order_by(desc(LearningRoadmap.created_at), desc(LearningRoadmap.id))
        .limit(1)
    )
    if roadmap is None:
        raise HTTPException(status_code=404, detail="Create a learning roadmap to get started.")
    tasks = list(
        db.scalars(
            select(RoadmapTask).where(RoadmapTask.roadmap_id == roadmap.id).order_by(RoadmapTask.day_number)
        )
    )
    return roadmap_payload(roadmap, tasks)


@app.patch("/roadmaps/tasks/{task_id}")
def update_task(
    task_id: int,
    payload: TaskCompletionRequest,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    task = db.get(RoadmapTask, task_id)
    roadmap = db.get(LearningRoadmap, task.roadmap_id) if task else None
    if task is None or roadmap is None or roadmap.user_id != user.id:
        raise HTTPException(status_code=404, detail="Roadmap task not found.")
    task.completed = payload.completed
    db.commit()
    db.refresh(task)
    return {"id": task.id, "completed": task.completed}


@app.post("/interviews", status_code=201)
def create_interview(
    payload: InterviewRequest,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    target_role = payload.target_role.strip()
    if not target_role:
        raise HTTPException(status_code=422, detail="Target role cannot be blank.")
    resume = get_latest_resume(db, user.id)
    skills = resume.extracted_skills if resume else []
    questions = []
    if payload.category in {"technical", "mixed"}:
        focus = skills[:3] or role_requirements(payload.target_role)[:3]
        questions.extend(
            {"category": "Technical", "question": f"Describe a project or exercise where you used {skill}. What trade-offs did you consider?"}
            for skill in focus
        )
        questions.extend(
            [
                {"category": "Technical", "question": f"How would you design, test, and monitor a small system for a {target_role} team?"},
                {"category": "Technical", "question": "Choose a data-structures problem you know. Explain your approach, complexity, and edge cases."},
            ]
        )
    if payload.category in {"hr", "mixed"}:
        questions.extend(
            [
                {"category": "HR", "question": "Tell me about a difficult goal you achieved. What was your role and what changed because of your work?"},
                {"category": "HR", "question": f"Why are you interested in a {target_role} role, and what would you like to learn?"},
                {"category": "HR", "question": "Describe a time you received feedback. How did you respond and what did you do differently afterward?"},
            ]
        )
    interview = MockInterview(
        user_id=user.id,
        target_role=target_role,
        category=payload.category,
        questions=questions,
    )
    db.add(interview)
    db.commit()
    db.refresh(interview)
    return interview_payload(interview, [])


def interview_payload(interview: MockInterview, feedback: list[InterviewFeedback]) -> dict:
    feedback_by_index = {item.question_index: item for item in feedback}
    return {
        "id": interview.id,
        "target_role": interview.target_role,
        "category": interview.category,
        "questions": [
            {
                "category": question["category"],
                "question": question["question"],
                "feedback": feedback_by_index.get(index).feedback if index in feedback_by_index else None,
                "scores": (
                    {
                        "clarity": feedback_by_index[index].clarity_score,
                        "relevance": feedback_by_index[index].relevance_score,
                        "evidence": feedback_by_index[index].evidence_score,
                        "out_of": 15,
                    }
                    if index in feedback_by_index
                    else None
                ),
            }
            for index, question in enumerate(interview.questions)
        ],
        "methodology": "Answer feedback is a transparent heuristic using answer length, shared meaningful keywords, and concrete evidence markers. It cannot verify technical correctness, understand nuance, or replace a human interviewer.",
    }


@app.get("/interviews/{interview_id}")
def get_interview(interview_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)):
    interview = owned_or_404(db, MockInterview, interview_id, user.id, "Interview not found.")
    feedback = list(
        db.scalars(select(InterviewFeedback).where(InterviewFeedback.interview_id == interview.id))
    )
    return interview_payload(interview, feedback)


@app.post("/interviews/{interview_id}/answers")
def submit_answer(
    interview_id: int,
    payload: InterviewAnswerRequest,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    interview = owned_or_404(db, MockInterview, interview_id, user.id, "Interview not found.")
    if payload.question_index >= len(interview.questions):
        raise HTTPException(status_code=404, detail="Interview question not found.")
    question = interview.questions[payload.question_index]["question"]
    answer = payload.answer.strip()
    words = re.findall(r"[A-Za-z0-9+#.]+", answer.lower())
    word_count = len(words)
    if word_count < 15:
        clarity = 1
        clarity_note = "Add more detail; a complete answer usually needs a clear beginning, action, and result."
    elif word_count < 35:
        clarity = 3
        clarity_note = "Your answer has a useful start. Add a little more context and a specific outcome."
    elif word_count <= 180:
        clarity = 5
        clarity_note = "The answer length is in a clear, interview-friendly range."
    elif word_count <= 250:
        clarity = 3
        clarity_note = "Consider shortening the answer and leading with your main point."
    else:
        clarity = 2
        clarity_note = "The answer is long; focus on the context, your action, and the result."
    question_terms = {
        word for word in re.findall(r"[a-z0-9+#.]+", question.lower())
        if len(word) > 3 and word not in STOP_WORDS
    }
    answer_terms = set(words)
    overlap = len(question_terms & answer_terms)
    relevance = min(5, round(overlap / max(1, min(5, len(question_terms))) * 5))
    relevance_note = (
        "Your answer repeats relevant terms from the prompt; make sure it also addresses the whole question."
        if relevance >= 3
        else "Connect your example more directly to the key terms in the question."
    )
    evidence_markers = re.findall(
        r"\b(for example|because|result|increased|reduced|built|implemented|measured|improved|led|delivered)\b|%",
        answer,
        re.IGNORECASE,
    )
    evidence = min(5, 1 + len(evidence_markers))
    evidence_note = (
        "Concrete actions or outcomes were detected."
        if evidence >= 3
        else "Add a specific action, example, or measurable outcome where possible."
    )
    feedback_text = [
        f"Clarity ({clarity}/5): {clarity_note}",
        f"Relevance ({relevance}/5): {relevance_note}",
        f"Evidence ({evidence}/5): {evidence_note}",
        "Technical accuracy is not scored by this rule-based evaluator.",
    ]
    existing = db.scalar(
        select(InterviewFeedback).where(
            InterviewFeedback.interview_id == interview.id,
            InterviewFeedback.question_index == payload.question_index,
        )
    )
    if existing is None:
        existing = InterviewFeedback(interview_id=interview.id, question_index=payload.question_index, answer=answer)
        db.add(existing)
    existing.answer = answer
    existing.clarity_score = clarity
    existing.relevance_score = relevance
    existing.evidence_score = evidence
    existing.feedback = feedback_text
    db.commit()
    return {
        "question_index": payload.question_index,
        "scores": {"clarity": clarity, "relevance": relevance, "evidence": evidence, "total": clarity + relevance + evidence, "out_of": 15},
        "feedback": feedback_text,
        "methodology": "Rule-based rubric: clarity uses answer length, relevance uses shared meaningful words with the prompt, and evidence counts concrete action/outcome markers. It does not assess factual or technical correctness.",
    }


@app.get("/dashboard")
def dashboard(user: User = Depends(current_user), db: Session = Depends(get_db)):
    profile = db.scalar(select(StudentProfile).where(StudentProfile.user_id == user.id))
    resume = get_latest_resume(db, user.id)
    latest_match = db.scalar(
        select(JobMatch).where(JobMatch.user_id == user.id).order_by(desc(JobMatch.created_at), desc(JobMatch.id)).limit(1)
    )
    roadmap = db.scalar(
        select(LearningRoadmap)
        .where(LearningRoadmap.user_id == user.id)
        .order_by(desc(LearningRoadmap.created_at), desc(LearningRoadmap.id))
        .limit(1)
    )
    roadmap_tasks = (
        list(db.scalars(select(RoadmapTask).where(RoadmapTask.roadmap_id == roadmap.id)))
        if roadmap
        else []
    )
    feedback_rows = list(
        db.scalars(
            select(InterviewFeedback)
            .join(MockInterview, MockInterview.id == InterviewFeedback.interview_id)
            .where(MockInterview.user_id == user.id)
        )
    )
    latest_gap = skill_gap_result(resume, profile.target_role if profile else "Software Engineer")
    completed = sum(1 for task in roadmap_tasks if task.completed)
    recommendations = []
    if resume is None:
        recommendations.append({"title": "Upload your resume", "detail": "Resume analysis begins only after you upload a PDF or DOCX."})
    elif resume.suggestions:
        recommendations.append({"title": "Strengthen resume structure", "detail": resume.suggestions[0]})
    if resume is not None and latest_gap["missing_skills"]:
        recommendations.append({"title": "Build a role-aligned skill", "detail": f"Your resume does not mention {latest_gap['missing_skills'][0]} for {latest_gap['target_role']}."})
    if not latest_match:
        recommendations.append({"title": "Compare a job description", "detail": "Paste a real job description to calculate text similarity and skill overlap."})
    if not feedback_rows:
        recommendations.append({"title": "Practice an interview", "detail": "Start a mock interview to receive transparent rubric-based feedback."})
    if roadmap and completed < len(roadmap_tasks):
        recommendations.append({"title": "Continue your roadmap", "detail": f"{len(roadmap_tasks) - completed} planned tasks remain incomplete."})
    return {
        "student_name": profile.full_name if profile else "",
        "target_role": profile.target_role if profile else "Software Engineer",
        "metrics": {
            "resume_score": resume.score if resume else None,
            "job_match_percent": latest_match.similarity_percent if latest_match else None,
            "skill_coverage_percent": latest_gap["completion_percent"] if resume else None,
            "interview_score_out_of_15": (
                round(sum(row.clarity_score + row.relevance_score + row.evidence_score for row in feedback_rows) / len(feedback_rows), 1)
                if feedback_rows
                else None
            ),
            "roadmap_progress_percent": round(completed / len(roadmap_tasks) * 100) if roadmap_tasks else None,
        },
        "recommendations": recommendations,
        "methodology": {
            "resume_score": "Detected section count / 6; structural coverage only.",
            "job_match_percent": "TF-IDF cosine similarity of the latest resume and supplied job description.",
            "skill_coverage_percent": "Matched built-in role checklist items / checklist size.",
            "interview_score_out_of_15": "Mean clarity + relevance + evidence rubric points from submitted answers; technical correctness is not verified.",
            "roadmap_progress_percent": "Completed tasks / generated tasks.",
        },
    }
