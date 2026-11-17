# Diagrams: the WING MCP Server and the live-show stack (plain language)

This page explains how the pieces fit together using pictures instead of jargon.

**What this is about.** The **WING MCP Server** is a small helper program that lets an AI assistant inspect and control a Behringer WING mixing console over the network. This copy is `mhzsajan/Behringer-Wings-MCP-Server`: it was vendored from `bawaaaaah/wing-mcp-server` (MIT, © Bawaaaaah), then reworked to **v0.4.1** with **158 tools** for live shows.

**Two words worth knowing:**
- **FX** = effects, here mainly **reverb** (a room-like echo) and **delay** (a repeating echo).
- **ALT** = a pre-recorded **backing track** that can stand in for a singer's live microphone.

**How to read the arrows:** a solid arrow is something that happens automatically; a dashed arrow is setup work or an optional/future path.

---

## 1. The big picture — who does what, and when

*Before the show the AI uses two control tools to set things up; during the show AbleSet drives Ableton and the WING console by itself, with no AI involved.*

```mermaid
flowchart LR
    You["You (the operator)"]

    subgraph BT["BUILD TIME — prepared before the show (AI is ONLY here)"]
        AI["AI assistant<br/>(helps set things up;<br/>never runs during a show)"]
        ABP["AbleBridgePlus<br/>(tool for controlling Ableton)"]
        MCP["WING MCP Server<br/>(tool for controlling the WING)"]
        AI --> ABP
        AI --> MCP
    end

    subgraph ST["SHOW TIME — live, no AI needed"]
        AbleSet["AbleSet<br/>(show brain:<br/>which song / section we are in)"]
        Ableton["Ableton Live<br/>(audio + video engine)"]
        WING["Behringer WING<br/>(mixer, FX, microphones)"]
        TD["TouchDesigner<br/>(visuals — planned, not live yet)"]
        AbleSet --> Ableton
        AbleSet --> WING
        AbleSet -.-> TD
    end

    You -->|"ask the AI to set up"| AI
    ABP -.->|"configures"| Ableton
    MCP -.->|"configures"| WING
    You -->|"run the show from"| AbleSet
    Ableton -->|"audio signal"| WING
```

---

## 2. What happens when you press Play

*Pressing Play tells AbleSet to switch the WING's reverb and delay back on; pressing Stop switches them off, so effects only sound while a song is playing.*

```mermaid
sequenceDiagram
    participant You
    participant AbleSet
    participant WING as WING console

    You->>AbleSet: Press Play on a song
    AbleSet->>WING: /bus/11/mute 0  (REVERB on)
    AbleSet->>WING: /bus/12/mute 0  (DELAY on)
    Note over WING: Effects are audible during the song

    You->>AbleSet: Press Stop
    AbleSet->>WING: /bus/11/mute 1  (REVERB off)
    AbleSet->>WING: /bus/12/mute 1  (DELAY off)
    Note over WING: Effects are silenced between songs
```

*(On the WING, mute value `0` means the effect is ON and `1` means it is OFF.)*

---

## 3. A band member toggles ALT from their phone

*A band member taps a button on their phone; AbleSet sends a plain OSC message straight to the WING, and that channel flips between the live microphone (`0`) and the backing track (`1`).*

```mermaid
flowchart TD
    Phone["Band member's phone<br/>(opens an AbleSet Canvas)"]
    Canvas["AbleSet Canvas button<br/>TOGGLE ON / TOGGLE OFF"]
    OSC["Plain OSC sent directly to the WING<br/>192.168.1.3 port 2223<br/>/ch/N/in/set/altsrc 0 or 1"]
    WING["WING console"]
    Live["0 = live microphone"]
    ALT["1 = ALT backing track"]

    Phone --> Canvas
    Canvas --> OSC
    OSC --> WING
    WING -->|"value 0"| Live
    WING -->|"value 1"| ALT

    Canvas -.->|"N is different for each member"| Example["For example, N ="]
    Example --> K["Kick: channel 1"]
    Example --> B["Bass: channel 9"]
    Example --> F["Flute: channel 10"]
    Example --> V["Vocals: channels 12, 15 and 16"]
    Example --> G["Guitar: channels 13 and 14"]
```

*Vocals and Guitar each move several channels with one press, so a singer or guitarist switches all of their microphones at once.*

---

## 4. Switching the audio profile (PC ↔ WING)

*Switching profile is two steps: first choose the sound device by hand in Ableton, then tap a Canvas button that tells Ableton's little helper (listening on port 9883) to re-route every track using a saved preset — no AI needed.*

```mermaid
flowchart TD
    subgraph STEP1["STEP 1 — by hand (cannot be automated)"]
        Man["In Ableton Preferences → Audio,<br/>choose the sound device:<br/>WING if the console is connected, otherwise PC"]
    end

    subgraph STEP2["STEP 2 — one button, fully automatic"]
        Phone["AbleSet Canvas button<br/>'PC AUDIO' or 'WING AUDIO'"]
        OSC["OSC message to 127.0.0.1 port 9883<br/>/profile/pc or /profile/wing"]
        Script["Ableton helper script<br/>(listening on port 9883)"]
        Preset["Load the saved routing preset<br/>'pc' or 'wing'"]
        Apply["Re-route roughly 49 tracks' outputs"]
        Check["Read the routing back<br/>and verify it"]
        Phone --> OSC --> Script --> Preset --> Apply --> Check
    end

    Man -->|"then"| Phone
```

*The first step is manual because Ableton does not let outside programs change its global audio device; only the track-by-track routing can be automated.*

---

## 5. The safety pipeline for every write

*Every change passes through the showMode/confirm gate, can be previewed with dryRun, is verified by reading the value back (a mismatch is reported), and is written to a journal so it can be undone.*

```mermaid
flowchart TD
    Call["A tool call arrives<br/>(for example: change a fader or mute)"]
    Gate{"Is showMode on?<br/>(live-show safety switch)"}
    Confirm{"Was confirm: true<br/>given?"}
    Dry{"Is dryRun<br/>set to true?"}
    Preview["Show what WOULD change;<br/>write nothing"]
    Blocked["Refuse — an audible change<br/>needs confirmation"]
    Write["Write the value to the WING"]
    Readback["Read the value back<br/>and compare"]
    Match{"Does the stored<br/>value match?"}
    Mismatch["Report MISMATCH<br/>— do not trust the write"]
    OK["Report OK"]
    Journal["Record the change<br/>in the journal"]
    Undo["Undo can restore<br/>the earlier state"]

    Call --> Gate
    Gate -->|"on"| Confirm
    Gate -->|"off"| Dry
    Confirm -->|"no"| Blocked
    Confirm -->|"yes"| Dry
    Dry -->|"yes"| Preview
    Dry -->|"no"| Write
    Write --> Readback --> Match
    Match -->|"yes"| OK
    Match -->|"no"| Mismatch
    OK --> Journal --> Undo
```

*Audible changes (anything you can hear) take effect immediately on the console, which is why the gate and the undo journal exist.*

---

## 6. Network and IP map — where everything lives

*All the show devices sit on one network with fixed addresses: the ZTE router hands out the IPs, the PC hosts the helper services, and AbleSet talks to the WING over OSC on UDP port 2223.*

```mermaid
flowchart LR
    Router["ZTE router<br/>192.168.1.1<br/>(gateway + reserved IPs)"]

    subgraph LAN["The 192.168.1.x network"]
        PC["PC<br/>192.168.1.2"]
        WING["WING console<br/>192.168.1.3 (static IP)"]
        Mesh["2nd ZTE mesh node<br/>192.168.1.4"]
        Macs["MacBooks / band laptops<br/>.5  .6  .7  .52"]
        Phones["Phones (per-member ALT canvases)<br/>.8  .9"]
    end

    subgraph PORTS["Services listening on the PC"]
        P9877["9877 — AbleBridgePlus (Ableton control)"]
        P9883["9883 — audio-profile OSC listener"]
        P39051["39051 — AbleSet show-state OSC"]
        P9891["9891 — WING MCP server"]
    end

    Router --- PC
    Router --- WING
    Router --- Mesh
    Mesh --- Macs
    Mesh --- Phones

    PC --- P9877
    PC --- P9883
    PC --- P39051
    PC --- P9891

    PC -->|"OSC UDP 2223:<br/>FX on/off + ALT switching"| WING
```

*The addresses are reserved on the router so the WING's fixed `192.168.1.3` keeps working; the meter stream is a separate TCP connection, not part of this OSC control path.*

---

## Known limits (plain language)

- **Scenes cannot be SAVED over OSC.** To store a new scene you must author it on the console itself. The server can only *recall* existing scenes.
- **Under investigation:** the live meter stream is not delivering sample readings, and fetching the scene list with a plain GET returns an empty list. Both are being looked into.
