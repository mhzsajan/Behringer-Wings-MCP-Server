/**
 * The two wire encodings of the WebSocket protocol (docs/websocket-protocol.md). The messages are the
 * same in both; only their serialization differs. MessagePack is what the dashboard speaks; JSON
 * exists so a test or a human with `wscat` can read the traffic.
 *
 * MessagePack carries `Uint8Array` values as native `bin`. JSON cannot, so it writes them as
 * `{"$b64": "<base64>"}` and turns that shape back into bytes on the way in.
 */
export type WsCodecName = "msgpack" | "json";
export interface WsCodec {
    readonly name: WsCodecName;
    /** Whether frames go out as binary (msgpack) or text (json) WebSocket messages. */
    readonly binary: boolean;
    encode(message: unknown): Uint8Array | string;
    /** Throws on anything that does not decode; the hub turns that into a 4400 close. */
    decode(data: Buffer, isBinary: boolean): unknown;
}
export declare const msgpackCodec: WsCodec;
export declare const jsonCodec: WsCodec;
export declare const WS_CODECS: Record<WsCodecName, WsCodec>;
