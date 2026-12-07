export type TrickMessage = { type: string; payload: unknown };

const inboxes = new Map<string, TrickMessage[]>();
const listeners = new Map<string, Set<() => void>>();

/** Queue a message until the destination trick is ready to accept it. */
export function sendTrickMessage(destination: string, message: TrickMessage) {
  const inbox = inboxes.get(destination) || [];
  inbox.push(message);
  inboxes.set(destination, inbox);
  listeners.get(destination)?.forEach(listener => listener());
}

/** Notify a trick when new messages arrive. Messages remain queued until accepted. */
export function subscribeTrickMessages(destination: string, listener: () => void): () => void {
  const subscribers = listeners.get(destination) || new Set<() => void>();
  subscribers.add(listener);
  listeners.set(destination, subscribers);
  return () => {
    subscribers.delete(listener);
    if (!subscribers.size) listeners.delete(destination);
  };
}

/** Accept all messages addressed to a trick, in the order they were sent. */
export function acceptTrickMessages(destination: string): TrickMessage[] {
  const messages = inboxes.get(destination) || [];
  inboxes.delete(destination);
  return messages;
}
