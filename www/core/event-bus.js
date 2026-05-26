class EventBus {
    #listeners = new Map();

    on(event, fn) {
        if (!this.#listeners.has(event)) {
            this.#listeners.set(event, new Set());
        }
        this.#listeners.get(event).add(fn);
        return () => this.off(event, fn);
    }

    off(event, fn) {
        const fns = this.#listeners.get(event);
        if (fns) {
            fns.delete(fn);
            if (fns.size === 0) this.#listeners.delete(event);
        }
    }

    emit(event, data) {
        const fns = this.#listeners.get(event);
        if (fns) {
            for (const fn of fns) {
                try { fn(data); } catch (e) { console.error(`[EventBus] ${event}:`, e); }
            }
        }
    }

    once(event, fn) {
        const wrapper = (data) => {
            this.off(event, wrapper);
            fn(data);
        };
        return this.on(event, wrapper);
    }
}

export const bus = new EventBus();
