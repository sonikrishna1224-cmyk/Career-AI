import io

import pytest
from docx import Document
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from backend.app.db import Base, get_db
from backend.app.main import app


@pytest.fixture
def client():
    test_engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    TestingSession = sessionmaker(bind=test_engine, autoflush=False, expire_on_commit=False)
    Base.metadata.create_all(bind=test_engine)

    def override_get_db():
        db = TestingSession()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    test_client = TestClient(app)
    yield test_client
    app.dependency_overrides.clear()
    Base.metadata.drop_all(bind=test_engine)
    test_engine.dispose()


def register(client: TestClient, email="student@example.com"):
    response = client.post(
        "/auth/register",
        json={"email": email, "password": "StrongPassword!123", "full_name": "Ari Student"},
    )
    assert response.status_code == 201
    client.headers.update({"Authorization": f"Bearer {response.json()['access_token']}"})
    return response.json()["access_token"]


def test_auth_accepts_frontend_request_formats(client: TestClient):
    registration = client.post(
        "/auth/register",
        json={"email": "student@example.com", "password": "StrongPassword!123", "full_name": "Ari Student"},
    )
    assert registration.status_code == 201

    form_login = client.post(
        "/auth/login",
        data={"username": "student@example.com", "password": "StrongPassword!123"},
    )
    json_login = client.post(
        "/auth/login",
        json={"email": "student@example.com", "password": "StrongPassword!123"},
    )

    assert form_login.status_code == 200
    assert json_login.status_code == 200
    assert form_login.json()["access_token"]
    assert json_login.json()["access_token"]


def sample_docx():
    document = Document()
    for line in [
        "Ari Student",
        "ari@example.com | +1 202 555 0198",
        "Summary",
        "Software engineering student interested in backend systems and product quality.",
        "Education",
        "BSc Computer Science, North College, 2026",
        "Skills",
        "Python, React, SQL, Git, REST API, communication",
        "Projects",
        "Built a course planner with Python and React for student teams.",
        "Experience",
        "Software intern: implemented API tests and improved query handling.",
    ]:
        document.add_paragraph(line)
    stream = io.BytesIO()
    document.save(stream)
    stream.seek(0)
    return stream


def test_student_workflow_uses_real_inputs_and_saves_progress(client: TestClient):
    assert client.get("/profile").status_code == 401
    register(client)
    assert client.get("/profile").json()["full_name"] == "Ari Student"
    login_response = client.post(
        "/auth/login",
        data={"username": "student@example.com", "password": "StrongPassword!123"},
    )
    assert login_response.status_code == 200
    client.headers.update({"Authorization": f"Bearer {login_response.json()['access_token']}"})

    uploaded = client.post(
        "/resumes/upload",
        files={"file": ("student.docx", sample_docx(), "application/vnd.openxmlformats-officedocument.wordprocessingml.document")},
    )
    assert uploaded.status_code == 201
    resume = uploaded.json()
    assert resume["score"] == 100
    assert {"Python", "React", "SQL"}.issubset(set(resume["skills"]))
    assert client.get("/resumes/latest").json()["id"] == resume["id"]

    report = client.get(f"/resumes/{resume['id']}/report")
    assert report.status_code == 200
    assert "structural coverage only" in report.text

    job = client.post(
        "/jobs/match",
        json={
            "title": "Backend Intern",
            "description": "We need an intern who can build APIs with Python, PostgreSQL, Docker, SQL, and Git. Write tests and collaborate with product teams.",
        },
    )
    assert job.status_code == 201
    assert job.json()["similarity_percent"] > 0
    assert "Python" in job.json()["matched_skills"]
    assert "Docker" in job.json()["missing_skills"]

    gaps = client.get("/skills/gaps?target_role=Backend%20Developer")
    assert gaps.status_code == 200
    assert gaps.json()["completion_percent"] > 0

    roadmap = client.post("/roadmaps", json={"duration_days": 30})
    assert roadmap.status_code == 201
    assert len(roadmap.json()["tasks"]) == 30
    task = roadmap.json()["tasks"][0]
    assert client.patch(f"/roadmaps/tasks/{task['id']}", json={"completed": True}).json()["completed"] is True
    assert client.get("/roadmaps/latest").json()["completed_count"] == 1

    interview = client.post(
        "/interviews",
        json={"target_role": "Backend Engineer", "category": "technical"},
    )
    assert interview.status_code == 201
    answer = client.post(
        f"/interviews/{interview.json()['id']}/answers",
        json={
            "question_index": 0,
            "answer": "In my Python project I built a course planner API, tested edge cases, measured the query response, and improved the result for student users.",
        },
    )
    assert answer.status_code == 200
    assert answer.json()["scores"]["out_of"] == 15
    assert "does not assess factual or technical correctness" in answer.json()["methodology"]

    dashboard = client.get("/dashboard").json()
    assert dashboard["metrics"]["resume_score"] == 100
    assert dashboard["metrics"]["job_match_percent"] > 0
    assert dashboard["metrics"]["roadmap_progress_percent"] == 3


def test_user_cannot_access_another_users_resume(client: TestClient):
    register(client)
    uploaded = client.post(
        "/resumes/upload",
        files={"file": ("student.docx", sample_docx(), "application/vnd.openxmlformats-officedocument.wordprocessingml.document")},
    )
    resume_id = uploaded.json()["id"]
    register(client, "another@example.com")
    response = client.get(f"/resumes/{resume_id}/report")
    assert response.status_code == 404


def test_dashboard_has_no_generated_scores_without_user_data(client: TestClient):
    register(client)
    dashboard = client.get("/dashboard").json()
    assert dashboard["metrics"] == {
        "resume_score": None,
        "job_match_percent": None,
        "skill_coverage_percent": None,
        "interview_score_out_of_15": None,
        "roadmap_progress_percent": None,
    }
    gaps = client.get("/skills/gaps").json()
    assert gaps["has_resume"] is False
    assert gaps["completion_percent"] is None
