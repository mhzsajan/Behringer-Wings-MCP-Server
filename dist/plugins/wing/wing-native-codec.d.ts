export declare const CONTROL_CHANNEL_ID = 1;
export declare const TOKEN_EMPTY_STRING = 208;
export declare const TOKEN_LONG_STRING = 209;
export declare const TOKEN_WORD_INDEX = 210;
export declare const TOKEN_INT16 = 211;
export declare const TOKEN_INT32 = 212;
export declare const TOKEN_FLOAT = 213;
export declare const TOKEN_RAW_FLOAT = 214;
export declare const TOKEN_NODE_ID = 215;
export declare const TOKEN_CLICK = 216;
export declare const TOKEN_STEP = 217;
export declare const TOKEN_ROOT = 218;
export declare const TOKEN_UP = 219;
export declare const TOKEN_DATA_REQUEST = 220;
export declare const TOKEN_DEF_REQUEST = 221;
export declare const TOKEN_REQUEST_END = 222;
export declare const TOKEN_NODE_DEF = 223;
export type NativeNodeType = "node" | "linf" | "logf" | "fader" | "int" | "enum" | "fenum" | "string" | "unknown";
export interface NativeNodeDef {
    parent: number;
    id: number;
    index: number;
    name: string;
    longName: string;
    flags: number;
    type: NativeNodeType;
    unit: string;
    readOnly: boolean;
    /** Type-specific fields when they parsed cleanly: ranges, enum items, max string length. */
    min?: number;
    max?: number;
    steps?: number;
    items?: {
        value: string | number;
        label: string;
    }[];
    maxLength?: number;
}
/** One decoded token. `bytes` is its exact logical encoding, so a proxy can re-send it unchanged. */
export type NativeToken = {
    kind: "int";
    value: number;
    bytes: Buffer;
} | {
    kind: "float";
    value: number;
    bytes: Buffer;
} | {
    kind: "rawFloat";
    value: number;
    bytes: Buffer;
} | {
    kind: "string";
    value: string;
    bytes: Buffer;
} | {
    kind: "navIndex";
    index: number;
    bytes: Buffer;
} | {
    kind: "navName";
    name: string;
    bytes: Buffer;
} | {
    kind: "navId";
    id: number;
    bytes: Buffer;
} | {
    kind: "root";
    bytes: Buffer;
} | {
    kind: "up";
    bytes: Buffer;
} | {
    kind: "click";
    bytes: Buffer;
} | {
    kind: "step";
    delta: number;
    bytes: Buffer;
} | {
    kind: "reqData";
    bytes: Buffer;
} | {
    kind: "reqDef";
    bytes: Buffer;
} | {
    kind: "end";
    bytes: Buffer;
} | {
    kind: "def";
    def: NativeNodeDef | null;
    error?: string;
    bytes: Buffer;
}
/** 0xe0..0xff — "not used" in the spec. Seeing one means the stream is not what we think it is. */
 | {
    kind: "unknown";
    byte: number;
    bytes: Buffer;
};
export type NativeTokenKind = NativeToken["kind"];
/** A value that sets the current node: any value token, a click (toggle) or a step. */
export declare function isWriteToken(token: NativeToken): boolean;
/** Moves the current node: root, up, by index, by name, or straight to an id. */
export declare function isNavToken(token: NativeToken): boolean;
export declare function isValueToken(token: NativeToken): boolean;
/**
 * Parses a node definition record body: parent.l, id.l, index.w, name, long name, flags.w, then the
 * type-specific fields (spec, "Node Definition Response"). Flags: b0-3 unit, b4-7 type, b9 read-only.
 */
export declare function parseNodeDefBody(body: Buffer): NativeNodeDef;
/**
 * Streaming tokenizer for one direction of the control channel. Feed it logical bytes (the output of
 * WingChannelDemuxer for ChID 1) in any chunking; `onToken` fires once per complete token.
 */
export declare class NativeTokenizer {
    private pending;
    private needed;
    reset(): void;
    /** Bytes of a token that has started but not finished — non-zero means a token is mid-flight. */
    get pendingLength(): number;
    feedByte(byte: number, onToken: (token: NativeToken) => void): void;
    feed(bytes: Iterable<number>, onToken: (token: NativeToken) => void): void;
}
/** Decodes a complete logical byte sequence; throws if it ends mid-token. For tests and tooling. */
export declare function decodeNativeTokens(bytes: Iterable<number>): NativeToken[];
export declare function encodeNodeId(id: number): Buffer;
export declare function encodeInt(value: number): Buffer;
export declare function encodeFloat(value: number, raw?: boolean): Buffer;
export declare function encodeString(value: string): Buffer;
export declare function encodeNodeName(name: string): Buffer;
export declare function encodeNodeIndex(index: number): Buffer;
/**
 * Encodes a node definition record (0xdf, length, body) — the inverse of parseNodeDefBody. Used by
 * the test console and by anything that answers definition requests from a cache.
 */
export declare function encodeNodeDef(def: Omit<NativeNodeDef, "flags" | "readOnly"> & {
    readOnly?: boolean;
}): Buffer;
/** Puts logical control-channel bytes on the wire: select ChID 1, then the escaped payload. */
export declare function frameControl(logical: Buffer | number[]): Buffer;
/** One-line human form of a token, for logs and the capture tool. */
export declare function describeNativeToken(token: NativeToken): string;
