
import requests


def analyze_github(username):

    url = f"https://api.github.com/users/{username}/repos"

    headers = {
        "Accept": "application/vnd.github+json"
    }

    response = requests.get(
        url,
        headers=headers,
        params={
            "per_page": 100,
            "sort": "updated"
        },
        timeout=15
    )

    if response.status_code == 404:
        raise ValueError("GitHub user not found")

    response.raise_for_status()

    repos = response.json()

    languages = set()
    projects = []

    for repo in repos:

        if repo.get("fork"):
            continue

        language = repo.get("language")

        if language:
            languages.add(language)

        projects.append({
            "name": repo["name"],
            "language": language,
            "description": repo.get("description"),
            "url": repo["html_url"],
            "stars": repo["stargazers_count"]
        })

    return {
        "username": username,
        "public_repositories": len(projects),
        "languages": sorted(languages),
        "projects": projects[:10],
        "note": "Public repository information is not proof of professional ability."
    }
