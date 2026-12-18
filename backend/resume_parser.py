import re
from pathlib import Path
import pymupdf
from docx import Document


def extract_text_from_pdf(file_path: str):
    text = ""

    pdf = pymupdf.open(file_path)

    for page in pdf:
        text += page.get_text()

    pdf.close()

    return text


def extract_text_from_docx(file_path: str):
    document = Document(file_path)

    text = []

    for paragraph in document.paragraphs:
        if paragraph.text.strip():
            text.append(paragraph.text)

    return "\n".join(text)


def extract_resume_text(file_path: str):
    extension = Path(file_path).suffix.lower()

    if extension == ".pdf":
        return extract_text_from_pdf(file_path)

    elif extension == ".docx":
        return extract_text_from_docx(file_path)

    else:
        raise ValueError("Unsupported resume format")


def extract_basic_details(text: str):

    # Extract email
    email_match = re.search(
        r'[\w.+-]+@[\w.-]+\.[a-zA-Z]{2,}',
        text
    )

    email = email_match.group(0) if email_match else None

    # Extract phone number
    phone_match = re.search(
        r'(?<!\d)(?:\+91[\s-]?)?[6-9]\d{9}(?!\d)',
        text
    )

    phone = phone_match.group(0) if phone_match else None

    # Return extracted information
    return {
        "email": email,
        "phone": phone
    }

def extract_skills(text: str):

    skill_database = [
        "Python",
        "Java",
        "C++",
        "JavaScript",
        "React",
        "FastAPI",
        "SQL",
        "MySQL",
        "MongoDB",
        "HTML",
        "CSS",
        "Machine Learning",
        "Deep Learning",
        "Data Analysis",
        "Pandas",
        "NumPy",
        "Power BI",
        "Excel",
        "Git",
        "GitHub",
        "Docker",
        "AWS"
    ]

    found_skills = []

    text_lower = text.lower()

    for skill in skill_database:

        if skill.lower() in text_lower:
            found_skills.append(skill)

    return found_skills

def extract_education_and_experience(text: str):

    lines = text.splitlines()

    education_keywords = [
        "education",
        "qualification",
        "academic",
        "degree",
        "university",
        "college"
    ]

    experience_keywords = [
        "experience",
        "work history",
        "employment",
        "internship",
        "professional experience"
    ]

    education = []
    experience = []

    current_section = None

    for line in lines:

        clean_line = line.strip()

        if not clean_line:
            continue

        lower_line = clean_line.lower()

        if any(keyword in lower_line for keyword in education_keywords):
            current_section = "education"
            continue

        elif any(keyword in lower_line for keyword in experience_keywords):
            current_section = "experience"
            continue

        elif current_section == "education":
            education.append(clean_line)

        elif current_section == "experience":
            experience.append(clean_line)

    return {
        "education": education,
        "experience": experience
    }

def analyze_resume(file_path: str):

    # Extract all resume text
    text = extract_resume_text(file_path)

    # Extract contact details
    contact_details = extract_basic_details(text)

    # Extract technical skills
    skills = extract_skills(text)

    # Extract education and experience
    academic_details = extract_education_and_experience(text)

    # Combine everything
    analysis = {
        "email": contact_details["email"],
        "phone": contact_details["phone"],
        "skills": skills,
        "education": academic_details["education"],
        "experience": academic_details["experience"]
    }

    return analysis
