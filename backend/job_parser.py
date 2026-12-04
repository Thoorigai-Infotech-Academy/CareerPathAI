
SKILL_ALIASES = {
    "py": "python",
    "python3": "python",
    "js": "javascript",
    "node": "node.js",
    "reactjs": "react",
    "react.js": "react",
    "ml": "machine learning",
    "ai": "artificial intelligence",
    "postgres": "postgresql",
    "mongo": "mongodb",
    "aws cloud": "aws",
    "gcp cloud": "gcp",
    "html5": "html",
    "css3": "css",
    "rest api": "rest apis",
    "restful api": "rest apis",
    "fast api": "fastapi",
    "sklearn": "scikit-learn",
    "tf": "tensorflow",
    "k8s": "kubernetes",
    "docker container": "docker",
}


def normalize_skill(skill):
    cleaned = str(skill).lower().strip()
    return SKILL_ALIASES.get(cleaned, cleaned)


def normalize_skill_list(skills):
    return sorted({
        normalize_skill(skill)
        for skill in skills
        if skill
    })
