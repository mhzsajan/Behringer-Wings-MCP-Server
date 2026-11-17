/**
 * Express types `req.body` as `any`. These read one field of it without trusting its shape — the
 * body is whatever the client sent, so every field is checked before it is used.
 */
export function bodyField(body, key) {
    return body !== null && typeof body === "object" ? body[key] : undefined;
}
export function bodyString(body, key) {
    const value = bodyField(body, key);
    return typeof value === "string" ? value : undefined;
}
//# sourceMappingURL=http-body.js.map