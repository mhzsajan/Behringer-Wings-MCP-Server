import { EventEmitter } from "node:events";
const EVENT_CHANNEL = "event";
/**
 * The WebSocket hub is one listener, the plugins' own long-running tools a few more. Node warns
 * past 10, which can be reached legitimately; the warning is still worth having past this, where it
 * would mean listeners are leaking rather than being used.
 */
const MAX_LISTENERS = 100;
export class EventBus extends EventEmitter {
    constructor() {
        super();
        this.setMaxListeners(MAX_LISTENERS);
    }
    publish(event) {
        this.emit(EVENT_CHANNEL, event);
    }
    subscribe(fn) {
        this.on(EVENT_CHANNEL, fn);
        return () => {
            this.off(EVENT_CHANNEL, fn);
        };
    }
}
//# sourceMappingURL=event-bus.js.map