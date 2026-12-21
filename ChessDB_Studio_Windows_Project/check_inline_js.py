from pathlib import Path
import re

html = Path("chess_db_prototype.html").read_text(encoding="utf-8")
scripts = re.findall(r"<script(?![^>]*\bsrc=)[^>]*>(.*?)</script>", html, flags=re.IGNORECASE | re.DOTALL)
if len(scripts) != 1:
    raise SystemExit(f"Expected one inline application script, found {len(scripts)}")
Path("/tmp/chessdb-inline.js").write_text(scripts[0], encoding="utf-8")
