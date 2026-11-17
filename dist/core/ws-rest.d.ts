import { type Server as HttpServer } from "node:http";
import type { WsRestRequest, WsRestResponse } from "./ws-hub.js";
/**
 * REST over WebSocket: a `req` from a control connection is replayed as a real HTTP request into
 * this server's own HTTP listener, over an in-memory stream pair rather than a socket. It goes
 * through Node's HTTP parser and the whole Express stack exactly like any other request, with the
 * connection's own credential: every route's auth, rate limit, body parsing, validation and write
 * semantics apply unchanged, and no route knows or cares which transport it was reached by.
 *
 * (Not light-my-request: to inject into an Express app it rewrites Express's shared request and
 * response prototypes, which breaks every real HTTP request the same app serves afterwards.)
 */
export declare function replayThroughServer(server: HttpServer, req: WsRestRequest): Promise<WsRestResponse>;
