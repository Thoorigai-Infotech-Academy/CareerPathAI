from fastapi.middleware.cors import CORSMiddleware
from fastapi import FastAPI
from sqlalchemy import inspect

from database import Base, engine
from routers import users
from routers import resumes
from routers import jobs
from routers import user_skills
from routers import job_matching
from routers import skill_gap
from routers import learning_recommendations
from routers import applications
from routers import resume_analysis
from routers import ai_resume
from routers import github
import models


# Automatically create database tables
Base.metadata.create_all(bind=engine)


app = FastAPI(
    title="CareerPath AI API",
    description="Backend API for CareerPath AI",
    version="1.0.0"
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173"
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.include_router(users.router)
app.include_router(resumes.router)
app.include_router(jobs.router)
app.include_router(user_skills.router)
app.include_router(job_matching.router)
app.include_router(skill_gap.router)
app.include_router(learning_recommendations.router)
app.include_router(applications.router)
app.include_router(resume_analysis.router)
app.include_router(ai_resume.router)
app.include_router(github.router)

@app.get("/")
def home():
    return {
        "message": "Welcome to CareerPath AI Backend!",
        "status": "Running successfully"
    }


@app.get("/health")
def health_check():
    return {
        "status": "healthy"
    }


@app.get("/db-status")
def database_status():
    inspector = inspect(engine)

    return {
        "database": "careerpath.db",
        "status": "connected",
        "tables": inspector.get_table_names()
    }
