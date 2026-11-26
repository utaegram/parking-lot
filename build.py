"""index.html 을 worker-src.js 의 __HTML__ 자리에 넣어 worker.js 를 만든다."""
import json
from pathlib import Path

here = Path(__file__).parent
html = (here / "index.html").read_text(encoding="utf-8")
src = (here / "worker-src.js").read_text(encoding="utf-8")
(here / "worker.js").write_text(src.replace("__HTML__", json.dumps(html, ensure_ascii=False), 1), encoding="utf-8")
print("worker.js 생성 완료")
