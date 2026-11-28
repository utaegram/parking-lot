"""index.html 과 icons/*.png 를 worker-src.js 의 자리표시자에 넣어 worker.js 를 만든다.

  __HTML__      ← index.html (JSON 문자열)
  __ICON_192__  ← icons/icon-192.png (base64)
  __ICON_512__  ← icons/icon-512.png (base64)
"""
import base64
import json
from pathlib import Path

here = Path(__file__).parent
html = (here / "index.html").read_text(encoding="utf-8")
src = (here / "worker-src.js").read_text(encoding="utf-8")


def b64(rel):
    return base64.b64encode((here / rel).read_bytes()).decode("ascii")


out = src.replace("__HTML__", json.dumps(html, ensure_ascii=False), 1)
out = out.replace("__ICON_192__", b64("icons/icon-192.png"))
out = out.replace("__ICON_512__", b64("icons/icon-512.png"))
(here / "worker.js").write_text(out, encoding="utf-8")
print("worker.js 생성 완료")
