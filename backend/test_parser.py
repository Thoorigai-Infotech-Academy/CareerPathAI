

from resume_parser import (
    extract_resume_text,
    extract_basic_details,
    extract_skills
)

from pathlib import Path

upload_folder = Path("uploads")

files = (
    list(upload_folder.glob("*.pdf")) +
    list(upload_folder.glob("*.docx"))
)

if not files:
    print("No resume found!")

else:
    resume_path = files[0]

    text = extract_resume_text(str(resume_path))

    details = extract_basic_details(text)
    skills = extract_skills(text)

    print("\n--- RESUME ANALYSIS ---")

    print("Email:", details["email"])
    print("Phone:", details["phone"])

    print("\nTechnical Skills:")

    if skills:
        for skill in skills:
            print("-", skill)
    else:
        print("No matching skills found")
