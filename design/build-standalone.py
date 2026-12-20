"""Pack the local prototype into one offline HTML file with a strict CSP."""

from base64 import b64encode
from hashlib import sha256
from pathlib import Path
import re


HERE = Path(__file__).resolve().parent
OUTPUT = HERE.parent.parent / "tube-leak-artifacts" / "tube-leak-design.html"


def uri(path: str) -> str:
    suffix = Path(path).suffix
    mime = {".png": "image/png", ".svg": "image/svg+xml", ".webp": "image/webp"}[suffix]
    return f"data:{mime};base64,{b64encode((HERE / path).read_bytes()).decode()}"


def digest(value: str) -> str:
    return b64encode(sha256(value.encode()).digest()).decode()


html = (HERE / "index.html").read_text()
css = (HERE / "design.css").read_text()
script = (HERE / "prototype.js").read_text()

for path in (
    "assets/film.webp",
    "assets/guide.webp",
    "assets/rain.svg",
    "assets/promenade.svg",
    "icons/32x32.png",
    "icons/tube-leak.svg",
):
    embedded = uri(path)
    html = html.replace(path, embedded)
    script = script.replace(path, embedded)

html = html.replace('<link rel="stylesheet" href="design.css">', f"<style>{css}</style>")
html = html.replace('<script src="prototype.js" defer></script>', "")
html = html.replace("</body>", f"<script>{script}</script></body>")
policy = (
    "default-src 'none'; img-src data:; "
    f"script-src 'sha256-{digest(script)}'; "
    f"style-src 'sha256-{digest(css)}'; "
    "connect-src 'none'; form-action 'none'; base-uri 'none'"
)
html, count = re.subn(
    r'(<meta http-equiv="Content-Security-Policy" content=")[^"]*(">)',
    lambda match: match.group(1) + policy + match.group(2),
    html,
    count=1,
)
if count != 1:
    raise RuntimeError("CSP meta tag is missing")
OUTPUT.parent.mkdir(parents=True, exist_ok=True)
OUTPUT.write_text(html)
print(OUTPUT)
