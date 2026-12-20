"""Fetch and reproducibly package the pinned English Vosk model in CDN-sized parts."""
from pathlib import Path
from urllib.request import urlopen
from zipfile import ZipFile
from io import BytesIO
import gzip
import hashlib
import json
import tarfile

ROOT = Path(__file__).resolve().parent.parent
NAME = "vosk-model-small-en-us-0.15"
SHA = "30f26242c4eb449f948e42cb302dd7a686cb29a3423a8367f99ff41780942498"
SOURCE = "https://alphacephei.com/vosk/models/" + NAME + ".zip"
PART_SIZE = 8 * 1024 * 1024
dest = ROOT / "public" / "caption-model" / NAME
dest.mkdir(parents=True, exist_ok=True)
cache = ROOT / "node_modules" / ".cache" / (NAME + ".zip")
cache.parent.mkdir(parents=True, exist_ok=True)
if not cache.exists() or hashlib.sha256(cache.read_bytes()).hexdigest() != SHA:
    with urlopen(SOURCE, timeout=60) as response:
        downloaded = response.read(50 * 1024 * 1024)
    if hashlib.sha256(downloaded).hexdigest() != SHA:
        raise ValueError("Unexpected model artifact checksum")
    cache.write_bytes(downloaded)
archive = BytesIO()
with ZipFile(cache) as source, gzip.GzipFile(fileobj=archive, mode="wb", mtime=0) as compressed:
    with tarfile.open(fileobj=compressed, mode="w") as model:
        for name in sorted(source.namelist()):
            info = tarfile.TarInfo(name)
            if name.endswith("/"):
                info.type = tarfile.DIRTYPE
                info.mode = 0o755
                model.addfile(info)
            else:
                data = source.read(name)
                info.size = len(data)
                info.mode = 0o644
                model.addfile(info, BytesIO(data))
payload = archive.getvalue()
parts = []
for index in range(0, len(payload), PART_SIZE):
    data = payload[index:index + PART_SIZE]
    filename = "part-" + str(index // PART_SIZE) + ".bin"
    (dest / filename).write_bytes(data)
    parts.append({"name": filename, "size": len(data), "sha256": hashlib.sha256(data).hexdigest()})
(dest / "manifest.json").write_text(json.dumps({"parts": parts}), encoding="utf-8")
print(f"Packaged {NAME} into {len(parts)} parts ({len(payload)} bytes)")
