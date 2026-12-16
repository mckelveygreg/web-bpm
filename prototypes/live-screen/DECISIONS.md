# Redesign decisions

Verdict on this prototype: build **Poster**, with the paper strip as its second view. Chart paper (light) and Record were not chosen.

## Everywhere
- The phone is on a stand 3 to 6 feet away, often in dim light.
- Oxblood and pale pink, League Gothic at full width, never stretched. Whole-number tempos.
- "Sessions" and "Tuner" are words at the top. No bottom tab bar or app header.
- Name and address stay. New icon: pink Poster numerals on oxblood.
- Plain CSS; Material UI goes (`docs/adr/0001`).

## Live
- The whole screen is Start. Nothing is asked first, and no target is needed.
- The number is outlined while settling, solid when steady. "3 ahead" shows only with a target.
- Tap the tempo history for the paper strip, tap the number to go back. The choice is remembered.
- The target can be set, changed or cleared at any time: tap along, drag, or plus and minus.
- Silent metronome: the whole screen pulses, then stops at the first steady reading. Above 180 BPM, or with reduced motion, only a dot flashes. Sound is separate and off by default.
- Audio records by default, with a small "Recording" label.

## Tempo tracker
- With no target it searches 60 to 180 BPM. A target narrows it to 15% either side, as before.
- Tried on 7 recordings (112 to 129 BPM): 95% of readings within 3 BPM without a target. Two were 20 to 25 BPM off for the first seconds. Half and double speed are untested on slow or fast tunes.

## Sessions
- A session is everything from start to stop. Breaks show as gaps.
- List: date, tempo, small trace. Detail: the paper strip as a player, dragged to hear a moment.
- Name and notes are added afterwards. Venue and genre fields go; saved values still show.
- Star and delete are inside a session.

## Tuner
- Listens as soon as it opens. Giant note, outlined when out of tune, solid when in tune. Reference tones below.

## Settings
- Record audio, delete unstarred, version, update, GitHub link.
