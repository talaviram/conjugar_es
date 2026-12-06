"""Assemble the static verb browser and its generated data."""

import json
from hashlib import sha256
from shutil import copy2, copytree

from build_verbs import ROOT, build, write_atomic


output = ROOT / "dist"
web = ROOT / "web"
copytree(web, output, dirs_exist_ok=True)
files = [path.relative_to(web).as_posix() for path in web.rglob("*") if path.is_file()]

modules = output / "src"
modules.mkdir(exist_ok=True)
for path in (ROOT / "src").glob("*.mjs"):
    copy2(path, modules)
    files.append(f"src/{path.name}")

manifest = build(output / "verbs")
search = manifest["search"]
frequency = manifest["frequency"]
data_files = [
    "manifest.json", *manifest["shards"].values(), search["catalog"], *search["forms"].values(),
    frequency["counts"], frequency["licenseFile"],
]
files.extend(f"verbs/{path}" for path in data_files)
files.sort()

worker = (ROOT / "scripts/service_worker.js").read_bytes()
version = sha256(worker)
for file in files:
    version.update(file.encode("utf-8") + b"\0")
    version.update(sha256((output / file).read_bytes()).digest())

config = json.dumps({"version": version.hexdigest(), "files": files})
write_atomic(output / "service-worker.js", f"const build = {config};\n\n".encode("utf-8") + worker)
print(f"Built the verb browser in dist/ with {manifest['verbCount']:,} verbs")
