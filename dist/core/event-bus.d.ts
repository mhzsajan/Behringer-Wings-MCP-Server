import { EventEmitter } from "node:events";
export interface PluginEvent {
    pluginId: string;
    type: string;
    payload: unknown;
    timestamp: number;
}
export declare class EventBus extends EventEmitter {
    constructor();
    publish(event: PluginEvent): void;
    subscribe(fn: (event: PluginEvent) => void): () => void;
}
