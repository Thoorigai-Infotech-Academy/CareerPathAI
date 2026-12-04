
from job_parser import normalize_skill

LEARNING_RESOURCES = {
    "python": [
        "Python for Everybody - Coursera",
        "Automate the Boring Stuff with Python"
    ],
    "sql": [
        "SQLBolt - Interactive SQL Lessons",
        "Mode SQL Tutorial"
    ],
    "machine learning": [
        "Machine Learning Specialization - Andrew Ng",
        "Kaggle Learn: Machine Learning"
    ],
    "react": [
        "React Official Documentation",
        "freeCodeCamp React Course"
    ],
    "javascript": [
        "JavaScript.info",
        "freeCodeCamp JavaScript Algorithms"
    ],
    "fastapi": [
        "FastAPI Official Documentation",
        "freeCodeCamp FastAPI Tutorial"
    ],
    "git": [
        "Pro Git Book",
        "GitHub Skills"
    ],
    "docker": [
        "Docker Official Documentation",
        "Play with Docker"
    ],
    "aws": [
        "AWS Skill Builder",
        "AWS Cloud Practitioner Essentials"
    ],
    "html": [
        "MDN HTML Guide",
        "freeCodeCamp Responsive Web Design"
    ],
    "css": [
        "MDN CSS Guide",
        "freeCodeCamp Responsive Web Design"
    ],
    "java": [
        "Java Programming - MOOC.fi",
        "Oracle Java Tutorials"
    ]
}


def recommend_learning(missing_skills):
    recommendations = []

    for skill in missing_skills:
        normalized = normalize_skill(skill)

        resources = LEARNING_RESOURCES.get(
            normalized,
            ["Search official documentation and beginner tutorials"]
        )

        recommendations.append({
            "skill": normalized,
            "resources": resources
        })

    return recommendations
