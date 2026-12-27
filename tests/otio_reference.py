"""Independent fixtures and observations produced by the official Python adapter."""
import json
import sys

import opentimelineio as otio


def time(frames):
    return otio.opentime.RationalTime(frames, 24)


def span(start, length):
    return otio.opentime.TimeRange(time(start), time(length))


def external(name):
    return otio.schema.ExternalReference(
        target_url=f"file:///{name}.mov", available_range=span(12, 720)
    )


def clip(name, start, length):
    return otio.schema.Clip(
        name=name, media_reference=external(name), source_range=span(start, length)
    )


def fixture():
    timeline = otio.schema.Timeline(name="Editorial", global_start_time=time(86400))
    main = otio.schema.Track(name="V1", kind=otio.schema.TrackKind.Video)
    timeline.tracks.append(main)
    timeline.tracks.markers.append(
        otio.schema.Marker(name="Review", marked_range=span(96, 12), comment="first edit")
    )
    main.markers.append(otio.schema.Marker(name="Track", marked_range=span(4, 1)))
    fast = clip("fast", 48, 120)
    fast.set_media_references({"proxy": external("proxy"), "full": external("fast")}, "full")
    fast.effects.append(otio.schema.LinearTimeWarp(time_scalar=2.0))
    fast.markers.append(otio.schema.Marker(name="Take", marked_range=span(72, 5)))
    main.append(fast)
    main.append(otio.schema.Transition(
        transition_type=otio.schema.TransitionTypes.SMPTE_Dissolve,
        in_offset=time(6), out_offset=time(12)
    ))
    hold = clip("held", 99, 48)
    hold.effects.append(otio.schema.FreezeFrame())
    main.append(hold)
    nested = otio.schema.Stack(name="Nested")
    layer = otio.schema.Track(name="Overlay")
    layer.append(clip("nested", 24, 72))
    nested.append(layer)
    main.append(nested)
    main.append(clip("tail", 12, 24))
    assert timeline.duration() == time(264)
    return otio.adapters.write_to_string(timeline, adapter_name="otio_json")


def markers(items):
    return [[m.name, m.marked_range.start_time.value, m.marked_range.duration.value, m.comment]
            for m in items]


def inspect(raw):
    timeline = otio.adapters.read_from_string(raw, adapter_name="otio_json")
    return {
        "version": otio.__version__,
        "duration": timeline.duration().to_seconds(),
        "start": timeline.global_start_time.value,
        "rate": timeline.global_start_time.rate,
        "markers": markers(timeline.tracks.markers),
        "track_markers": markers(timeline.tracks[0].markers),
        "clips": [{
            "name": c.name,
            "duration": c.duration().to_seconds(),
            "start": c.source_range.start_time.value,
            "active": c.active_media_reference_key,
            "url": getattr(c.media_reference, "target_url", None),
            "refs": {k: getattr(r, "target_url", None) for k, r in c.media_references().items()},
            "effects": [[e.schema_name(), getattr(e, "time_scalar", None)] for e in c.effects],
            "markers": markers(c.markers),
        } for c in timeline.find_clips()],
        "transitions": [[x.in_offset.value, x.out_offset.value]
                        for t in timeline.tracks for x in t if isinstance(x, otio.schema.Transition)]
    }


if __name__ == "__main__":
    if sys.argv[1] == "fixture":
        print(fixture())
    else:
        print(json.dumps(inspect(sys.stdin.read())))
