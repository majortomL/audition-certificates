"""
Build resources/authority_persons.json from the ACP person authority files.

The authority files (github.com/arabicmanuscript001-bit/authorityfiles-v1)
assign individual person annotations in the certificates to identified
persons via the annotation GUID. This script keeps only the fields the web
app needs and only the GUIDs that occur in resources/master_merged.json.

Usage:
    python python/build_authority_index.py <path/to/authorityfiles-v1/persons>
"""

import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CERTIFICATES = ROOT / "resources" / "master_merged.json"
OUTPUT = ROOT / "resources" / "authority_persons.json"


def first(values):
    return values[0] if values else None


def source_commit(persons_dir: Path) -> str:
    try:
        return subprocess.run(
            ["git", "-C", str(persons_dir), "rev-parse", "--short", "HEAD"],
            capture_output=True, text=True, check=True,
        ).stdout.strip()
    except (OSError, subprocess.CalledProcessError):
        return "unknown"


def main(persons_dir: Path) -> None:
    with CERTIFICATES.open(encoding="utf-8") as handle:
        certificates = json.load(handle)

    present = {
        prop["guid"]
        for record in certificates
        for prop in record.get("properties") or []
        if prop.get("type") == "person" and prop.get("guid")
    }

    persons = {}
    mentions = {}
    total_mentions = 0

    for path in sorted(persons_dir.glob("*.json")):
        with path.open(encoding="utf-8") as handle:
            record = json.load(handle)
        if record.get("record_status") != "active":
            continue

        pid = record["person_id"]
        preferred = record.get("preferred_name") or {}
        variants = record.get("name_variants") or []
        life = record.get("life_dates") or {}
        period = record.get("attested_period") or {}

        persons[pid] = {
            "label": (first(variants) or {}).get("ar") or preferred.get("ar") or pid,
            "ar": preferred.get("ar"),
            "translit": preferred.get("translit"),
            "birth": (life.get("birth") or {}).get("hijri"),
            "death": (life.get("death") or {}).get("hijri"),
            "attestedFrom": period.get("earliest_hijri"),
            "attestedTo": period.get("latest_hijri"),
            "mentions": len(record.get("mentions") or []),
        }

        for mention in record.get("mentions") or []:
            total_mentions += 1
            guid = mention.get("mention_guid")
            if guid in present:
                mentions[guid] = pid

    output = {
        "source": "https://github.com/arabicmanuscript001-bit/authorityfiles-v1",
        "commit": source_commit(persons_dir),
        "persons": persons,
        "mentions": mentions,
    }
    with OUTPUT.open("w", encoding="utf-8") as handle:
        json.dump(output, handle, ensure_ascii=False, separators=(",", ":"))

    print(f"{len(persons)} persons, {len(mentions)} of {total_mentions} mentions "
          f"matched to {len(present)} person annotations -> {OUTPUT.relative_to(ROOT)}")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(Path(sys.argv[1]))
