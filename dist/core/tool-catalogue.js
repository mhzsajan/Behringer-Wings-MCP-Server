/** Group id for a tool that no `ToolGroupInfo` claims — still individually toggleable. */
export const UNGROUPED_ID = "other";
/**
 * First sentence of a description, clipped to `max` characters. Good enough to recognize a tool
 * in a table row without shipping the whole (often multi-paragraph) description to the dashboard.
 */
export function summarizeDescription(description, max = 140) {
    if (!description)
        return undefined;
    const firstSentence = description.match(/^.*?[.!?](?=\s|$)/)?.[0] ?? description;
    const trimmed = firstSentence.trim();
    return trimmed.length > max ? trimmed.slice(0, max - 1).trimEnd() + "…" : trimmed;
}
//# sourceMappingURL=tool-catalogue.js.map