from docx import Document


lines = [
    ("Ari Student", True),
    ("ari.student@example.com | +1 202 555 0198", False),
    ("Summary", True),
    ("Computer science student interested in backend software engineering and reliable APIs.", False),
    ("Education", True),
    ("BSc Computer Science, North College, 2026", False),
    ("Skills", True),
    ("Python, SQL, PostgreSQL, REST API, Git, communication", False),
    ("Projects", True),
    ("Built a course planner API using Python and PostgreSQL for student teams.", False),
    ("Experience", True),
    ("Software intern: wrote API tests and improved query handling with a project team.", False),
]

document = Document()
for text, heading in lines:
    if heading:
        document.add_heading(text, level=1 if text == "Ari Student" else 2)
    else:
        document.add_paragraph(text)

document.save("backend/sample_data/sample_resume.docx")
print("Created backend/sample_data/sample_resume.docx")
