"""Package public source only; never include local databases or tool state."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED

ROOT = Path(__file__).resolve().parent
FILES = ["index.html", "styles.css", "app.js", "favicon.svg", "preview-data.json", "server.py", "seed-requests.json", "make_preview.py", "package_source.py", "README.md", "TESTING.md", ".gitignore", "tests/test_api.py"]
FILES += ["assets/" + name for name in ["dm-sans-regular.ttf", "dm-sans-medium.ttf", "dm-sans-bold.ttf", "OFL.txt"]]
if (ROOT / "BROWSER_QA.md").is_file():
    FILES.append("BROWSER_QA.md")

if __name__ == "__main__":
    archive = ROOT / "form-relay-source.zip"
    with ZipFile(archive, "w", compression=ZIP_DEFLATED) as output:
        for name in sorted(FILES):
            output.write(ROOT / name, "form-relay/" + name)
    print(f"Packaged {len(FILES)} files: {archive.name} ({archive.stat().st_size} bytes).")
