from pydantic import BaseModel, EmailStr, Field


class RegisterRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=10, max_length=72)
    full_name: str = Field(min_length=1, max_length=120)


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"


class ProfileUpdate(BaseModel):
    full_name: str = Field(min_length=1, max_length=120)
    college: str = Field(default="", max_length=180)
    target_role: str = Field(default="Software Engineer", min_length=1, max_length=120)
    graduation_year: int | None = Field(default=None, ge=2000, le=2100)


class JobMatchRequest(BaseModel):
    title: str = Field(min_length=1, max_length=180)
    description: str = Field(min_length=50, max_length=30000)


class RoadmapRequest(BaseModel):
    duration_days: int = Field(ge=30, le=60)
    target_role: str | None = Field(default=None, max_length=120)


class InterviewRequest(BaseModel):
    target_role: str = Field(min_length=1, max_length=120)
    category: str = Field(pattern="^(technical|hr|mixed)$")


class InterviewAnswerRequest(BaseModel):
    question_index: int = Field(ge=0)
    answer: str = Field(min_length=10, max_length=12000)


class TaskCompletionRequest(BaseModel):
    completed: bool
