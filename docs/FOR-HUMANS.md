# For Humans (the non-computer version)

Hi. This page is for the people who actually make the music and run the show — not
for the person who wrote the code. No programming knowledge needed. If you can
use a mixing desk and a phone, you can use this.

---

## 1. What is this, really?

Think of it as **a remote control for the mixing desk that an AI can hold**.

The Behringer WING is the big mixing desk that takes all the microphones and
music and sends them out to the speakers. This tool lets a computer reach over
and move the knobs, faders and buttons on that desk — the very same ones a sound
engineer would move with their hands.

Important: **it does not make any sound by itself.** There is no music inside
it. It never sings, plays an instrument, or makes the band louder. It only
changes *settings* on the desk — like turning a fader up, muting a channel, or
switching reverb on. The sound still comes from the microphones, instruments,
and the music computer, and the desk still does the real mixing.

So nothing scary is happening. It is a helping hand, not a replacement for the
sound person.

---

## 2. Who uses what (and when)

Different people touch different parts. Here is the short version:

| Who | When | What they use |
| --- | --- | --- |
| **Engineer** (the technical person) | Before the show, while building and setting up | The AI tool, to set up the desk quickly and check things |
| **Band members** | During the show, while playing | The buttons on a phone or tablet — no typing, no AI |
| **Sound operator** (the person at the desk) | Before and during the show | The desk itself, plus this tool as an extra helper |

The key point: **during the show, nobody needs to type commands or run an AI.**
The engineer does the clever setup beforehand. Once the show starts, the band
just uses the phone/tablet buttons and the sound operator runs the desk the way
they always have. The computer part stays quietly in the background.

---

## 3. The three buttons you'll actually touch

Most of this tool is invisible to you. In daily use there are really only three
things a person presses. Here they are in plain language.

**Play / Stop FX (reverb and delay).** This switches the "space" effects — the
echo and room sound — on or off for a song or a moment. In this setup it is
**automatic**: the show system turns these effects on and off at the right time
in the set, so you do not have to remember. Reverb makes a voice sound like it
is in a room; delay gives a short repeating echo. When this is off, the sound is
dry and close.

**ALT toggle (backing track vs live microphone).** This switches one input
between two sources. "ALT" means the alternative source — usually a backing
track or recorded part. The other choice is the live microphone (the real singer
or player). Tapping this changes which one the desk is listening to, so the band
can swap between a recorded part and the live voice without unplugging cables.

**Audio profile (PC vs WING).** This decides where the laptop sends its sound.
"WING" means the sound goes into the mixing desk, so it reaches the speakers and
the audience — the normal show setting. "PC" means the sound stays on the laptop
(its own speakers or headphones) — useful for quiet practice or testing when
you do not want it going out to the room. Pick the one that matches what you are
doing.

---

## 4. What the computer is doing behind the scenes

Here is the whole story in one small paragraph: **the laptop talks to the desk
over the network using a language called OSC — you can think of it like sending
text messages to a fader.** The laptop sends a short note such as "turn this
fader up" or "mute this channel," and the desk reads it and does it. That is all.
There is no magic: it is a conversation between two boxes over a cable or WiFi,
using an agreed set of short messages. OSC is just the name of that message format.

---

## 5. Why we locked some things down

A show is live. People are listening. A wrong button at the wrong moment is
heard by everyone. So the tool has a few "safety rails." Think of them as a
**seatbelt and an undo button for a moving car.**

- **Show mode** is the seatbelt. When a show is running, it is on. That means
  nothing that changes the sound happens unless a human says yes. If the AI or
  the dashboard tries to move a fader, the sound does not change until someone
  confirms it ("confirm"). Cosmetic stuff — like a channel's name or colour — is
  allowed, because that changes nothing you hear.
- **confirm: true** is that "yes." It is the human clicking approval before an
  audible change goes through. No yes, no sound change. Plain and simple: while
  a show is running, nothing that changes the sound happens without a person
  saying yes.
- **dryRun** is a "practice swing." It shows what *would* change without
  actually changing the desk. Useful for checking a move before you really do
  it — especially for bigger changes like recalling a scene.
- **The journal** is the undo button. Every change is written down with what it
  was before. If something goes wrong, the engineer can look back at the list
  and restore an earlier setting. It keeps a limited history (the last 200
  batches), so it is a short-term safety net, not a permanent archive.

These are helpers, not a rulebook. The sound operator still uses their ears and
their judgement.

---

## 6. What it CAN'T do

Being honest here is better than surprising you mid-show. This tool has clear
limits:

- **It cannot save a scene into the desk.** The desk only allows recalling
  scenes, not saving them, over the connection this tool uses. New scenes must
  be saved on the console itself, with your hands. The tool can keep small
  "snapshots" of settings on the computer, but those are not real console
  scenes.
- **It cannot start or stop the music.** That is the job of Ableton / AbleSet —
  the music computer and its setlist. This tool only controls the mixing desk,
  not the playback.
- **It will not fix a bad mix by itself.** It can move faders and turn effects
  on and off when told, but it does not listen and decide "this sounds bad, let
  me fix it." Good sound still comes from a person with good ears.

Two honest notes about things that are **being worked on** (as of 2026-11-17):
the **meter stream** (the moving level lights the tool reads from the desk) is
not delivering readings reliably on the rig, and the **console scene list** comes
back empty when the tool asks for it. Another person is investigating both.
They are not fixed yet, so do not count on them during a show.

---

## 7. If something looks wrong, try this first

Before anyone panics, run through these five quick checks. Most problems are one
of these:

1. **Is the WING powered on and on the network?** Look at the desk. Is it on?
   Is its network cable/WiFi connected?
2. **Is the laptop on the `Wings` WiFi?** The laptop and the desk need to be on
   the same network to talk to each other. Check the WiFi name.
3. **Did AbleSet restart and forget to subscribe?** When the setlist program
   (AbleSet) restarts, it may need to reconnect to the desk again. Recheck that
   connection.
4. **Is show mode on — and did someone say yes?** If a change is being refused,
   show mode may be asking for confirmation. Have the operator approve it
   ("confirm").
5. **Did you pick the right audio device in Ableton?** If you hear nothing from
   the laptop, check whether Ableton is sending sound to the WING or somewhere
   else. See the "Audio profile" button above.

If it is still not right after these five, tell the engineer. Do not keep
pressing buttons at random during a show — that usually makes it harder to find
the real problem.

---

## 8. Where to ask for help

Start with the other pages in this repository:

- **README.md** — the main overview: what the tool does, safety, and known
  limits.
- **docs/DIAGRAMS.md** — pictures of how the pieces fit together.
- **VENDORING.md** — where this tool came from and how to set it up on a fresh
  machine.

These pages explain things for the person doing setup. They are not a promise
that every problem has a one-line fix — live rigs can be fussy, and some things
above are still being worked on. If the docs do not cover your problem, ask the
engineer or the sound operator. That is what they are there for.

---

**The goal is simple to say: open laptop, connect WING, ready to play.**
