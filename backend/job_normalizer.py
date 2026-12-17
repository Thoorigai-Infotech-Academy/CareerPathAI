import re
from html.parser import HTMLParser
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from typing import Any, Sequence


def enrich_job_with_gemini(**kwargs):
    try:
        from career_ai import enrich_job_with_gemini as enrich
    except ImportError as error:
        raise RuntimeError("Gemini job enrichment is unavailable.") from error
    return enrich(**kwargs)

PLACEHOLDER_VALUES = {
    "",
    "not specified",
    "n/a",
    "na",
    "none",
    "null",
    "unknown",
    "-",
    "--",
}

KNOWN_JOB_SKILLS: tuple[tuple[str, str], ...] = (
    (r"\bpython\b", "Python"),
    (r"\bjava\b", "Java"),
    (r"\bjavascript\b|\bjs\b", "JavaScript"),
    (r"\btypescript\b|\bts\b", "TypeScript"),
    (r"\breact(?:\.js|js)?\b", "React"),
    (r"\bnext\.?js\b", "Next.js"),
    (r"\bvue(?:\.js)?\b", "Vue.js"),
    (r"\bangular\b", "Angular"),
    (r"\bnode(?:\.js|js)?\b", "Node.js"),
    (r"\bfast\s?api\b", "FastAPI"),
    (r"\bdjango\b", "Django"),
    (r"\bflask\b", "Flask"),
    (r"\bspring(?:\s+boot)?\b", "Spring Boot"),
    (r"\bsql\b", "SQL"),
    (r"\bpostgres(?:ql)?\b", "PostgreSQL"),
    (r"\bmysql\b", "MySQL"),
    (r"\bmongo(?:db)?\b", "MongoDB"),
    (r"\bredis\b", "Redis"),
    (r"\bhtml5?\b", "HTML"),
    (r"\bcss3?\b", "CSS"),
    (r"\btailwind\b", "Tailwind CSS"),
    (r"\bgraphql\b", "GraphQL"),
    (r"\brest(?:ful)?\s*apis?\b|\bapis?\b", "REST APIs"),
    (r"\bmicroservices\b", "Microservices"),
    (r"\bdocker\b", "Docker"),
    (r"\bkubernetes\b|\bk8s\b", "Kubernetes"),
    (r"\baws\b", "AWS"),
    (r"\bazure\b", "Azure"),
    (r"\bgcp\b|\bgoogle cloud\b", "GCP"),
    (r"\bci/cd\b", "CI/CD"),
    (r"\bgit\b", "Git"),
    (r"\bgithub\b", "GitHub"),
    (r"\blinux\b", "Linux"),
    (r"\bmachine learning\b|\bml\b", "Machine Learning"),
    (r"\bdeep learning\b", "Deep Learning"),
    (r"\b(?:generative ai|gen ai|llm|llms|artificial intelligence|\bai\b)\b", "LLMs"),
    (r"\brag\b", "RAG"),
    (r"\bdata analysis\b|\banalytics\b", "Data Analysis"),
    (r"\bpandas\b", "Pandas"),
    (r"\bnumpy\b", "NumPy"),
    (r"\bpower\s*bi\b", "Power BI"),
    (r"\btableau\b", "Tableau"),
    (r"\bexcel\b", "Excel"),
    (r"(?<![a-z0-9])c\+\+(?![a-z0-9])", "C++"),
    (r"(?<![a-z0-9])c#(?![a-z0-9])", "C#"),
    (r"\bflexcube\b", "Oracle FLEXCUBE"),
    (r"\bfinacle\b", "Finacle"),
    (r"\bpl/sql\b", "PL/SQL"),
)

ROLE_FALLBACK_SKILLS: tuple[tuple[str, tuple[str, ...]], ...] = (
    (r"\bfull[- ]?stack\b", ("JavaScript", "React", "Python", "SQL")),
    (r"\bfront[- ]?end\b|\bui\b", ("JavaScript", "React", "HTML", "CSS")),
    (r"\bback[- ]?end\b|\bapi\b", ("Python", "SQL", "REST APIs", "Git")),
    (r"\bdata\b|\banalyst\b|\banalytics\b|\bmis\b", ("Python", "SQL", "Data Analysis", "Excel")),
    (r"\bai\b|\bml\b|\bmachine learning\b|\bintelligence\b", ("Python", "Machine Learning", "LLMs", "APIs")),
    (r"\bdevops\b|\bcloud\b|\bsre\b|\binfrastructure\b", ("Docker", "Kubernetes", "AWS", "CI/CD")),
    (r"\bmobile\b|\bandroid\b|\bios\b|\bflutter\b|\breact native\b", ("Mobile Development", "REST APIs", "Git")),
    (r"\bqa\b|\btest(?:ing|er)?\b|\bautomation\b", ("Software Testing", "Automation", "Git")),
)


def clean_job_text(value: Any, max_length: int | None = None) -> str:
    """Return trimmed text, converting placeholder strings and None to ''."""
    if value is None:
        return ""
    text = str(value).strip()
    if text.lower() in PLACEHOLDER_VALUES:
        return ""
    return text[:max_length].strip() if max_length else text


class _JobDescriptionHTMLParser(HTMLParser):
    _BLOCK_TAGS = {
        "address", "article", "blockquote", "dd", "div", "dl", "dt", "h1",
        "h2", "h3", "h4", "h5", "h6", "hr", "li", "ol", "p", "section",
        "table", "tr", "ul",
    }

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.parts: list[str] = []
        self.suppressed_tags: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        _ = attrs
        if tag in {"script", "style"}:
            self.suppressed_tags.append(tag)
        elif not self.suppressed_tags:
            if tag == "br":
                self.parts.append("\n")
            elif tag in self._BLOCK_TAGS:
                self.parts.append("\n")
                if tag == "li":
                    self.parts.append("• ")

    def handle_endtag(self, tag: str) -> None:
        if tag in self.suppressed_tags:
            self.suppressed_tags.remove(tag)
        elif not self.suppressed_tags and tag in self._BLOCK_TAGS:
            self.parts.append("\n")

    def handle_data(self, data: str) -> None:
        if not self.suppressed_tags:
            self.parts.append(data)


_JOB_DESCRIPTION_BOILERPLATE = re.compile(
    r"\b(?:equal opportunity employer|equal employment opportunity|eeo|"
    r"affirmative action|about us|about the company|who we are|company overview|"
    r"our culture|our mission|why join us|perks\s*(?:&|and)\s*benefits)\b",
    re.IGNORECASE,
)
_JOB_DESCRIPTION_SENTENCE_TERMS = re.compile(
    r"\b(?:seeking|hiring|role|position|responsibilit(?:y|ies)|dut(?:y|ies)|"
    r"develop|design|build|maintain|lead|manage|implement|analy[sz]e|support|"
    r"collaborate|deliver|create|test|deploy|architect|ensure|requirement|"
    r"qualification|experience|proficien(?:t|cy)|skills?|knowledge|years?|"
    r"degree|bachelor|master|familiar|ability|tech stack|technologies)\b",
    re.IGNORECASE,
)


def _description_heading_kind(line: str) -> str | None:
    heading = re.sub(r"^[\s•*#-]+|[\s:：]+$", "", line).strip()
    normalized = re.sub(r"\s+", " ", heading.casefold().replace("’", "'"))
    if not normalized:
        return None

    if _JOB_DESCRIPTION_BOILERPLATE.search(normalized) or re.match(
        r"^about\s+(?!the role\b|this role\b|the position\b|this position\b).+",
        normalized,
    ):
        return "discard"

    if normalized in {
        "about the role", "about this role", "role summary", "position summary",
        "job summary", "role overview", "position overview", "job overview",
        "role purpose", "position purpose", "job purpose", "purpose", "the role",
        "role description", "job description", "the opportunity", "position details",
        "summary",
    }:
        return "summary"
    if re.match(
        r"^(?:key\s+)?responsibilit(?:y|ies)\b|^what you(?:'|’)ll do\b|"
        r"^your responsibilities\b|^duties\b|^day[- ]to[- ]day\b|^what you will do\b",
        normalized,
    ):
        return "responsibilities"
    if re.match(
        r"^(?:required\s+|preferred\s+|minimum\s+)?qualifications?\b|"
        r"^(?:required\s+|preferred\s+|technical\s+)?requirements?\b|"
        r"^experience(?:\s+required)?\b|"
        r"^(?:(?:required|preferred|technical)\s+)?skills\b|"
        r"^tech(?:nical)?\s+stack\b|"
        r"^what we(?:'|’)re looking for\b|^what we are looking for\b|"
        r"^what you (?:will |(?:'|’)ll )?bring\b|^must[- ]haves?\b|^education\b",
        normalized,
    ):
        return "qualifications"
    return None


def _is_description_heading(line: str) -> bool:
    if line.lstrip().startswith("•"):
        return False
    heading = line.strip()
    if not heading or len(heading) > 90 or re.search(r"[.!?]$", heading):
        return False
    return (
        heading.endswith((":", "："))
        or heading.isupper()
        or heading.istitle()
        or _description_heading_kind(heading) in {
            "summary", "responsibilities", "qualifications",
        }
    )


def _clean_description_line(line: str) -> str:
    cleaned = re.sub(r"\s+", " ", line).strip()
    if cleaned.startswith(("* ", "- ", "• ")):
        return f"• {cleaned[2:].strip()}"
    return cleaned


def _without_boilerplate_sentences(line: str) -> str:
    is_bullet = line.startswith("• ")
    content = line[2:].strip() if is_bullet else line
    sentences = [
        sentence.strip()
        for sentence in re.split(r"(?<=[.!?])\s+", content)
        if sentence.strip() and not _JOB_DESCRIPTION_BOILERPLATE.search(sentence)
    ]
    cleaned = " ".join(sentences)
    return f"• {cleaned}" if is_bullet and cleaned else cleaned


def clean_job_description(raw_html_or_text: Any) -> str:
    """Keep role-specific job description sections and remove company boilerplate."""
    if not isinstance(raw_html_or_text, str) or not raw_html_or_text.strip():
        return ""

    parser = _JobDescriptionHTMLParser()
    parser.feed(raw_html_or_text)
    parsed_text = "".join(parser.parts)
    lines = [_clean_description_line(line) for line in parsed_text.splitlines()]
    lines = [line for line in lines if line]

    sections: list[tuple[str, str, list[str]]] = []
    current_kind = "discard"
    current_heading = ""
    current_content: list[str] = []
    has_job_heading = False

    for line in lines:
        is_heading = _is_description_heading(line)
        heading_kind = _description_heading_kind(line) if is_heading else None
        if is_heading:
            if current_heading or current_content:
                sections.append((current_kind, current_heading, current_content))
            current_kind = heading_kind or "discard"
            current_heading = line.strip(" :：")
            current_content = []
            has_job_heading = has_job_heading or heading_kind in {
                "summary", "responsibilities", "qualifications",
            }
        else:
            current_content.append(line)
    if current_heading or current_content:
        sections.append((current_kind, current_heading, current_content))

    if has_job_heading:
        retained: list[str] = []
        for kind, heading, content in sections:
            if kind not in {"summary", "responsibilities", "qualifications"}:
                continue
            if heading:
                retained.append(heading)
            retained.extend(
                cleaned for cleaned in map(_without_boilerplate_sentences, content)
                if cleaned
            )
        return "\n".join(retained).strip()

    retained_sentences: list[str] = []
    for section in sections:
        content = section[2]
        for paragraph in content:
            for sentence in re.split(r"(?<=[.!?])\s+", paragraph):
                sentence = sentence.strip()
                if not sentence or _JOB_DESCRIPTION_BOILERPLATE.search(sentence):
                    continue
                if re.match(r"^(?:at|join)\s+[A-Z][\w&.-]*(?:\s|,)", sentence):
                    continue
                if _JOB_DESCRIPTION_SENTENCE_TERMS.search(sentence):
                    retained_sentences.append(sentence)
    return "\n".join(retained_sentences).strip()


def _normalize_datetime(value: Any) -> str | None:
    parsed: datetime | None = None
    if isinstance(value, datetime):
        parsed = value
    elif isinstance(value, (int, float)) and not isinstance(value, bool):
        timestamp = float(value)
        if abs(timestamp) >= 100_000_000_000:
            timestamp /= 1000
        try:
            parsed = datetime.fromtimestamp(timestamp, tz=timezone.utc)
        except (OverflowError, OSError, ValueError):
            return None
    elif isinstance(value, str) and value.strip():
        timestamp_text = value.strip()
        if re.fullmatch(r"-?\d+(?:\.\d+)?", timestamp_text):
            return _normalize_datetime(float(timestamp_text))
        try:
            parsed = datetime.fromisoformat(timestamp_text.replace("Z", "+00:00"))
        except ValueError:
            try:
                parsed = parsedate_to_datetime(timestamp_text)
            except (TypeError, ValueError, OverflowError):
                return None

    if parsed is None:
        return None
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)
    return parsed.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")


def infer_job_type(title: str, raw_type: Any = "", raw_exp: Any = "") -> str:
    """Infer non-empty job_type from explicit type or job title."""
    explicit_type = clean_job_text(raw_type)
    if explicit_type:
        lowered = explicit_type.lower()
        if re.search(r"\bintern(?:ship|s)?\b", lowered):
            return "Internship"
        if re.search(r"\bcontract(?:or)?\b|\bfreelance\b|\btemporary\b", lowered):
            return "Contract"
        if re.search(r"\bpart[- _]?time\b", lowered):
            return "Part-time"
        if re.search(r"\bfull[- _]?time\b|\bpermanent\b", lowered):
            return "Full-time"
        if re.search(r"\bon[- ]?site\b", lowered):
            return "On-site"
        if "hybrid" in lowered:
            return "Hybrid"
        if "remote" in lowered:
            return "Remote"
        return explicit_type[:50]

    combined = f"{clean_job_text(raw_exp)} {clean_job_text(title)}".lower()
    if re.search(r"\bintern(?:ship|s)?\b", combined):
        return "Internship"
    if re.search(r"\bcontract(?:or)?\b", combined):
        return "Contract"
    if re.search(r"\bpart[- ]?time\b", combined):
        return "Part-time"
    return "Full-time"


def _parse_non_negative_int(value: Any) -> int | None:
    text = clean_job_text(value)
    if text.isdigit():
        return int(text)
    return None


def _infer_description_experience(description: str) -> str | None:
    lowered = description.lower()
    year_range = re.search(
        r"\b(\d+(?:\.\d+)?)\s*(?:-|to)\s*(\d+(?:\.\d+)?)\s*(?:years?|yrs?)\b",
        lowered,
    )
    if year_range:
        return f"{year_range.group(1)}-{year_range.group(2)} years"

    minimum = re.search(
        r"\b(?:minimum(?: of)?|at least)\s*(\d+(?:\.\d+)?)\s*(?:\+|plus)?\s*(?:years?|yrs?)\b",
        lowered,
    )
    if minimum:
        return f"{minimum.group(1)}+ years"

    experience = re.search(
        r"\b(\d+(?:\.\d+)?)\s*(?:\+|plus)?\s*(?:years?|yrs?)\s+"
        r"(?:of\s+)?(?:professional\s+)?experience\b",
        lowered,
    )
    if experience:
        return f"{experience.group(1)}+ years"
    return None


def infer_experience(
    title: str,
    raw_exp: Any = "",
    min_exp: Any = None,
    max_exp: Any = None,
) -> str:
    """Infer non-empty experience level from explicit values or job title."""
    if isinstance(raw_exp, dict):
        raw_exp_label = raw_exp.get("required_experience") or raw_exp.get("experience")
        explicit_experience = (
            clean_job_text(raw_exp_label, max_length=50)
            if isinstance(raw_exp_label, str) else ""
        )
        if explicit_experience:
            return explicit_experience

        months = raw_exp.get("required_experience_in_months")
        if isinstance(months, (int, float)) and months >= 0:
            years = months / 12
            return f"{years:g}+ years" if years else "0 years"
        if raw_exp.get("no_experience_required") is True:
            return "0 years"

    explicit_exp = clean_job_text(raw_exp, max_length=50)
    if explicit_exp:
        return explicit_exp

    min_years = _parse_non_negative_int(min_exp)
    max_years = _parse_non_negative_int(max_exp)
    if min_years is not None and max_years is not None:
        return f"{min_years}-{max_years} years"
    if min_years is not None:
        return f"{min_years}+ years"
    if max_years is not None:
        return f"Up to {max_years} years"

    lowered = clean_job_text(title).lower()
    if re.search(r"\b(?:intern|internship|fresher|freshers|trainee)\b", lowered):
        return "0-1 years"
    if re.search(r"\b(?:senior|sr|lead|principal|staff)\b", lowered):
        return "4-6 years"
    if re.search(r"\b(?:junior|jr|associate)\b", lowered):
        return "1-2 years"
    return "1-3 years"


def infer_location(
    title: str = "",
    raw_location: Any = "",
    city: Any = "",
    state: Any = "",
    country: Any = "",
) -> str:
    """Infer a non-empty location string."""
    explicit = clean_job_text(raw_location, max_length=150)
    if explicit:
        return explicit

    parts = [clean_job_text(part) for part in (city, state, country)]
    joined = ", ".join(part for part in parts if part)
    if joined:
        return joined[:150]

    if re.search(r"\bremote\b", clean_job_text(title).lower()):
        return "Remote"
    return "Not specified"


def _dedupe_skills(items: Sequence[str], limit: int = 15) -> list[str]:
    valid: list[str] = []
    seen: set[str] = set()
    for raw_item in items:
        skill = clean_job_text(raw_item)
        if not skill or len(skill) < 2 or len(skill) > 35:
            continue
        key = skill.lower()
        if key not in seen:
            seen.add(key)
            valid.append(skill)
        if len(valid) >= limit:
            break
    return valid


def extract_and_infer_skills(
    raw_skills: Any = None,
    *,
    title: str = "",
    description: str = "",
    specialization: str = "",
) -> list[str]:
    """Parse explicit skills and fall back to title/description inference so skills are never empty."""
    parsed: list[str] = []
    if isinstance(raw_skills, (list, tuple, set)):
        parsed = _dedupe_skills([str(item) for item in raw_skills])
    elif isinstance(raw_skills, str):
        cleaned = re.split(r"work location\s*:", raw_skills, maxsplit=1, flags=re.IGNORECASE)[0]
        cleaned = re.sub(r"[\[\]'\"]", "", cleaned)
        tokens = [s.strip() for s in re.split(r"[,;|/]", cleaned) if s.strip()]
        parsed = _dedupe_skills(tokens)

    if parsed:
        return parsed

    combined = " ".join(
        part
        for part in (
            clean_job_text(title),
            clean_job_text(specialization),
            clean_job_text(description),
            clean_job_text(raw_skills) if isinstance(raw_skills, str) else "",
        )
        if part
    )
    lowered = combined.lower()

    inferred: list[str] = []
    for pattern, skill_name in KNOWN_JOB_SKILLS:
        if re.search(pattern, lowered):
            inferred.append(skill_name)

    if not inferred:
        for pattern, defaults in ROLE_FALLBACK_SKILLS:
            if re.search(pattern, lowered):
                inferred.extend(defaults)
                break

    if not inferred:
        inferred = ["Software Engineering", "Problem Solving", "Git"]

    return _dedupe_skills(inferred)


def build_fallback_description(
    *,
    title: str,
    company: str,
    location: str,
    job_type: str,
    experience: str,
    skills: Sequence[str] = (),
    degree_required: Any = "",
    specialization_required: Any = "",
) -> str:
    """Generate a clean fallback job description without leaving blanks or NULLs."""
    sentences = [
        f"{company} is hiring a {title} ({job_type}, {experience} experience) in {location}."
    ]
    if skills:
        sentences.append(f"Key required skills include {', '.join(skills[:8])}.")
    clean_spec = clean_job_text(specialization_required)
    clean_degree = clean_job_text(degree_required)
    if clean_spec:
        sentences.append(f"Focus area: {clean_spec}.")
    if clean_degree:
        sentences.append(f"Preferred qualification: {clean_degree}.")
    return " ".join(sentences)[:4000]


def normalize_job_record(
    raw: dict[str, Any],
    *,
    enrich_with_ai: bool = False,
) -> dict[str, Any]:
    """Normalize a raw job payload so location, job_type, experience, description, and skills are non-NULL."""
    title = clean_job_text(
        raw.get("title") or raw.get("job_title") or raw.get("Title"),
        max_length=150,
    )
    company = clean_job_text(
        raw.get("company")
        or raw.get("company_name")
        or raw.get("employer_name")
        or raw.get("Company"),
        max_length=150,
    )
    raw_location = (
        raw.get("location")
        or raw.get("job_location")
        or raw.get("candidate_required_location")
        or raw.get("Location")
        or (
            "Remote"
            if raw.get("job_is_remote") is True
            or raw.get("remote") is True
            or raw.get("is_remote") is True
            else ""
        )
    )
    if isinstance(raw_location, (list, tuple, set)):
        raw_location = ", ".join(str(part) for part in raw_location)
    location = infer_location(
        title=title,
        raw_location=raw_location,
        city=raw.get("city") or raw.get("job_city"),
        state=raw.get("state") or raw.get("job_state"),
        country=raw.get("country") or raw.get("job_country"),
    )
    raw_description = clean_job_text(
        raw.get("description") or raw.get("job_description"),
        max_length=20000,
    )
    raw_experience = (
        raw.get("experience")
        or raw.get("Experience")
        or raw.get("job_required_experience")
        or raw.get("experience_requirement")
        or raw.get("required_experience")
    )
    min_experience = raw.get("min_experience_years") or raw.get("job_min_experience_years")
    max_experience = raw.get("max_experience_years") or raw.get("job_max_experience_years")
    experience = infer_experience(
        title=title,
        raw_exp=raw_experience,
        min_exp=min_experience,
        max_exp=max_experience,
    )
    if not raw_experience and min_experience is None and max_experience is None:
        experience = _infer_description_experience(raw_description) or experience
    raw_job_type = (
        raw.get("job_type")
        or raw.get("job_employment_type")
        or raw.get("job_types")
        or raw.get("type")
    )
    if isinstance(raw_job_type, (list, tuple, set)):
        raw_job_type = " ".join(str(item) for item in raw_job_type)
    job_type = infer_job_type(
        title=title,
        raw_type=raw_job_type,
        raw_exp=experience,
    )
    specialization = clean_job_text(raw.get("specialization_required"))
    degree_required = clean_job_text(raw.get("degree_required"))
    skills = extract_and_infer_skills(
        raw.get("skills")
        or raw.get("Skills")
        or raw.get("key_skills")
        or raw.get("job_required_skills")
        or raw.get("tags"),
        title=title,
        description=raw_description,
        specialization=specialization,
    )

    description = raw_description
    if not description and enrich_with_ai and title and company:
        enriched = enrich_job_with_gemini(
            title=title,
            company=company,
            location=location,
            job_type=job_type,
            experience=experience,
            skills=skills,
        )
        if enriched:
            ai_desc = clean_job_text(enriched.description, max_length=4000)
            if ai_desc:
                description = ai_desc
            ai_skills = _dedupe_skills([*skills, *enriched.skills])
            if ai_skills:
                skills = ai_skills

    if not description:
        description = build_fallback_description(
            title=title or "Software Engineer",
            company=company or "Hiring Partner",
            location=location,
            job_type=job_type,
            experience=experience,
            skills=skills,
            degree_required=degree_required,
            specialization_required=specialization,
        )

    source_url = clean_job_text(
        raw.get("source_url")
        or raw.get("url")
        or raw.get("job_url")
        or raw.get("apply_url")
        or raw.get("job_apply_link")
        or raw.get("apply_link")
        or raw.get("link"),
        max_length=500,
    )
    posted_at = None
    for timestamp_field in (
        "job_posted_at_datetime_utc",
        "job_posted_at_timestamp",
        "publication_date",
        "created_at",
        "posted_at",
    ):
        if timestamp_field not in raw:
            continue
        posted_at = _normalize_datetime(raw[timestamp_field])
        if posted_at is not None:
            break
    expires_at = _normalize_datetime(
        raw.get("job_offer_expiration_datetime_utc")
        or raw.get("job_offer_expiration_timestamp")
        or raw.get("expires_at")
        or raw.get("valid_through")
    )

    return {
        "title": title,
        "company": company,
        "location": location,
        "job_type": job_type,
        "experience": experience,
        "description": description,
        "source_url": source_url or None,
        "skills": skills,
        "posted_at": posted_at,
        "expires_at": expires_at,
    }
