"""Build the browser dictionary from the checked-in Spanish source snapshot."""

import argparse
import csv
import gzip
import hashlib
import json
import os
import re
import tempfile
import unicodedata
from collections import defaultdict
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
SOURCES = ROOT / "data/sources"
PERSON_COLUMNS = ("yo", "tu", "vos", "el_usted", "nosotros", "vosotros", "ellos_ustedes")
PERSONS = ("yo", "tu", "vos", "el", "nosotros", "vosotros", "ellos")
TENSES = {
    ("Indicativo", "presente"): "presente_indicativo",
    ("Indicativo", "pretérito imperfecto"): "preterito_imperfecto_indicativo",
    ("Indicativo", "pretérito perfecto simple"): "preterito_perfecto_simple",
    ("Indicativo", "futuro simple"): "futuro_simple_indicativo",
    ("Indicativo", "condicional simple"): "condicional_simple",
    ("Subjuntivo", "presente"): "presente_subjuntivo",
    ("Subjuntivo", "pretérito imperfecto (-ra)"): "preterito_imperfecto_subjuntivo_ra",
    ("Subjuntivo", "pretérito imperfecto (-se)"): "preterito_imperfecto_subjuntivo_se",
    ("Subjuntivo", "futuro simple"): "futuro_simple_subjuntivo",
    ("Imperativo", "presente"): "imperativo_afirmativo",
    ("Infinitivo", "infinitivo"): "infinitivo",
    ("Participio", "participio"): "participio",
    ("Gerundio", "gerundio"): "gerundio",
}
NONFINITE = {"infinitivo", "participio", "gerundio"}
PRONOMINAL = {"no": "none", "puede": "optional", "solo pronominal": "required"}
REGULAR_MODELS = {"ar": "amar", "er": "temer", "ir": "partir"}
UNACCENT = str.maketrans("áéíóú", "aeiou")
WORD = re.compile(r"[a-záéíóúüñ]+")


def sha256(data):
    return hashlib.sha256(data).hexdigest()


def json_bytes(data):
    return (json.dumps(data, ensure_ascii=False, separators=(",", ":"), sort_keys=True) + "\n").encode("utf-8")


def read_csv(filename, fields):
    with gzip.open(SOURCES / filename, "rt", encoding="utf-8-sig", newline="") as stream:
        rows = csv.DictReader(stream)
        if rows.fieldnames != list(fields):
            raise ValueError(f"Unexpected columns in {filename}: {rows.fieldnames}")
        yield from rows


def read_word(word):
    word = unicodedata.normalize("NFC", word.strip())
    if not WORD.fullmatch(word):
        raise ValueError(f"Invalid Spanish form: {word!r}")
    return word


def read_cell(value):
    if not value:
        return None
    forms = list(dict.fromkeys(read_word(word) for word in value.split("/")))
    return forms[0] if len(forms) == 1 else forms


def read_verbs():
    metadata = defaultdict(list)
    regular_flags = defaultdict(set)
    for row in read_csv("wordkers-verbos.csv.gz", ("infinitivo", "pronominal", "doble_participio", "regular")):
        lemma = read_word(row["infinitivo"])
        metadata[lemma].append(PRONOMINAL[row["pronominal"]])
        regular_flags[lemma].add(row["regular"])

    verbs = {}
    fields = ("infinitivo", "modo", "tiempo", "forma", *PERSON_COLUMNS, "irregulares", "defectivas")
    for row in read_csv("wordkers-conjugaciones.csv.gz", fields):
        lemma = read_word(row["infinitivo"])
        uses = metadata.get(lemma)
        if not uses:
            raise ValueError(f"Missing verb metadata for {lemma}")
        pronominal = uses[0] if len(set(uses)) == 1 else "optional"
        entry = verbs.setdefault(lemma, {"pronominal": pronominal, "forms": {}})
        tense = TENSES[(row["modo"], row["tiempo"])]
        if tense in entry["forms"]:
            raise ValueError(f"Repeated tense for {lemma}: {tense}")
        if tense in NONFINITE:
            form = read_cell(row["forma"])
            if form is None or any(row[column] for column in PERSON_COLUMNS):
                raise ValueError(f"Invalid non-finite row for {lemma}: {tense}")
        else:
            form = [read_cell(row[column]) for column in PERSON_COLUMNS]
            if row["forma"] or not any(form) or (form[0] is None) != (tense == "imperativo_afirmativo"):
                raise ValueError(f"Invalid finite row for {lemma}: {tense}")
        entry["forms"][tense] = form
        if row["defectivas"]:
            restricted = [PERSONS[PERSON_COLUMNS.index(column)] for column in row["defectivas"].split()]
            entry.setdefault("restricted", {})[tense] = restricted

    for lemma, entry in verbs.items():
        if set(entry["forms"]) != set(TENSES.values()) or entry["forms"]["infinitivo"] != lemma:
            raise ValueError(f"Incomplete or inconsistent paradigm for {lemma}")
    mixed = {lemma for lemma, flags in regular_flags.items() if flags == {"t", "f"}}
    return verbs, sorted(metadata.keys() - verbs.keys()), mixed


def apply_overrides(verbs, overrides):
    for lemma, override in overrides.items():
        entry = verbs[lemma]
        if not override["sources"]:
            raise ValueError(f"Missing editorial sources for {lemma}")
        for tense, cells in override.get("forms", {}).items():
            for person, cell in cells.items():
                value = read_cell("/".join(cell) if isinstance(cell, list) else cell)
                if tense in NONFINITE and person == "forma":
                    entry["forms"][tense] = value
                else:
                    entry["forms"][tense][PERSONS.index(person)] = value
        if override.get("useSourceRestrictions") is False:
            entry.pop("restricted", None)
        if "practicePersons" in override:
            people = override["practicePersons"]
            if not set(people) <= set(PERSONS):
                raise ValueError(f"Invalid practice person for {lemma}: {people}")
            entry["practicePersons"] = people
        if override.get("restrictCommands"):
            entry["restrictCommands"] = True


def write_atomic(path, data):
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as stream:
        staging = Path(stream.name)
        try:
            stream.write(data)
            stream.close()
            staging.chmod(0o644)
            os.replace(staging, path)
        finally:
            staging.unlink(missing_ok=True)


def write_versioned(output, name, content):
    payload = json_bytes(content)
    filename = f"{name}.{sha256(payload)[:16]}.json"
    path = output / filename
    if not path.exists() or path.read_bytes() != payload:
        write_atomic(path, payload)
    return filename


def conjugation_cells(tense, value):
    return (value,) if tense in NONFINITE else value


def regular_spellings(stem, ending, verb_class):
    first = ending[:1]
    if verb_class == "ar" and first in ("e", "i"):
        replacements = (("gu", "gü"), ("g", "gu"), ("c", "qu"), ("z", "c"))
    elif verb_class != "ar" and first in ("a", "o", "u"):
        replacements = (("gu", "g"), ("qu", "c"), ("g", "j"), ("c", "z"))
    else:
        replacements = ()
    for before, after in replacements:
        if stem.endswith(before):
            return {stem + ending, stem[:-len(before)] + after + ending}
    return {stem + ending}


def regular_endings(verbs):
    endings = {}
    for verb_class, model in REGULAR_MODELS.items():
        stem_length = len(model) - 2
        endings[verb_class] = {
            tense: [form[stem_length:].translate(UNACCENT) if form else None for form in conjugation_cells(tense, value)]
            for tense, value in verbs[model]["forms"].items()
        }
    return endings


def conjugation_regularity(lemma, entry, endings, has_mixed_senses):
    # Compare the forms after editorial corrections. Systematic spelling and accent
    # variants count as regular, and missing cells can indicate a defective verb.
    if entry.get("restricted"):
        return "irregular"
    unaccented = lemma.translate(UNACCENT)
    stem, verb_class = unaccented[:-2], unaccented[-2:]
    has_irregular_form = False
    for tense, value in entry["forms"].items():
        for cell, ending in zip(conjugation_cells(tense, value), endings[verb_class][tense]):
            if ending is None:
                continue
            accepted = {form.translate(UNACCENT) for form in (cell if isinstance(cell, list) else [cell]) if form}
            regular = regular_spellings(stem, ending, verb_class)
            if not accepted & regular:
                return "irregular"
            has_irregular_form |= bool(accepted - regular)
    if has_irregular_form:
        return "mixed" if has_mixed_senses else "irregular"
    return "regular"


def write_search_index(output, verbs, mixed_senses):
    catalog = []
    buckets = defaultdict(lambda: defaultdict(list))
    folding = {0x0301: None, 0x0308: None}
    endings = regular_endings(verbs)
    for index, (lemma, entry) in enumerate(verbs.items()):
        regularity = conjugation_regularity(lemma, entry, endings, lemma in mixed_senses)
        catalog.append([lemma, entry["pronominal"], regularity])
        words = set()
        for tense, value in entry["forms"].items():
            for cell in conjugation_cells(tense, value):
                if isinstance(cell, list):
                    words.update(cell)
                elif cell:
                    words.add(cell)
            if tense == "presente_subjuntivo":
                plural = value[PERSONS.index("vosotros")]
                for form in plural if isinstance(plural, list) else [plural]:
                    if form and form.endswith(("áis", "éis")):
                        words.add(form[:-2] + "s")
        folded = {unicodedata.normalize("NFC", unicodedata.normalize("NFD", word).translate(folding)) for word in words}
        for word in folded:
            buckets[word[:2]][word].append(index)
    return {
        "catalog": write_versioned(output, "catalogo", catalog),
        "forms": {prefix: write_versioned(output, f"formas-{prefix}", entries) for prefix, entries in buckets.items()},
    }


def read_source(name):
    source = json.loads((SOURCES / name).read_text(encoding="utf-8"))
    for filename, expected in source["files"].items():
        path = SOURCES / filename
        data = path.read_text(encoding="utf-8").encode("utf-8") if path.suffix == ".txt" else path.read_bytes()
        if sha256(data) != expected:
            raise ValueError(f"Checksum mismatch: {filename}")
    return source


def write_frequencies(output, verbs):
    source = read_source("corpes.json")
    with gzip.open(SOURCES / "corpes-verbs.json.gz", "rt", encoding="utf-8") as stream:
        corpus_counts = json.load(stream)

    counts = {}
    for lemma, entry in verbs.items():
        count = corpus_counts.get(lemma, 0)
        if entry["pronominal"] != "none":
            count += corpus_counts.get(lemma + "se", 0)
        if count:
            counts[lemma] = count

    license_file = f"corpes-{source['version']}-license.txt"
    license_text = (SOURCES / "corpes-license.txt").read_text(encoding="utf-8")
    write_atomic(output / license_file, license_text.encode("utf-8"))
    return {
        "source": source,
        "licenseFile": license_file,
        "counts": write_versioned(output, "frecuencias-corpes", counts),
        "verbCount": len(counts),
        "changes": "Se seleccionan los lemas verbales del catálogo y se suman los recuentos de las variantes pronominales a su verbo.",
    }


def build(output):
    source = read_source("wordkers.json")

    verbs, without_forms, mixed_senses = read_verbs()
    editorial = json.loads((ROOT / "data/editorial.json").read_text(encoding="utf-8"))
    apply_overrides(verbs, editorial["overrides"])

    buckets = defaultdict(dict)
    for lemma, entry in verbs.items():
        buckets[lemma[0]][lemma] = entry

    output.mkdir(parents=True, exist_ok=True)
    manifest = {
        "schemaVersion": 2,
        "source": source,
        "personOrder": PERSONS,
        "verbCount": len(verbs),
        "sourceLemmasWithoutForms": without_forms,
        "shards": {letter: write_versioned(output, letter, bucket) for letter, bucket in buckets.items()},
        "search": write_search_index(output, verbs, mixed_senses),
        "frequency": write_frequencies(output, verbs),
    }
    manifest["dataVersion"] = sha256(json_bytes(manifest))[:16]
    write_atomic(output / "manifest.json", json_bytes(manifest))
    return manifest


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=ROOT / "public/verbs")
    args = parser.parse_args()
    manifest = build(args.output)
    print(f"Built {manifest['verbCount']:,} verb paradigms in {len(manifest['shards'])} JSON files plus manifest")
