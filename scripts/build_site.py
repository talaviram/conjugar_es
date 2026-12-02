"""Assemble the static verb browser and its generated data."""

from shutil import copy2, copytree

from build_verbs import ROOT, build


output = ROOT / "dist"
copytree(ROOT / "web", output, dirs_exist_ok=True)
modules = output / "src"
modules.mkdir(exist_ok=True)
for path in (ROOT / "src").glob("*.mjs"):
    copy2(path, modules)

manifest = build(output / "verbs")
print(f"Built the verb browser in dist/ with {manifest['verbCount']:,} verbs")
