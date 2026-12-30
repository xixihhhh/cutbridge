"""Rebuild the offline matrix with independent OTIO, XML and CSV checks.

Install opentimelineio==0.18.1 for this development check. The packaged Node CLI
does not run Python or fetch any inputs. XML observations cover sequence
headers and two tail layouts. No editor rendering or DTD validation is implied.
"""
import argparse
import csv
import hashlib
import json
import math
from fractions import Fraction
from pathlib import Path
import subprocess
import tempfile
import xml.etree.ElementTree as ET

import opentimelineio as otio


ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "docs" / "conformance-matrix.json"
RATES = {"23.976": Fraction(24000, 1001), "29.97": Fraction(30000, 1001),
         "59.94": Fraction(60000, 1001)}
VERSION = "0.18.1"


def require(ok, message):
    if not ok:
        raise ValueError(message)


def read_otio(path, fps):
    timeline = otio.adapters.read_from_file(str(path))
    frames = timeline.duration().rescaled_to(float(fps)).value
    return {"frames": math.floor(frames + 0.5), "clips": len(list(timeline.find_clips()))}


def read_xml(path, fps):
    root = ET.parse(path).getroot()
    if root.tag == "fcpxml":
        seq = root.find("./library/event/project/sequence")
        require(seq is not None, f"No project sequence in {path}")
        duration = Fraction(seq.attrib["duration"].removesuffix("s"))
        fmt = root.find("./resources/format[@id='" + seq.attrib["format"] + "']")
        require(fmt is not None and Fraction(fmt.attrib["frameDuration"].removesuffix("s")) * fps == 1,
                f"Unexpected FCPXML timebase in {path}")
        frames = math.floor(duration * fps + Fraction(1, 2))
    else:
        require(root.tag == "xmeml", f"Unknown XML root in {path}")
        seq = root.find("sequence")
        require(seq is not None, f"No FCP7 sequence in {path}")
        nominal = int(seq.findtext("rate/timebase"))
        rate = Fraction(1000 * nominal, 1001) if seq.findtext("rate/ntsc") == "TRUE" else nominal
        require(rate == fps, f"Unexpected FCP7 timebase in {path}")
        frames = int(seq.findtext("duration"))
    return {"frames": frames, "version": root.attrib["version"]}


def check_tail(folder, source, fps, measurements):
    """Check actual child intervals so a padded sequence header cannot hide drift."""
    original = otio.adapters.read_from_file(str(source))
    exported = otio.adapters.read_from_file(str(folder / "target.otio"))
    require(len(original.tracks[0]) == len(exported.tracks[0]) == 2, f"Missing tail in {source}")
    clip, tail = original.tracks[0]
    out_clip, out_tail = exported.tracks[0]
    require(clip.source_range == out_clip.source_range and clip.range_in_parent() == out_clip.range_in_parent(),
            f"Clip moved or resized in {source}")
    require(tail.schema_name() == out_tail.schema_name() and tail.range_in_parent() == out_tail.range_in_parent(),
            f"OTIO tail shifted in {source}")
    cut = clip.range_in_parent().end_time_exclusive().rescaled_to(float(fps)).value
    start = tail.range_in_parent().start_time.rescaled_to(float(fps)).value
    end = tail.range_in_parent().end_time_exclusive().rescaled_to(float(fps)).value
    require(cut.is_integer() and start.is_integer() and end.is_integer(), f"Subframe tail in {source}")
    spine = ET.parse(folder / "target.fcpxml").find("./library/event/project/sequence/spine")
    track = ET.parse(folder / "target.xml").find("./sequence/media/video/track")
    require(spine is not None and track is not None, f"No primary XML edits in {source}")
    item = track.find("clipitem")
    require(item is not None and (int(item.findtext("start")), int(item.findtext("end"))) == (0, cut),
            f"FCP7 clip changed in {source}")

    def interval(node):
        left = Fraction(node.attrib["offset"].removesuffix("s")) * fps
        return left, left + Fraction(node.attrib["duration"].removesuffix("s")) * fps

    require(interval(spine.find("asset-clip")) == (0, cut), f"FCPXML clip changed in {source}")
    if isinstance(tail, otio.schema.Transition):
        require(interval(spine.find("transition")) == (start, end), f"FCPXML transition shifted in {source}")
        require(tuple(int(track.findtext("transitionitem/" + k)) for k in ["start", "end"]) == (start, end),
                f"FCP7 transition shifted in {source}")
    else:
        require(interval(spine.find("gap")) == (start, end), f"FCPXML gap changed in {source}")
        require(len(track.findall("clipitem")) == 1 and track.find("transitionitem") is None,
                f"FCP7 gap covered by another edit in {source}")
    for target, measurement in measurements.items():
        require(measurement["frames"] == end, f"Incorrect {target} sequence end in {source}")
        measurement["clipFrames"] = int(cut)
        measurement["tailFrames"] = int(end - cut)


def measure(directory):
    require(otio.__version__ == VERSION, f"Install opentimelineio=={VERSION}.")
    command = ["node", str(ROOT / "dist/cli.js"), "conformance", "run", "--json", "--output", str(directory)]
    result = json.loads(subprocess.check_output(command, cwd=ROOT))
    require(result == json.loads((directory / DATA.name).read_bytes()), "CLI JSON differs from the written report.")
    require(result["errors"] == 0, "Unexpected runtime failure.")
    proof = {"otio": VERSION, "xml": "Python ElementTree", "csv": "Python csv", "samples": {}}
    for case in result["cases"]:
        slug = case["id"]
        folder = directory / slug
        original = folder / case["file"]
        require(hashlib.sha256(original.read_bytes()).hexdigest() == case["sha256"], f"Source hash mismatch in {slug}")
        if case["status"] == "rejected":
            require(len(list(folder.iterdir())) == 1, f"Rejected source produced an export in {slug}")
            continue
        rate = case["rate"].replace("ndf", "")
        fps = RATES.get(rate, Fraction(rate))
        if case["source"] == "otio":
            source = read_otio(original, fps)
            require(source == {"frames": case["frames"], "clips": case["clips"]}, f"OTIO source changed in {slug}")
        elif case["source"] in ("fcpxml", "xmeml"):
            require(read_xml(original, fps)["frames"] == case["frames"], f"XML source changed in {slug}")
        measurements = {
            "otio": read_otio(folder / "target.otio", fps),
            "fcpxml": read_xml(folder / "target.fcpxml", fps),
            "xmeml": read_xml(folder / "target.xml", fps),
        }
        if slug in ("tail-dissolve", "tail-gap"):
            check_tail(folder, original, fps, measurements)
        proof["samples"][slug] = measurements
        for cell in case["results"]:
            target = cell["target"]
            with (folder / (target + ".fixes.csv")).open(encoding="utf-8", newline="") as fp:
                markers = list(csv.DictReader(fp))
            require(len(markers) == cell["fixMarkers"], f"Fix count changed in {slug}/{target}")
            require({m["Name"].removeprefix("Fix · ") for m in markers} == set(cell["warningCodes"]),
                    f"Missing warning marker in {slug}/{target}")
            if target in measurements:
                measurement = measurements[target]
                if measurement["frames"] != cell["readbackFrames"]:
                    require(cell["status"] == "fail", f"Unreported reference drift in {slug}/{target}")
                if target == "otio":
                    require(measurement["clips"] == cell["clips"], f"OTIO clip count changed in {slug}")
        for name, key in [("draft/draft_content.json", "tracks"), ("target.shot-manifest.json", "shots")]:
            require(isinstance(json.loads((folder / name).read_bytes())[key], list), f"Bad {name} in {slug}")
    result["reference"] = proof
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--check", action="store_true", help="Fail if any measured cell differs from the published JSON")
    mode.add_argument("--write", action="store_true", help="Update docs/conformance-matrix.json after reviewing changes")
    args = parser.parse_args()
    with tempfile.TemporaryDirectory(prefix="cutbridge-reference-") as folder:
        result = measure(Path(folder))
    page = DATA.with_suffix(".html")
    opener = '<script type="application/json" id="baseline">'
    prefix, rest = page.read_text(encoding="utf-8").split(opener)
    embedded, suffix = rest.split("</script>", 1)
    if args.write:
        DATA.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        compact = json.dumps(result, ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c")
        page.write_text(prefix + opener + compact + "</script>" + suffix, encoding="utf-8")
    elif args.check:
        require(result == json.loads(DATA.read_bytes()), "Matrix changed. Review the new measurements before updating.")
        require(result == json.loads(embedded), "Offline matrix page does not match the report.")
    else:
        print(json.dumps(result, ensure_ascii=False, indent=2))
        return
    print(result["summary"])
    print(len(result["reference"]["samples"]), "exports per XML and OTIO target checked independently.")


if __name__ == "__main__":
    main()
