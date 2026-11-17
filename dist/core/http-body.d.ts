/**
 * Express types `req.body` as `any`. These read one field of it without trusting its shape — the
 * body is whatever the client sent, so every field is checked before it is used.
 */
export declare function bodyField(body: unknown, key: string): unknown;
export declare function bodyString(body: unknown, key: string): string | undefined;
