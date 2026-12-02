# kbSequencer — Push Kick + Bass Sequencer (M4L)

Spec: [Push Kick + Bass Sequencer (M4L) — Spec v1](https://claude.ai/artifact/721EGx12jMoBPRVUgvnkLW)

## Layout

| Path | What |
|---|---|
| `src/main.js` | Main device logic: Push takeover, pad UI, storage |
| `src/seq_model.js` | Sequence data model + save format (pure JS, tested) |
| `src/display.js` | Push 3 screen drawing (Live 13), bundled as `kbSequencerDraw.js` |
| `src/kbTakeover.js` | Step 1 takeover test logic (kept as a reference) |
| `device/` | **Generated** — `kbSequencer.amxd` + one bundled `kbSequencer.js` and its screen script `kbSequencerDraw.js` (and the takeover test). Don't edit. |
| `device/kbLane.amxd` + `kbLane.js` | Receiving-track device: plays one lane (Kick/Bass) of the sequencer with the same Group (holding early-sent notes 25 ms so they land on the grid), sends that lane's CC locks as MIDI CCs and modulates the parameters mapped to them |
| `src/kbLane.js` | kbLane's CC slot mapping (device view and Push) |
| `docs/push3-notes.md` | Confirmed Push 3 control names and pad orientation |
| `tools/build.py` | Bundles src/ into device/ and generates the .amxd/.maxpat files |
| `tools/test_model.js` | Model tests (run with osascript, no Node needed) |

Each device is just two files, the `.amxd` and its `.js` (kbSequencer has a
third, `kbSequencerDraw.js`), kept in the same folder. Build and install into the User Library folder in one go:

```bash
python3 tools/build.py --install "$HOME/Music/Ableton/User Library/m4l devices"
```

```bash
osascript -l JavaScript tools/test_model.js "$PWD/src/seq_model.js"
```

### Push 3 standalone ✅

Every build also writes **frozen** copies to `device/frozen/`: each `.amxd`
with its `.js` packed inside, so one file per device. `--install` copies
them into a **Push standalone** subfolder of the install folder. Use those
on Push in standalone mode, where a loose `.js` can't be copied along: drag
`Push standalone/kbSequencer.amxd` and `kbLane.amxd` (or a Set using them) to
Push in Live's browser. Keep developing with the unfrozen pair; the frozen
file is a snapshot, so rebuild after each change. Don't load a frozen copy
and the installed unfrozen one in the same Set (same names).

### Finding Push

The devices take the control surface whose type is Push / Push2 / Push 3
(any slot), else the first one with "push" in its type that isn't a hack.
Other Remote Scripts with "push" in the name, such as push-hack's
**PushHack**, are skipped (it used to win from an earlier slot: no takeover,
Push showing the default banks). Every surface's type is printed to the Max
Console. On Push 3 standalone, push-hack's display/MIDI hook can still block
Push's input to Live while its filter is on.

## Step 1 — Push takeover test ✅

Confirmed on Push 3: grab, release, pads, encoders, touches, display
buttons and Delete all work. Details in `docs/push3-notes.md`.

## Step 2 — Step data and storage ✅

The sequence (2 lanes × 512 steps, p-locks incl. CC locks, settings, loop) lives
in `seq_model.js`. It is saved as a flat number list in a hidden
`[pattr kbData]` blob parameter, which Live stores with the Set and with
device presets.

A minimal pad UI is included so you can enter data by hand:

| Push | Does |
|---|---|
| Rows 1–4 | 32 steps of the viewed page. Tap empty → trig, lit → mute, muted → unmute |
| Hold Delete + tap step | Wipe the step |
| Select + page pad (rows 5–6) | View that page |
| Lower display buttons 1 / 2 | Toggle kick / bass lane (both allowed) |

Device buttons: **testfill** (writes a known pattern on pages 1–2),
**dump** (prints the sequence to the Max Console), **clearall**,
**palette 0** / **palette -1** (palette test on/off, see below), **rescan**.

### Test

1. Drag `device/kbSequencer.amxd` onto a MIDI track and select the track.
2. Enter some steps on Push on two different pages and both lanes, mute one, wipe one.
3. Click **dump**: the console shows what you entered.
4. Save the Set, close it, reopen it. Select the track: the pads show the
   same steps, and **dump** prints the same thing. The console should show
   `kbSequencer: restored N kick + M bass trigs`.
5. Also try: **testfill** → save → reopen → **dump** (includes p-locks and
   loop range that the pads can't enter yet).
6. Duplicate the track: the copy should carry the same sequence.

### Palette test (for the final colours)

**palette 0** shows palette indices 0–63 on the grid (top-left = 0,
left→right, top→bottom); **palette 64** shows 64–127. Pressing a pad prints
its index. Send back the indices you want for orange (kick), blue (bass),
purple (both), a dim orange / dim blue (muted), white and two greys.
**palette -1** returns to the sequencer.

## Step 3 — Playback ✅

Max runs all JavaScript in its low-priority thread, so notes are **not** sent
from the script. The patch does the timing: a `metro 16n @quantize 16n` on
Live's transport reads the song position each 1/16, looks up that step's
events in a `[coll]`, and sends them through `makenote` → `midiformat` →
`midiout`. The script keeps the coll filled 4 steps ahead (≈400 ms at
150 BPM) and refreshes it on every edit.

Lanes reach other tracks through **kbLane** (Max `send` / `receive`), not
MIDI From routing. Give each kbSequencer its own **Group** (a duplicated
track keeps the same Group — change it). The sequencer's own track output
still carries both lanes on channels 1 and 2. Lane timing: see **Lane
timing (v0.26)** below.

What plays: trigs on the kick lane (channel 1, note 60 = C3) and bass lane
(channel 2, the step's note), skipping muted steps, applying probability,
velocity and length (default: velocity 100, 0.875 of a step). The pattern is
locked to the song position and loops over the loop pages (page 1 by
default; testfill sets pages 1–2). The playhead step shows white on Push.

Not yet: swing, microtime, conditions, fill, retrig, accent, slide/tie,
mono note cutting, CC locks (later build steps).

### Test

1. Make two other MIDI tracks. Put **kbLane** first on each, then the
   instrument: Lane **Kick** on one, **Bass** on the other, both Group 1
   (= the sequencer's Group). Leave **MIDI From** empty — nothing is routed
   through Live: Live drops the MIDI channel when routing one track into
   another, so each lane goes straight to its kbLane via Max send/receive.
2. Drop in the new `kbSequencer.amxd`, click **testfill**, press Play in Live.
3. Expect four-on-the-floor kick (one beat silent: step 13 is muted) and an
   offbeat bass line, looping every 2 bars. The white playhead moves on Push.
4. Enter or mute steps while it plays: the change is heard within a step or two.
5. Start playback from a different bar: the pattern stays aligned to the bar.
6. Change tempo: timing follows.

## Step 4 — Pad UI ✅

| Push | Does |
|---|---|
| Rows 1–4 | 32 steps of the viewed page (tap / Delete + tap as before; new bass trigs use the brush note) |
| Rows 5–6 | 16 page pads, always lit. Normal mode: page under the playhead = green, viewed = white, other loop pages = mid grey, the rest = dim grey. Performance mode uses lane colours instead (see Performance mode) |
| Hold a page pad + press another | Loop from the first page to the second (sets both lanes' Length to those pages) |
| Long-press a page pad (½ s, alone) | Loop just that page, on release (not if an encoder was turned: that's a page lock) |
| Tap a page pad (or Select + page pad) | View that page for editing without changing the loop; turns follow off |
| Rows 7–8 | Note keyboard: 16 notes of Live's scale (bottom row lower). Root = blue, others = dim white, brush = bright white; all dim when only kick is selected |
| Tap a note pad | Makes it the brush note and auditions it (kick only: auditions the kick) |
| Octave up / down | Shift the keyboard (lit while it can move further) |
| Tap the playing (green) page pad, or Shift + any page pad | Follow mode back on (tapping another page turns it off). No dedicated button since v0.8.2 |

Colours are still placeholders: use **palette 0** / **palette 64** to pick
indices, and send them back.

## Step 5 — Step gestures ✅

| Push | Does |
|---|---|
| Press an empty step | Creates the trig straight away (bass: brush note), so you can keep holding it to edit |
| Tap a lit / muted step | Mutes / unmutes it **on release**, only for a quick tap (under 0.3 s) |
| Hold a step + turn an encoder | Releasing is no longer a tap: the step is not muted (the encoder sets p-locks in step 7) |
| Hold step(s) + tap a note pad | Sets or replaces the held bass steps' note (brush unchanged); the keyboard shows the held step's note in bright white |
| Hold Delete + tap a step | Wipes it (on press) |
| Shift + tap a step (any page) | End step: the selected lanes' loop ends on that step (sets their Length, counted from the loop's start page). A step before the start page moves the start there; the other lane keeps its end. The step itself isn't changed |
| Hold Mute + tap a lane button (Kick / Bass) | Prints that lane's mask into the other lane as mutes (see Negative mask) |
| Hold Mute + tap a page pad | Un-mutes every step on that page for the selected lanes (p-locks untouched; view and loop unchanged). One Undo |
| Hold Delete + tap a page pad | Wipes every step on that page (trigs, notes, p-locks) for the selected lanes; the loop is unchanged |

Follow mode pauses while a step is held, so the page doesn't change under your finger.

## Undo / redo

Step edits aren't Live parameters, so Live's own undo can't see them. The
device keeps its own history (last 50 edits; a page wipe, testfill or
clearall counts as one edit):

| Push | Does |
|---|---|
| Undo | Undo the last sequencer edit (lit while there is something to undo) |
| Shift + Undo | Redo |

This only applies while the sequencer has Push. When it releases Push,
Undo is Live's again. Loading a Set or preset starts a fresh history.
The device also has **undo** / **redo** buttons.

## Copy / paste

Uses Push's **Duplicate** button, like Push itself: while Duplicate is held,
the first pad you touch is the source and every pad after it is a paste
target. Releasing Duplicate forgets the copy. Copies take the selected
lanes, with notes, mutes and all p-locks.

| Push | Does |
|---|---|
| Hold Duplicate + tap a step | Copy that step |
| Hold Duplicate + hold a step + press another step | Copy the range between them |
| …then tap a step (Duplicate still held) | Paste starting there. A range runs on into the next page if needed |
| …tap a page pad (step copy) | View that page, to paste onto another page |
| Hold Duplicate + tap a page pad | Copy the whole page |
| Hold Duplicate + hold a page pad + press another page pad | Copy that range of pages |
| …then tap other page pads | Paste the page(s) starting there. Pages past page 16 are dropped |

A paste replaces the target exactly (empty steps in the copy clear the
target). The Duplicate light is on while something is copied. Each paste is
one Undo.

## Step 6 — Encoders and banks ✅

Push's encoder row can't be custom-drawn (Live 13 adds a screen in the
middle, see Push screen), so the device has small **display
parameters** (one per value an encoder edits) and **one Push bank**, which
the script rewrites with `live.banks` to hold the 8 that matter right now.
The encoders stay grabbed and edit the sequence directly; the script sets
the display parameters only so Push shows the values. Push must be showing
kbSequencer (Device mode, device selected) to see the bank.

**Live 13 works differently** (one Push bank per kbSeq bank, picked on
Push's own lower row; see Device focus and banks on Live 13). The table
below is Live 12.

| Context | Display buttons 3–8 (the row under the knobs) | Encoders |
|---|---|---|
| Nothing held | 3 **Settings**, 4 **Kick Euclid**, 5 **Bass Euclid**, 6 **CC Map**, 7 **Device** (8 free) | Edit them (one Undo per turn) |
| Step or page held | 3 **Step**, 4 **Retrig**, 5 **Rt Chance**, 6 **More** (Fill, Cond: not played yet), 7 **Slide**, 8 **CC Locks** | Show and lock the held step's values |

- Settings: Kick Ch, Bass Ch, Kick Note, Bend, Scale (follow), Swing, Refresh (turn: the kbLanes report their CC slot mappings again), **Takeover** (encoder 8).
- **Takeover**: Off / Track selected (default: only while kbSequencer's track
  is selected) / Always. A real device parameter, saved with the Set and
  also in the device view (it replaces the two old takeover toggles). When
  the device lets go of Push (Off, or its track not selected), Push shows
  the device's **Settings** bank, so turning encoder 8 on Push (Device mode,
  kbSequencer selected) turns takeover back on. Always: only use it with one
  kbSequencer in the Set, or they fight over Push. While released, Push can
  also turn the other Settings knobs, but those don't change anything.
- CC Locks: the held step's CC value per slot (0–127). These encoders are **fine by default** (one value at a time); **Shift + turn = coarse** (8 at a time).
- CC Map: pick each slot's mapped parameter on Push (see CC lock slots).
- Device: **Group** (encoder 1: the device's Group, 1–16, saved with the Set; the kbLanes report again for the new group) and **Rescan** (encoder 2: turn to let go of Push and grab it again, the same as the device's rescan button; shows Done for a second). Use Rescan when takeover stops responding.
- Step: Note, Velocity, Length (retrig's LEN list: 0.125 … 128 steps, INF), Micro (1/24 step), Prob, Accent, Slide, Tie.
  Note and Slide are hidden when bass isn't selected.
- More: Retrig, Rt Rate, Rt Fade, Fill, Cond.
- CC Locks shows the lane of the held trig (else the first selected lane).
- **Shift + turn = fine adjust**: 4× the turning per value, and never more
  than one value per encoder message (works for step locks and settings;
  menus are unaffected). Short menus (up to 4 items, e.g. Layer) always move
  one item at a time.
- **Jog wheel** (Live 12): turn to step to the next / previous bank in the current context (one bank per click, no wrap-around); nudging it left / right does the same. Picking a bank while holding a step doesn't mute it on release. On Live 13 the jog wheel stays Push's.
- The last bank picked in each context is remembered. The selected bank's
  button is bright, the other available ones dim.
- The first 6 encoder messages are printed to the Max Console
  (`encoder raw …`), to check the format Push sends.

## Step 7 — P-locks ✅

| Push | Does |
|---|---|
| Hold step(s) + turn an encoder | Locks that parameter on the held steps (selected lanes); the value moves on screen |
| Hold step(s) + Delete + touch an encoder | Clears that parameter's lock (the default plays again) |
| Hold a page pad + turn an encoder | Page lock: every trig on the page (muted ones too) jumps to the first trig's value, then they move together |
| Hold a page pad + Delete + touch an encoder | Clears that lock on every trig of the page |
| While holding a step or page pad, tap Delete once | Clear mode latches (Delete lit) until you let go of the pad: touch encoders to clear their locks, no need to keep Delete held |

- A page pad shows the page's values on Push after ⅓ s of holding (or at the
  first turn), so quick taps don't flicker the screen.
- Page pad on its own is now judged on release: quick tap = view, long hold =
  loop that page, any turn or touch = page lock only.
- After a page lock, any single step can still be overridden.
- One Undo takes back one encoder turn (edits within 0.6 s are grouped).
- Playback already uses velocity, length and probability locks; accent,
  slide, tie, retrig, microtime and CC locks now play too (later steps);
  fill and condition are stored and shown but don't play (nice to have).
- The first 4 touch messages are printed to the Max Console (`touch raw …`).

## Retrig (from retrig-m4l)

Every retrig control from [retrig-m4l](../retrig-m4l) as per-step p-locks,
on two banks while a step (or page) is held:

| Display button | Bank | Encoders |
|---|---|---|
| 4 | **Retrig** | RTRG, RATE, Length (LEN), VFAD, CRV, PROB, TRATE, GLIDE |
| 5 | **Rt Chance** | PROB, LOCK, PMODE, VOICES |

(The **More** bank keeps Fill and Cond.) Values, defaults and behaviour
follow retrig-m4l's REQUIREMENTS.md:

- **Length** is one value for both: a plain note's gate and a retrig
  burst's LEN, from retrig's list (0.125 … 128 steps, INF). It's on the Step
  bank and in the LEN slot of the Retrig bank (same value). Default 0.875
  (7/8 of a step), so raise it when turning RTRG on. A plain note at INF is
  held until the lane's next note. Sets saved before v0.8.1 are converted to
  the nearest entry.
- **RTRG** on makes the step a burst: hits at RATE (1/1 … 1/80) for Length.
  Hit 0 is the step itself. Each hit is held until the next one.
- **VFAD / CRV**: velocity fade from the step's velocity, landing exactly on
  the last hit; CRV blends linear → exponential. No fade with INF.
- **PROB / LOCK / PMODE**: Repeats = each repeat rolls (first hit always
  plays); Burst = one roll for all repeats; Note = one roll decides if the
  step plays at all. LOCK ignores PROB. The step's own Prob is rolled first.
- **TRATE / GLIDE**: speed fade from RATE to TRATE over GLIDE steps (even
  ratio per time), then holds TRATE. 256-hit cap with TRATE on and finite LEN.
- **VOICES**: Mono = the next note on the lane cuts the burst (INF runs until
  then). 2–8 = bursts overlap; a new note stops the oldest only when that many
  are running. Every note counts, read from the new step (plain steps default
  to Mono, so they cut).

Timing: bursts are worked out ahead by the script (deterministic, so
refills give the same rolls) and each hit is held in a `[pipe]` until its
time inside the step, in Max's high-priority thread. Bursts never reach back
past where playback started. Stopping the transport drops waiting hits.

Not carried over: retrigs while the transport is stopped (there's nothing
to play by hand here), Shift for fine encoder steps. Lane defaults for the
retrig controls can't be edited yet (same open question as the other step
parameters).

## Slides, ties and mono lanes

| Slide bank (button 7) | Values | Default | |
|---|---|---|---|
| Slide | Off / On | Off | Bass: this note slides into the lane's next unmuted step, if that step starts before the note ends (its Length). A step after that plays as a normal note |
| Tie | Off / On | Off | Holds into the next step; on bass it jumps to that step's pitch with no glide |
| Sl Time | 0–200 % | 100 % | Glide time as a % of the gap to the next note. ≤ 100 %: waits, then glides over the last part of the gap and lands on the next note's beat. > 100 %: starts at once and arrives late |
| Sl Curve | −100 … +100 | 0 | −100 fast start, 0 straight, +100 slow start |

- Slides are pitch bend on the bass channel (14-bit, a message every 5 ms while gliding). Set the instrument's pitch-bend range to **Bend** in Settings (default ±24 semitones, up to ±96). A target further than that plays as a new note.
- The connected step gives only its **note** and its own **Slide / Tie** (so chains continue: A → B → C is one held note). Its velocity, Length, retrig, CC and other locks don't apply.
- The **first note** of a chain sets velocity, Sl Time, Sl Curve and **Length**: the whole held note lasts the first note's Length from its start (a short Length ends before the slide is heard; the next new note still cuts it).
- The bend returns to centre right before every new bass note.
- Retrig steps don't slide. Kick has Tie (holds the note) but no Slide.
- Lanes are **mono**: a new note cuts the previous one (unless Slide/Tie connects them, or a retrig VOICES setting above Mono lets them overlap).

## Presets (v0.17)

16 preset slots: stored copies (snapshots) of the pattern. You always edit
and hear the **working pattern**; a slot only changes when you save, paste
or clear it.

| Push | Does |
|---|---|
| **Shift + Octave Up** | Note keyboard ⇄ preset display (bottom two rows: top row slots 1–8, bottom row 9–16) |
| Tap a slot | Loads it at the **next bar**, keeping the song position (stopped: at once). An empty slot loads an empty pattern |
| **Shift + tap a slot** | Saves the working pattern into that slot (overwrites) |
| Duplicate + slot, then tap other slots | Copies that slot to them |
| Delete + slot | Clears that slot |

- A preset holds the pattern: steps, notes, mutes, all locks, loop pages,
  Lengths, Euclid settings, lane defaults and the live masks. Channels, kick
  note, bend range, scale follow, swing and Group stay global.
- The **active** slot (last loaded or saved) is white; with unsaved edits
  it shows colour 9 (placeholder) and Push's screen shows e.g. "P3* Settings".
  Queued load = green, slots with a pattern = mid grey, empty = dim grey.
- Loading replaces the working pattern. Every load, save, paste and clear is
  one Undo step: Undo right after a load brings back unsaved edits.
- A load needs the 4 queued steps: tapping in the last steps before a bar
  still lands on that bar (the steps before it keep the old pattern).
- Performance mode page choices stay when a preset loads.
- Saved with the Set and with device presets (save format v5). Sets saved
  before v0.17 load as the working pattern with all slots empty.

## Performance mode (v0.16)

Loop pages live, one tap each, without touching the sequence.

| Push | Does |
|---|---|
| **Shift + Octave Down** (or **Shift + jog wheel press**, Live 12) | Performance mode on / off. The bank title shows "PERF" first |
| Page pad (performance mode) | The **selected lanes** loop that page: all 32 steps, each lane's Length ignored |
| Hold a page pad + press another | The selected lanes loop the range between them |

- A switch lands on the **next beat** (quarter note) and **keeps the
  position**: the step inside the page follows the song position, so at
  step 13 of page 2 the switch continues at the same bar position on page 5.
  A switch is always at least one step ahead (the next steps are already
  queued), so tapping just before a beat lands on the beat after.
- Stopped: the switch is immediate. Starting playback plays the latest
  choice from the start.
- Kick and Bass can loop different pages: select one lane, tap a page.
- Turning it off returns to the normal loop and Lengths at the next beat,
  in step with the song position. Nothing is saved: the loop, Lengths and
  sequence never change, and a reopened Set starts in normal mode.
- Page pads switch to **lane colours** (both lanes always shown): a lane's
  playhead page = bright kick orange / bass blue / purple when both; the
  rest of a lane's looping range = the dim version (a lane that hasn't
  picked a page shows the normal loop); queued switch = green; viewed =
  white; other pages = dim grey. Normal mode uses greys, white and green,
  so the two modes never look alike.
- Everything else works as usual (steps, locks, banks, jog wheel, undo).
  Delete / Select / Shift / Mute / Duplicate + page pad keep their normal
  meaning; holding a page pad for a page lock isn't available while
  performance mode is on.

## Step 9 — CC lock slots ✅ (v0.22; macro locks before that)

Each lane has 8 **CC lock slots**. A lock is a CC value **0–127** per step.
Every note sends all 8 slots of its lane (the locked value, or the lane
default **64** on an unlocked step), just before the note on the same path, so
they arrive in order with it. kbLane does two things with each slot:

1. **MIDI CC out** to the devices after it: slot N goes out as the CC number
   set in kbLane's row N (default 20–27), on the lane's channel. Plugins and
   hardware can learn them, and a track recording kbLane's output **records
   them into the clip**.
2. **Modulates a mapped parameter** (any parameter on the track, Rack macros
   included) with `live.modulate~`: CC 0 = **Min**, **64 = halfway**, 127 =
   **Max** (% of the parameter's range, default **−100 / +100**, so 64 = no
   change), as an offset added to the parameter's knob. The knob stays
   hand-turnable and automatable, and an unlocked step (64) plays it alone.

- **Clips drive it too:** CCs arriving at kbLane's MIDI input (a recorded
  clip, a controller) with a slot's CC number move that slot's mapped
  parameter the same way. So a recorded pattern plays back with its locks.
- **Mapping in the device view:** click **map N**, then click any parameter
  in Live; **clear N** unmaps.
- **Mapping on Push:** Settings context (nothing held), display button 6
  **CC Map** (Live 13: the CC Map bank in Push's bank list). Encoder N steps slot N's target through every parameter of the
  devices after kbLane on the first selected lane's track (Racks: their
  chains too); turning back to the start unmaps. The knob shows **Macro
  1–16** for a macro of a Rack on the track itself, **other** for any other
  parameter, **-** when unmapped; the bank title shows the full name
  ("Bass 3: Rack › Cutoff"). One parameter per detent.
- **Default:** a kbLane with nothing saved (new, or from a Set made before
  v0.22) maps slots 1–8 to the macros of the first Rack after it, as the
  old macro locks did.
- Lock values in the **CC Locks** bank (step or page held, button 8): fine
  by default (one value per detent), **Shift + turn = coarse** (8 at a
  time). Clearing, page locks, copy/paste, undo and delete work as for every
  lock. Euclid hits send the lane defaults.
- Not sent on a muted step, a failed probability roll or a step a slide
  connects into; a retrig burst sends them once, with its first hit.
  Transport stop returns every mapped parameter to its knob.
- Mappings are saved with the Set as parameter positions (track / device /
  parameter): moving the target device breaks a mapping ("(missing)"), map
  it again.
- Older Sets: macro locks load as the CC value that gives the same offset
  with the default range (offset 0 → 64, +64 → 96, −127 → 0), presets
  included (save format v7).

## Step 10 — Microtime ✅

**Micro** (Step bank) moves a step's note off the grid in 1/24-step
amounts, −12/24 to +12/24 (half a step either way). Everything that belongs
to the note moves with it: its CC locks and bend reset, retrig hits, the
Length (counted from the moved start) and slide timing (glides are measured
from the moved start). Steps a slide connects into stay on the grid.

- An early note (negative Micro) plays in the step before. On the step where
  play starts it plays at once, since nothing ran before it.
- On a mono lane an early next note cuts the current one sooner; two notes
  landing at the same moment play once.

### Nice to have (not built)

- **Fill**: a step plays only while a Fill button is held.
- **Condition**: Elektron-style trig conditions (1st, 1:2, 3:4…).

Both are already stored and shown in the **More** bank, so patterns that
use them keep their values; they just don't change playback yet.

## Euclidean generator and lane Length

Each lane has its own **Length** (1–512 steps, counted from the loop's
start page; any number, not only whole pages) and its own **Euclid** layer:
a generated pattern kept apart from the manual steps.

| Bank (nothing held) | Encoders |
|---|---|
| 5 **Kick Euclid** | Length, Steps, Pulses, Rotate, Layer, Velocity, Follow |
| 6 **Bass Euclid** | Length, Steps, Pulses, Rotate, Layer, Velocity, Follow, Note |

- **Steps** (1–64): the pattern length. It repeats through the lane and
  restarts with each pass of the Length, so Steps ≠ Length gives
  polyrhythms. **Follow** On makes Steps equal the lane's Length (and
  track it as Length changes), so the pulses spread over the whole lane;
  the Steps value is kept for when Follow is off. **Pulses** are spread as evenly as possible over Steps
  (first hit on the first step); **Rotate** shifts them later.
- **Layer**: what plays on that lane: **Manual**, **Euclid** or **Both**
  (default). In Both a manual step wins over a Euclid hit on the same step,
  with its locks; a muted manual step silences the hit there.
- Euclid hits play with the Euclid Velocity (and Note on bass) and the
  lane's defaults for everything else. They have no locks of their own.
- Pads: Euclid hits on steps with no manual step show in a dimmer lane
  colour (`col euKick / euBass / euBoth <index>` to tune). Page pads count
  them as trigs. Each lane has its own playhead.
- **Shift + Duplicate: Print.** Writes the selected lanes' Euclid hits
  (over each lane's Length) onto the manual steps. A hit on an existing
  step un-mutes it and takes the Euclid note (bass), keeping its locks; a
  new step gets the Euclid velocity. Steps without a hit are left alone.
  One Undo.
- **Negative mask.** Two ways, per lane (Kick masks bass, Bass masks kick):
  - **Live: Shift + lane button** turns that lane's mask on/off (the lane
    button shows the mask colour while on). During playback the other
    lane's new notes don't start on steps where this lane plays a note
    (after its probability), so it is exact on every pass even when the
    Lengths differ. Nothing is written; saved with the set.
  - **Print: hold Mute + tap a lane button** writes the mask into the other
    lane as mutes: a step is muted if this lane plays on it in any pass of
    the combined cycle (the two Lengths' LCM, lined up from the song start
    as playback does). Manual trigs are muted, never deleted, and keep
    their p-locks. A Euclid hit gets a muted manual step on top, which
    silences it in the Both layer (not in the Euclid layer). One Undo.
- Setting a page loop (long-press or two page pads) sets both lanes' Length
  to those pages. The loop's last page follows the longer lane. Follow
  mode follows the first selected lane.
- Saved in the set (save format v3; older sets load with Length = their
  loop pages).

## Push screen (Live 13) ✅ (v0.24)

On Live 13 (beta) kbSequencer draws in the middle of Push 3's display, the
strip between Push's encoder row and the button labels, using Live 13's
Custom Device Display API (`[live.push]`). It shows while Push is showing
kbSequencer (Device mode); Push clears it on other devices and the script
redraws it when kbSequencer is shown again. The encoders switch to small
values with no dials, so the middle is free. Redraws are coalesced (20 ms).

| Bank | Screen |
|---|---|
| Kick / Bass Euclid | One cycle of the lane's pattern, then the lane's viewed page; info line: steps, pulses, rotate, layer |
| Retrig (step held) | The held step's burst: time across, velocity up, chance-skipped hits dimmer |
| Slide (bass step held) | The pitch path from the held note to the next, with Sl Time and Sl Curve |
| CC Locks | One bar per encoder (64 = centre line), bright when locked, with the mapped parameter names |
| Anything else | Both lanes' 32 steps of the viewed page: trigs, muted (dim), locked (mark), Euclid hits (outline), outside the lane's Length (dash), playhead and held steps, page n/m |

Percent-style values (Swing, Prob, Rt Fade, CRV, PROB, Sl Time) show as
plain numbers on Push. On Live 12 and earlier the screen is skipped
(`[live.push]` doesn't exist there; the Max Console says `no device
display`) and everything else works as before. Works on Push 3 standalone
with the frozen copy.

## Device focus and banks on Live 13 ✅ (v0.25)

On Live 13 Push moves between a track's devices with the jog wheel, so
kbSequencer only takes Push while you're **inside** it, the way Looplet
does:

| Push | Does |
|---|---|
| Turn the jog wheel to kbSequencer | Shows it (screen, Push's own device names on the display row); Push keeps every control |
| **Press the jog wheel** | Go into kbSequencer: it takes the pads, encoders and buttons |
| **Nudge left**, or display button 1 (Push's Back) | Step out: Push gets everything back |
| Show another device, select another track, switch the device off | Out as well |

- Push reports "inside" itself (`view_state` ButtonsVisible), so whatever
  Push treats as going in or out is followed.
- **The jog wheel always stays Push's** (taking even its turn stops Push's
  nudges and press).
- **Display buttons (row under the knobs):** 1 = Push's Back, **2 = Kick,
  3 = Bass** (Shift / Mute combos as before), 4–8 stay Push's.
- **Banks are Push's own:** one Push bank per kbSeq bank, in this order:
  Settings, Kick Euclid, Bass Euclid, Step, Retrig, Rt Chance, Slide,
  CC Locks, CC Map, Device, More. Pick one with **Push's lower display
  row or a jog wheel turn**; the device follows Push's bank (BankIndex).
- **Holding a step:** on a settings bank (Settings, Euclid, CC Map, Device)
  the Step bank opens; on a step bank (Step, Retrig, Rt Chance, Slide,
  CC Locks, More) that bank stays. The shown Push bank keeps its name on the
  lower row; the bank title at the start of the screen's info line shows
  what the encoders edit.
- A step bank picked with nothing held shows its names; the encoders do
  nothing until a step is held ("hold a step to edit").
- **Performance mode:** Shift + Octave Down.
- Push bank names never change (renaming the shown bank sends Push to an
  empty bank, "No parameters mapped"); only their parameters do. The
  device's **Group** box is Stored Only (saved, not automatable), otherwise
  Live adds an extra Push bank for it. A second check a second after setup
  deletes any extra banks (e.g. an older bank list from a saved Set).
- Live 12 is unchanged: takeover follows the selected track, banks on
  display buttons 3–8 and the jog wheel.

## Lane timing (v0.26) ✅

MIDI sent to a device on **another track** and played there lands on that
track's audio-buffer edges: up to one buffer late (10.7 ms at 512 samples /
48 kHz), in a repeating pattern (measured: the sequencer's own output was
on the grid, kbLane's slid later step by step and snapped back). A
`[pipe]` on the receiving track, however, places notes on the exact sample.
So:

- Every step, kbSequencer sends the lanes' **next** step (notes, CC locks,
  bass bends) **25 ms early** on `kbLanesLead`; kbLane holds it 25 ms in a
  `[pipe]` and it plays on the grid. The script fills a second coll for
  this; the step after Live's loop end is the loop start (Live's `loop`,
  `loop_start`, `loop_length`).
- A step that couldn't be sent early (the **first step after Play**, a
  jump) goes out at once on `kbLanesNow`, unheld. Each tick checks that a
  step never goes both ways.
- Known: the first note after Play is still about 25 ms late on the lanes
  (expected at most about a buffer; not fully explained yet). Edits reach
  the lanes one step later than the sequencer's own output.
- 25 ms covers buffers up to 1024 samples at 44.1 kHz.
- kbSequencer and kbLane **must be the same version**: an older kbLane
  listens on the old channel and plays nothing.

## Next (probable): 8 tracks — not started

Planned, not built yet:

- **8 tracks**, each a **trig track** (like Kick) or a **note track** (like
  Bass), each with its **own Euclid generator**.
- The 8 display buttons under the knobs select tracks, including button 1
  (now Push's Back, so nudge left would be the only way out of the device).
- **Masks between any two tracks:** pick a source track and a destination
  track (live mask and printed mask).
- Work needed first: the lane type is fixed by position in the code today
  (0 = kick, 1 = bass), the save format holds 2 lanes (needs v8 and loading
  old Sets as tracks 1–2), and every edit re-encodes the pattern and all 16
  presets for undo and saving (about 4× the data with 8 tracks), so undo /
  saving gets reworked before the model grows.
- Open questions: what a trig track sends (fixed note or per-step note),
  type changes on tracks with data, defaults (channels, types), pad layout
  (one focused track on the step pads), Shift / Mute + track button combos,
  Live 12 support, masks (several sources, chains), bank layout (one Euclid
  bank and a Track bank for the focused track), per-track Length and
  performance mode, preset scope, standalone CPU, screen layout, kbLane's
  Track 1–8 menu.

## Button combos

Every Push gesture in one place. Keep this list up to date when a feature
adds or changes one. Details are in the sections above.

### Steps (rows 1–4)

| Combo | Does |
|---|---|
| Press an empty step | Creates a trig (bass: the brush note); keep holding to edit it |
| Tap a lit step | Mute / unmute (on release, quick taps only) |
| Hold step(s) + turn an encoder | P-lock the held steps (Shift + turn = fine; CC locks: fine by default, Shift + turn = coarse) |
| Hold step(s) + tap a note pad | Set the held bass steps' note |
| Hold step(s) + Delete + touch an encoder | Clear that lock (a single Delete tap latches clear mode) |
| Delete + tap a step | Wipe the step |
| **Shift + tap a step** | End step: the selected lanes' loop ends there |
| Duplicate + tap a step, then tap others | Copy the step, paste it |
| Duplicate + hold a step + press another | Copy that range |

### Page pads (rows 5–6)

| Combo | Does |
|---|---|
| Tap a page pad (or Select + page pad) | View that page; follow off |
| Tap the playing page, or **Shift + page pad** | Follow on |
| Long-press a page pad (½ s) | Loop that page |
| Hold a page pad + press another | Loop that range of pages |
| Hold a page pad + turn an encoder | Page lock (Delete + touch = clear it) |
| Delete + tap a page pad | Wipe the page (selected lanes) |
| Mute + tap a page pad | Un-mute every step on the page |
| Duplicate + page pad, then tap others | Copy page(s), paste them |
| Performance mode: tap / hold + press | The selected lanes loop that page / range from the next beat |

### Note keyboard / presets (rows 7–8)

| Combo | Does |
|---|---|
| Tap a note pad | Brush note + audition |
| Octave Up / Down | Shift the keyboard |
| **Shift + Octave Up** | Note keyboard ⇄ preset slots |
| Tap a slot | Load it at the next bar |
| Shift + tap a slot | Save into it |
| Duplicate + slot, then tap others | Copy the slot |
| Delete + slot | Clear the slot |

### Buttons and encoders

| Combo | Does |
|---|---|
| Display button 1 / 2 (Live 13: 2 / 3) | Select Kick / Bass (one stays on) |
| Display buttons 3–8 (Live 12) | Pick the bank (Settings / Euclid / CC Map / Device banks, or the held step's banks) |
| Push's lower display row / jog wheel turn (Live 13) | Pick the bank (Push's own bank list) |
| **Jog wheel press** / **nudge left** (Live 13) | Go into kbSequencer (takeover) / step out |
| Display button 1 (Live 13) | Push's Back: step out |
| CC Map bank: turn encoder N | Pick slot N's mapped parameter (first selected lane) |
| Jog wheel turn / nudge (Live 12) | Next / previous bank |
| **Shift + Octave Down** (Live 12 also: **Shift + jog wheel press**) | Performance mode on / off |
| Shift + lane button | Live negative mask on / off for that lane |
| Mute + lane button | Print that lane's mask into the other lane as mutes |
| **Shift + Duplicate** | Print the Euclid hits onto the manual steps |
| Undo / **Shift + Undo** | Undo / redo |
| Encoder 8, Settings bank | Takeover: Off / Track selected / Always (also works while released) |
| Encoder 1, Device bank | Group (1–16) |
| Encoder 2, Device bank | Rescan: release and grab Push again |
