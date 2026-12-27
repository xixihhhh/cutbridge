# Shot manifest · visual 1.0, dialogues 1, loss 1

[中文](README.zh-CN.md) · [Visual schema](1.0/visual.schema.json) · [Dialogue schema](dialogue/1/dialogues.schema.json) · [Loss schema](loss/1/loss.schema.json)

The three version numbers evolve independently. These MIT-licensed schemas and fixtures are maintained here while the exchange format is tested by multiple tools. Readers should preserve unknown producer fields, distinguish absent, null and zero values, and reject unsupported major versions. The kit uses local Draft 2020-12 files. It never fetches a media URI.

## Time and identity

- The visual profile describes a primary sequence. Normalize track aliases before export. An audio, subtitle or overlay row in a legacy shot array must be separated from the visual sequence and reported. Every track and shot ID is unique within its own namespace.
- Source and program windows are half-open. Use seconds for public shots, integer microseconds for dialogues and a rational video clock. NTSC is 30000/1001. Drop frame affects display only. Round absolute endpoints once. Constant playback uses source duration equal to program duration times speed, with at most 1 ms of legacy rounding. Preserve unknown speed curves as metadata and flag them for review.
- `dialogues` embeds the logical table. Its standalone representation is `dialogues.v1.json`. A project and `dialogueId` identify one original utterance. `identity: "local"` joins projections inside this version only. Never authorize reuse based on a generated key, SRT number, shot order or equal words.
- `shots[].subtitles[]` use edited program seconds. For a line crossing a cut, repeat its `dialogue_id`, assign zero-based `fragment_index` and clip each display to its shot. For example, [one 1.6–2.4 s line](fixtures/valid/cross-cut-2s/input.json) displays from 1.6–2 and 2–2.4. The logical line and SRT stay whole. An unbound legacy line entirely inside one shot may keep its original fields.
- `segments` records the program intersection and actual source interval for each known linear segment. Empty segments carry no binding evidence. Do not infer a recording order or issue duplicate work from fragments. After an edit recompute all affected clocks and review identities before reusing a sidecar.
- `loss.json` describes structural read-back. Pointers target the corresponding fidelity report. `review` requires inspection, `block` prevents automatic delivery. Original media, approval history and editable source timelines remain local. An audit does not certify commercial editor rendering.

## Run the kit

From the CutBridge checkout with Node 24, install the locked development dependencies and build once.

```sh
npm ci
npm run build
npm run test:spec
node spec/shot-manifest/kit/runner.mjs --revcut ../revcut/dist/index.js --junit results.xml
```

The last command optionally loads a trusted, already built RevCut module supplied by the operator. Fixtures cannot select code or commands. The kit checks 16 named vectors, each with a counterexample, including [four cycles](fixtures/valid/roundtrip-4x/expect.json), mixed tracks, an NTSC timeline near two hours and media replacement. It compares structural errors, expected review states, raw extension values, full cues, fragment clocks and read-back counts. Four invalid inputs stop before adapter dispatch. The other twelve can be checked against RevCut. JSON on stdout distinguishes an adapter that was not run. A failed assertion exits nonzero.

To add an adapter, read the public JSON pairs below `fixtures/` as data. Return logical cue text, identity, integer bounds and duration from your own reader, and compare them against each successful projection. Keep negative inputs in the test set. Use `shasum -a 256 -c checksums.sha256` from this directory to verify the versioned schemas, fixtures and kit.
