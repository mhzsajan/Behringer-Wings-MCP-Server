# The easiest picture

This is a remote control for the big mixing desk — an AI can hold it, but at the show nobody needs the AI.

```mermaid
flowchart TD
    ENGR["Engineer<br/>(before the show)"]
    ASK["asks the AI to<br/>set up the desk"]
    TOOL["the AI uses this tool"]
    BAND["Band member<br/>(during the show)"]
    TAP["taps a button<br/>on their phone"]
    ABLE["AbleSet sends the<br/>message to the desk"]
    DESK["The mixing desk"]
    READY["the desk is ready"]
    SOUND["the sound changes"]

    ENGR --> ASK --> TOOL --> DESK
    DESK --> READY
    BAND --> TAP --> ABLE --> DESK
    DESK --> SOUND

    classDef person fill:#d6f5d6,stroke:#2e7d32,color:#1b5e20;
    classDef tool fill:#d6e8ff,stroke:#1565c0,color:#0d47a1;
    classDef desk fill:#ffe0b2,stroke:#e65100,color:#bf360c;

    class ENGR,BAND person;
    class ASK,TOOL,ABLE tool;
    class DESK,READY,SOUND desk;
```

| Who | When | What they do |
| --- | --- | --- |
| Engineer | build time | Asks the AI to set up the desk before anyone arrives. |
| Band member | show time | Taps a button on their phone while playing. |
| AI | only before the show | Sets things up, then steps away — it is not there during the show. |

> This tool can change the sound. We locked it so nothing changes without a human saying yes.

Want more detail? Read [docs/FOR-HUMANS.md](FOR-HUMANS.md) and [docs/DIAGRAMS.md](DIAGRAMS.md).
