const test = require("node:test");
const assert = require("node:assert/strict");
const { importTypeScript } = require("./load-typescript.cjs");

test("trick messages are queued by destination and accepted once in order", async () => {
  const { sendTrickMessage, acceptTrickMessages } = await importTypeScript("../src/trick-messages.ts");
  const first = { type: "one", payload: { value: 1 } };
  const second = { type: "two", payload: null };
  sendTrickMessage("a", first);
  sendTrickMessage("b", second);
  sendTrickMessage("a", second);
  assert.deepEqual(acceptTrickMessages("a"), [first, second]);
  assert.deepEqual(acceptTrickMessages("a"), []);
  assert.deepEqual(acceptTrickMessages("b"), [second]);
});

test("subscribers are notified of new messages and can unsubscribe", async () => {
  const { sendTrickMessage, acceptTrickMessages, subscribeTrickMessages } = await importTypeScript("../src/trick-messages.ts");
  let notifications = 0;
  const unsubscribe = subscribeTrickMessages("receiver", () => { notifications++; });
  sendTrickMessage("other", { type: "test", payload: null });
  sendTrickMessage("receiver", { type: "test", payload: null });
  unsubscribe();
  sendTrickMessage("receiver", { type: "test", payload: null });
  assert.equal(notifications, 1);
  assert.equal(acceptTrickMessages("receiver").length, 2);
});
