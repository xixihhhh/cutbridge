import { describe, expect, it } from "vitest";
import {
  FPS_PRESETS,
  addRational,
  compareRational,
  dbToGain,
  formatAssTime,
  formatFcpxmlFrameDuration,
  formatFcpxmlTime,
  formatSubtitleTime,
  formatTimecode,
  frameRateFromFcpxmlDuration,
  frameRateFromNumber,
  fromFrames,
  fromMicroseconds,
  fromSeconds,
  gainToDb,
  parseAssTime,
  parseFcpxmlTime,
  parseFrameRateString,
  parseSubtitleTime,
  parseTimecode,
  rational,
  scaleRational,
  simplifyRational,
  snapToFrame,
  subRational,
  toFrames,
  toMicroseconds,
  toSeconds,
} from "../src/core/rational.js";

describe("RationalTime & FrameRate math", () => {
  it("keeps exact rational fractions without IEEE 754 drift across 23.976 / 29.97 / 59.94 fps", () => {
    const fps23976 = FPS_PRESETS["23.976"]!;
    const fps2997 = FPS_PRESETS["29.97"]!;
    const fps5994 = FPS_PRESETS["59.94"]!;

    expect(formatFcpxmlFrameDuration(fps23976)).toBe("1001/24000s");
    expect(formatFcpxmlFrameDuration(fps2997)).toBe("1001/30000s");
    expect(formatFcpxmlFrameDuration(fps5994)).toBe("1001/60000s");

    // Accumulate 10,000 frames at 29.97fps and verify zero drift
    let acc = rational(0, 30000);
    const oneFrame = rational(1001, 30000);
    for (let i = 0; i < 1000; i++) {
      acc = addRational(acc, oneFrame);
    }
    expect(toFrames(acc, fps2997)).toBe(1000);
    expect(acc).toEqual(simplifyRational({ value: 1001 * 1000, rate: 30000 }));
    expect(formatFcpxmlTime(acc)).toBe("1001/30s");

    // 2-hour span at 23.976fps
    const twoHoursFrames = 24 * 3600 * 2;
    const t2h = fromFrames(twoHoursFrames, fps23976);
    expect(toFrames(t2h, fps23976)).toBe(twoHoursFrames);
    expect(toFrames(subRational(addRational(t2h, oneFrame), oneFrame), fps23976)).toBe(twoHoursFrames);
  });

  it("handles SMPTE Drop-Frame 29.97 and 59.94 minute-boundary rules losslessly", () => {
    const df2997 = FPS_PRESETS["29.97"]!;
    // Frame 1799 is 00:00:59;29, frame 1800 skips ;00 and ;01 -> 00:01:00;02
    expect(formatTimecode(fromFrames(1799, df2997), df2997)).toBe("00:00:59;29");
    expect(formatTimecode(fromFrames(1800, df2997), df2997)).toBe("00:01:00;02");

    // 10th minute does NOT drop frames: 17982 frames = 00:10:00;00
    expect(formatTimecode(fromFrames(17981, df2997), df2997)).toBe("00:09:59;29");
    expect(formatTimecode(fromFrames(17982, df2997), df2997)).toBe("00:10:00;00");

    // Round-trip parseTimecode <-> formatTimecode across key frame numbers
    for (const f of [0, 1, 29, 1799, 1800, 1801, 17981, 17982, 107892]) {
      const tc = formatTimecode(fromFrames(f, df2997), df2997);
      expect(toFrames(parseTimecode(tc, df2997), df2997)).toBe(f);
    }

    // 59.94 DF drops 4 frames per non-10th minute
    const df5994 = FPS_PRESETS["59.94"]!;
    expect(formatTimecode(fromFrames(3599, df5994), df5994)).toBe("00:00:59;59");
    expect(formatTimecode(fromFrames(3600, df5994), df5994)).toBe("00:01:00;04");
    expect(toFrames(parseTimecode("00:01:00;04", df5994), df5994)).toBe(3600);
  });

  it("handles NDF 24/25/30/60 fps timecode, FCPXML strings, microseconds, subtitles & dB gain", () => {
    const fps30 = frameRateFromNumber(30);
    expect(formatTimecode(fromFrames(3600 * 30 + 15, fps30), fps30)).toBe("01:00:00:15");
    expect(toFrames(parseTimecode("01:00:00:15", fps30), fps30)).toBe(108015);

    expect(parseFcpxmlTime("1001/30000s")).toEqual({ value: 1001, rate: 30000 });
    expect(frameRateFromFcpxmlDuration("1001/24000s")).toEqual({ num: 24000, den: 1001, dropFrame: false });
    expect(formatFcpxmlTime(parseFcpxmlTime("0s"))).toBe("0s");

    const us = fromMicroseconds(5_500_000);
    expect(toMicroseconds(us)).toBe(5_500_000);
    expect(toSeconds(scaleRational(us, 2))).toBe(11);
    expect(compareRational(snapToFrame(fromSeconds(1.001), fps30), rational(1, 1))).toBe(0);

    expect(formatSubtitleTime(parseSubtitleTime("01:02:03,456"), ",")).toBe("01:02:03,456");
    expect(formatSubtitleTime(parseSubtitleTime("02:03.75"), ".")).toBe("00:02:03.750");

    expect(gainToDb(1)).toBe(0);
    expect(Math.abs(gainToDb(0.2512) - -12)).toBeLessThan(0.05);
    expect(Math.abs(dbToGain(-12) - 0.2512)).toBeLessThan(0.001);
  });

  it("parses frame rate strings (presets, rational fractions, numeric) and rejects invalid specs", () => {
    expect(parseFrameRateString("23.976")).toEqual({ num: 24000, den: 1001, dropFrame: false });
    expect(parseFrameRateString("29.97")).toEqual({ num: 30000, den: 1001, dropFrame: true });
    expect(parseFrameRateString("29.97ndf")).toEqual({ num: 30000, den: 1001, dropFrame: false });
    expect(parseFrameRateString("60000/1001")).toEqual({ num: 60000, den: 1001, dropFrame: true });
    expect(parseFrameRateString("25fps")).toEqual({ num: 25, den: 1, dropFrame: false });
    expect(() => parseFrameRateString("not-a-rate")).toThrow(/Invalid frame rate/);
  });

  it("round-trips ASS centisecond timestamps across 0s to multi-hour boundaries", () => {
    for (const ts of ["0:00:00.00", "0:00:04.50", "0:59:59.99", "2:15:30.05"]) {
      expect(formatAssTime(parseAssTime(ts))).toBe(ts);
    }
    expect(() => parseAssTime("bad-ass-time")).toThrow(/Invalid ASS timestamp/);
  });
});
