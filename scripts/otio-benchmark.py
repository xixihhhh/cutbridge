"""Replay the pinned ASWF corpus with the built CutBridge package and Python OTIO."""
import argparse
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import platform
import subprocess
import sys
import tarfile
from urllib.request import urlopen

import opentimelineio as otio

ROOT = Path(__file__).resolve().parents[1]
BASELINE = ROOT / "docs" / "otio-benchmark.json"
UPSTREAM = "AcademySoftwareFoundation/OpenTimelineIO"
REV = "44236713c1db295a6ffc66189ae98dbdfd0cb9c4"
DIRECTORY = "tests/sample_data"
ARCHIVE = f"https://codeload.github.com/{UPSTREAM}/tar.gz/{REV}"
VERSION = "0.18.1"

# Pass timeline data on stdin. No CLI media probing, relinking or serialization
# of file paths to disk. Only actual JSON syntax failures count as rejections.
NODE = """
import { readFileSync } from "node:fs";
import { parseOtio, serializeOtio, auditConversionFidelity } from "./dist/index.js";
const raw = readFileSync(0, "utf8");
let ir;
try { ir = parseOtio(raw); }
catch (error) {
  if (!(error instanceof SyntaxError)) throw error;
  const numbers = [...new Set(raw.match(/-?\\bInf(?:inity)?\\b/g) ?? [])];
  process.stdout.write(JSON.stringify({ rejection: { code: "INVALID_JSON", numbers } }));
}
if (ir) {
  const serialized = serializeOtio(ir);
  const audit = auditConversionFidelity(ir, "otio", { serialized });
  const issues = audit.items.filter(i => i.level !== "green");
  const { grade, score, summary } = audit;
  process.stdout.write(JSON.stringify({ serialized, startTimecode: ir.startTimecode,
    audit: { grade, score, summary, issues } }));
}
"""


def inputs(folder):
    if folder:
        return {p.name: p.read_bytes() for p in folder.glob("*.otio")}
    # Read only the top-level .otio members. Never extract archive paths.
    files = {}
    prefix = f"OpenTimelineIO-{REV}/{DIRECTORY}"
    with urlopen(ARCHIVE, timeout=60) as response, tarfile.open(fileobj=response, mode="r|gz") as archive:
        for entry in archive:
            path = Path(entry.name)
            if entry.isfile() and path.parent.as_posix() == prefix and path.suffix == ".otio":
                files[path.name] = archive.extractfile(entry).read()
    return files


def read(raw):
    return otio.adapters.read_from_string(raw, adapter_name="otio_json")


def write(timeline):
    return otio.adapters.write_to_string(timeline, adapter_name="otio_json")


def measure(timeline):
    duration = timeline.duration()
    return {
        "tracks": len(timeline.tracks),
        "clips": len(list(timeline.find_clips())),
        "frames": duration.value,
        "rate": duration.rate,
        "seconds": round(duration.to_seconds(), 7),
    }


def compare(first, second):
    return [key for key in ("tracks", "clips", "seconds") if first[key] != second[key]]


def bridge(raw):
    data = subprocess.check_output(["node", "--input-type=module", "-e", NODE],
                                   input=raw.encode(), cwd=ROOT, timeout=30)
    return json.loads(data)


def sample(name, raw):
    text = raw.decode("utf-8")
    original = read(text)
    normalized = write(original)
    before, control = measure(original), measure(read(normalized))
    if compare(before, control):
        raise ValueError(f"{name}: the reference self-round-trip changed")
    data = bridge(text)
    row = {
        "name": name,
        "sha256": hashlib.sha256(raw).hexdigest(),
        "source": f"https://github.com/{UPSTREAM}/blob/{REV}/{DIRECTORY}/{name}",
        "input": before,
        "control": control,
    }
    if "rejection" in data:
        return dict(row, status="rejected", output=None, audit=None, rejection=data["rejection"])
    after = measure(read(data["serialized"]))
    changed = compare(before, after)
    row.update(output=after, differences=changed, status="changed" if changed else "matched", audit=data["audit"])
    if name == "generator_reference_test.otio":
        # A separate experiment, never substituted for the legacy input.
        modern = bridge(normalized)
        row["afterOfficialResave"] = {
            "output": measure(read(modern["serialized"])), "audit": modern["audit"]
        }
    return row


def timecodes():
    rows = []
    for n in (30000, 60000):
        rate = n / 1001
        for mode, label in (("DF", "01:00:00;00"), ("NDF", "01:00:00:00")):
            start = otio.opentime.RationalTime.from_timecode(label, rate)
            data = bridge(write(otio.schema.Timeline(name=mode, global_start_time=start)))
            returned = read(data["serialized"]).global_start_time
            rows.append({
                "rate": f"{n}/1001", "mode": mode, "inputLabel": label,
                "inputFrame": start.value, "outputFrame": returned.value,
                "cutbridgeLabel": data["startTimecode"],
                "originalModeLabel": returned.to_timecode(rate, mode == "DF"),
            })
    return rows


def run(folder):
    if otio.__version__ != VERSION:
        raise RuntimeError(f"Install opentimelineio=={VERSION} to reproduce this baseline.")
    files = inputs(folder)
    if len(files) != 13:
        raise ValueError(f"Expected 13 upstream .otio files, found {len(files)}")
    rows = [sample(name, raw) for name, raw in sorted(files.items())]
    counts = {s: sum(r["status"] == s for r in rows) for s in ("matched", "changed", "rejected")}
    counts["cleanMatches"] = sum(r["status"] == "matched" and not r["audit"]["issues"] for r in rows)
    return {
        "cutbridge": json.loads((ROOT / "package.json").read_text())["version"],
        "reference": {"project": UPSTREAM, "version": VERSION, "commit": REV, "directory": DIRECTORY},
        "run": {"dateUTC": datetime.now(timezone.utc).date().isoformat(), "python": platform.python_version(),
                "node": subprocess.check_output(["node", "--version"], text=True).strip()},
        "method": {
            "control": "OTIO Python read, write and read back",
            "roundTrip": "CutBridge serializeOtio(parseOtio(raw)) followed by OTIO Python read",
            "compare": ["top-level tracks", "recursive clips", "duration in seconds rounded to 7 decimals"],
            "mediaChecked": False,
            "scope": "Upstream test fixtures for preflight risk checks. No editor or rendering certification.",
        },
        "summary": {"total": len(rows), **counts}, "samples": rows, "timecodes": timecodes(),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--samples", type=Path, help="Offline copy of the pinned tests/sample_data directory")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--write", action="store_true", help="Regenerate the checked-in reference JSON")
    mode.add_argument("--check", action="store_true", help="Check every recorded measurement and source hash")
    args = parser.parse_args()
    result = run(args.samples)
    page = BASELINE.with_suffix(".html")
    opener = '<script id="baseline" type="application/json">'
    if args.write:
        BASELINE.write_text(json.dumps(result, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        prefix, body = page.read_text(encoding="utf-8").split(opener)
        suffix = body.split("</script>", 1)[1]
        # Keep file:// and offline viewing independent of fetch or a web server.
        embedded = json.dumps(result, ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c")
        page.write_text(prefix + opener + embedded + "</script>" + suffix, encoding="utf-8")
    elif args.check:
        expected = json.loads(BASELINE.read_text(encoding="utf-8"))
        embedded = page.read_text(encoding="utf-8").split(opener)[1].split("</script>", 1)[0]
        if json.loads(embedded) != expected:
            sys.exit("The HTML and JSON baselines differ.")
        expected["run"] = result["run"]  # runtime versions and calendar date vary
        if result != expected:
            sys.exit("Measurements or source hashes changed. Run without --check to inspect the new JSON.")
    else:
        print(json.dumps(result, indent=2, ensure_ascii=False))
        return
    for row in result["samples"]:
        after = row["output"]
        print(f"{row['name']:32} {row['status']:9} {row['input']['frames']:6g} -> "
              + (f"{after['frames']:6g} frames" if after else "invalid JSON"))
    print(json.dumps(result["summary"]))


if __name__ == "__main__":
    main()
