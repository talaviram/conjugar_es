"""Extract verb lemma counts and the license from the official CORPES XXI archive."""

import argparse
import gzip
import io
import json
import unicodedata
from pathlib import Path
from zipfile import ZipFile

from build_verbs import SOURCES, json_bytes, sha256, write_atomic


SOURCE = {
    "title": "Corpus del Español del Siglo XXI (CORPES XXI)",
    "authors": "Real Academia Española",
    "version": "1.5",
    "date": "2026-06",
    "url": "https://www.rae.es/banco-de-datos/corpes-xxi",
    "downloadUrl": "https://www.rae.es/corpes/assets/rae/files/corpes/corpes_lemas.zip",
    "archiveSha256": "68eca9615e06eb7372ad61bd60e1d8a8f248018b5601485107a939cfaefa5ddb",
    "member": "frecuencia_lemas_corpes_1_5.txt",
    "license": "CC BY-SA 4.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0/",
}


def import_corpes(path):
    archive_data = path.read_bytes()
    if sha256(archive_data) != SOURCE["archiveSha256"]:
        raise ValueError(f"Checksum mismatch: {path.name}")

    counts = {}
    with ZipFile(io.BytesIO(archive_data)) as archive:
        license_text = archive.read("license.txt").replace(b"\r\n", b"\n")
        with archive.open(SOURCE["member"]) as member:
            for line in io.TextIOWrapper(member, encoding="utf-8-sig"):
                lemma, category, frequency, *_ = line.rstrip("\n").split("\t")
                if category != "V":
                    continue
                lemma = unicodedata.normalize("NFC", lemma)
                count = int(frequency)
                if not lemma or lemma in counts or count <= 0:
                    raise ValueError(f"Invalid CORPES verb row: {line.rstrip()!r}")
                counts[lemma] = count

    compressed = io.BytesIO()
    with gzip.GzipFile(fileobj=compressed, mode="wb", mtime=0) as stream:
        stream.write(json_bytes(counts))
    files = {
        "corpes-verbs.json.gz": compressed.getvalue(),
        "corpes-license.txt": license_text,
    }
    for filename, payload in files.items():
        write_atomic(SOURCES / filename, payload)
    metadata = {**SOURCE, "files": {filename: sha256(payload) for filename, payload in files.items()}}
    write_atomic(SOURCES / "corpes.json", (json.dumps(metadata, ensure_ascii=False, indent=2) + "\n").encode("utf-8"))
    return len(counts)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    args = parser.parse_args()
    print(f"Imported {import_corpes(args.archive):,} verb lemmas from CORPES XXI {SOURCE['version']}")
