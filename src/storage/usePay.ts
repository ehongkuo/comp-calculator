import { useSyncExternalStore } from "react";
import { createPayStore, KEY } from "./payStore";

/** The one shared record. Every screen reads and changes this. */
export const payStore = createPayStore({ storage: () => window.localStorage });

// Another tab changed or cleared it. A null key means the whole storage was cleared.
window.addEventListener("storage", (event) => {
  if (event.key === KEY || event.key === null) payStore.refresh();
});

export const usePay = () => useSyncExternalStore(payStore.subscribe, payStore.get);
