/** Lowercase, accents stripped, punctuation collapsed — so "Rosé", "rose" and "ROSE" compare equal. */
export declare function normalizeWord(text: string): string;
export interface ResolvedColor {
    col: number;
    colorName: string;
    /** Set when the input was a word, to show what it became (e.g. "rose" -> Magenta). */
    from?: string;
}
/** Accepts a palette index 1..18, a numeric string, or a French/English color word. */
export declare function resolveColor(input: number | string): ResolvedColor;
export interface IconMatch {
    id: number;
    name: string;
    category: string;
    score: number;
}
/** Ranks every known icon against a free-text query (FR or EN), best first. */
export declare function searchIcons(query: string, limit?: number): IconMatch[];
export interface ResolvedIcon {
    icon: number;
    iconName: string | undefined;
    from?: string;
    /** Other close matches, when the word was ambiguous. */
    alternatives?: IconMatch[];
}
/** Accepts an icon id 0..999, a numeric string, or a word matched with `searchIcons`. */
export declare function resolveIcon(input: number | string): ResolvedIcon;
