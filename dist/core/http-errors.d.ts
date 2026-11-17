import type { ErrorRequestHandler } from "express";
export declare class HttpError extends Error {
    readonly status: number;
    constructor(status: number, message: string);
}
export declare function errorHandler(): ErrorRequestHandler;
