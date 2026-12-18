
from job_parser import normalize_skill
from urllib.parse import quote_plus

LEARNING_RESOURCES = {
    "python": [
        {"title": "Python Official Tutorial", "url": "https://docs.python.org/3/tutorial/", "description": "Learn syntax, functions, classes, modules, and hands-on exercises."},
        {"title": "Automate the Boring Stuff", "url": "https://automatetheboringstuff.com/", "description": "Practice Python with practical automation projects."}
    ],
    "sql": [
        {"title": "SQLBolt", "url": "https://sqlbolt.com/", "description": "Learn and practice queries, joins, filtering, and aggregation."},
        {"title": "Mode SQL Tutorial", "url": "https://mode.com/sql-tutorial/", "description": "Study SQL concepts with real-world examples and exercises."}
    ],
    "machine learning": [
        {"title": "Kaggle Intro to Machine Learning", "url": "https://www.kaggle.com/learn/intro-to-machine-learning", "description": "Practice model training, validation, and machine learning basics."},
        {"title": "Machine Learning Roadmap", "url": "https://roadmap.sh/machine-learning", "description": "Follow a complete beginner-to-advanced learning path."}
    ],
    "react": [
        {"title": "React Learn", "url": "https://react.dev/learn", "description": "Learn components, props, state, hooks, and interactive interfaces."},
        {"title": "freeCodeCamp React", "url": "https://www.freecodecamp.org/learn/front-end-development-libraries/", "description": "Build React projects and practice core concepts."}
    ],
    "javascript": [
        {"title": "JavaScript.info", "url": "https://javascript.info/", "description": "Study JavaScript fundamentals, DOM, asynchronous code, and exercises."},
        {"title": "MDN JavaScript Guide", "url": "https://developer.mozilla.org/en-US/docs/Learn_web_development/Core/Scripting", "description": "Learn browser JavaScript through structured examples and practice."}
    ],
    "fastapi": [
        {"title": "FastAPI Tutorial", "url": "https://fastapi.tiangolo.com/tutorial/", "description": "Learn routes, validation, dependencies, authentication, and testing."},
        {"title": "freeCodeCamp FastAPI", "url": "https://www.freecodecamp.org/news/how-to-use-fastapi-for-production/", "description": "Build practical FastAPI projects and APIs."}
    ],
    "git": [
        {"title": "Pro Git", "url": "https://git-scm.com/book/en/v2", "description": "Learn commits, branches, merging, workflows, and history."},
        {"title": "GitHub Skills", "url": "https://github.com/skills", "description": "Practice version control and collaboration with guided repositories."}
    ],
    "docker": [
        {"title": "Docker Get Started", "url": "https://docs.docker.com/get-started/", "description": "Learn images, containers, Dockerfiles, volumes, and deployments."},
        {"title": "Docker Roadmap", "url": "https://roadmap.sh/docker", "description": "Follow Docker concepts and hands-on skills from beginner to advanced."}
    ],
    "aws": [
        {"title": "AWS Skill Builder", "url": "https://skillbuilder.aws/", "description": "Learn cloud concepts, core services, architecture, security, and labs."},
        {"title": "AWS Roadmap", "url": "https://roadmap.sh/aws", "description": "Follow a complete AWS learning path with projects and resources."}
    ],
    "html": [
        {"title": "MDN HTML Guide", "url": "https://developer.mozilla.org/en-US/docs/Learn_web_development/Core/Structuring_content", "description": "Learn semantic HTML, forms, images, accessibility, and document structure."},
        {"title": "freeCodeCamp Responsive Web Design", "url": "https://www.freecodecamp.org/learn/2022/responsive-web-design/", "description": "Practice HTML and responsive design through guided projects."}
    ],
    "css": [
        {"title": "MDN CSS Guide", "url": "https://developer.mozilla.org/en-US/docs/Learn_web_development/Core/Styling_basics", "description": "Learn selectors, layout, flexbox, grid, and responsive styling."},
        {"title": "freeCodeCamp Responsive Web Design", "url": "https://www.freecodecamp.org/learn/2022/responsive-web-design/", "description": "Build CSS layouts and responsive projects step by step."}
    ],
    "java": [
        {"title": "Java Tutorial", "url": "https://dev.java/learn/", "description": "Learn classes, objects, collections, exceptions, and Java APIs."},
        {"title": "MOOC.fi Java Programming", "url": "https://java-programming.mooc.fi/", "description": "Complete beginner-to-advanced Java programming exercises."}
    ]
}


def recommend_learning(missing_skills):
    recommendations = []

    for skill in missing_skills:
        normalized = normalize_skill(skill)
        display_name = skill.strip().title()
        encoded_skill = quote_plus(display_name)
        study_resource = {
            "study_topics": [
                f"Beginner: Learn the core {display_name} terms, setup, syntax, and basic concepts.",
                f"Intermediate: Practice common {display_name} patterns, debugging, integrations, and hands-on examples.",
                f"Job-ready: Study real-world {display_name} architecture, testing, performance, and deployment.",
            ],
            "practice_task": f"Build a small {display_name} project that solves one real-world problem, includes tests, and demonstrates the core concepts.",
            "video_url": f"https://www.youtube.com/results?search_query={encoded_skill}+full+course+tutorial+in+english+tamil",
            "reading_url": "https://roadmap.sh/",
        }

        resources = LEARNING_RESOURCES.get(normalized)
        if not resources:
            resources = [{
                "title": f"{display_name} Learning Roadmap",
                "url": "https://roadmap.sh/",
                "description": f"Explore focused concepts, hands-on examples, and guided practice for {display_name}.",
                **study_resource,
            }]
        else:
            resources = [
                {
                    **resource,
                    "video_url": resource.get("video_url") or study_resource["video_url"],
                    "reading_url": resource.get("url") or study_resource["reading_url"],
                    "study_topics": resource.get("study_topics") or study_resource["study_topics"],
                    "practice_task": resource.get("practice_task") or study_resource["practice_task"],
                }
                for resource in resources
            ]

        recommendations.append({
            "skill": normalized,
            "resources": resources
        })

    return recommendations
