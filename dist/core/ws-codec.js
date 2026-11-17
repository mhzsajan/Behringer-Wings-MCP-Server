import { decode as msgpackDecode, encode as msgpackEncode } from "@msgpack/msgpack";
const B64_KEY = "$b64";
function jsonReplacer(_key, value) {
    if (value instanceof Uint8Array) {
        return { [B64_KEY]: Buffer.from(value.buffer, value.byteOffset, value.byteLength).toString("base64") };
    }
    return value;
}
function jsonReviver(_key, value) {
    if (value && typeof value === "object" && !Array.isArray(value)) {
        const record = value;
        const keys = Object.keys(record);
        if (keys.length === 1 && keys[0] === B64_KEY && typeof record[B64_KEY] === "string") {
            return new Uint8Array(Buffer.from(record[B64_KEY], "base64"));
        }
    }
    return value;
}
export const msgpackCodec = {
    name: "msgpack",
    binary: true,
    encode: (message) => msgpackEncode(message),
    decode: (data, isBinary) => {
        if (!isBinary)
            throw new Error("expected a binary frame on a msgpack connection");
        return msgpackDecode(data);
    },
};
export const jsonCodec = {
    name: "json",
    binary: false,
    encode: (message) => JSON.stringify(message, jsonReplacer),
    decode: (data, isBinary) => {
        if (isBinary)
            throw new Error("expected a text frame on a json connection");
        return JSON.parse(data.toString("utf8"), jsonReviver);
    },
};
export const WS_CODECS = { msgpack: msgpackCodec, json: jsonCodec };
//# sourceMappingURL=ws-codec.js.map