import test from "node:test";
import assert from "node:assert/strict";
import { createHistoryManager } from "../ui/history.js";

function textHistory() {
  const page = { text: "A" };
  const history = createHistoryManager({ capture: () => ({ text: page.text }), apply: (s) => { page.text = s.text; } });
  history.push({ text: page.text });
  return { page, history };
}

test("Undo records an edit still waiting for its debounce, and Redo restores it", () => {
  const { page, history } = textHistory();
  page.text = "B";
  history.record();
  page.text = "C";
  history.schedule(10000);
  assert.equal(history.undo(), true);
  assert.equal(page.text, "B");
  assert.equal(history.redo(), true);
  assert.equal(page.text, "C");
});

test("a first debounced edit can be undone before its timer fires", () => {
  const { page, history } = textHistory();
  page.text = "B";
  history.schedule(10000);
  assert.equal(history.canUndo(), true);
  assert.equal(history.undo(), true);
  assert.equal(page.text, "A");
  assert.equal(history.redo(), true);
  assert.equal(page.text, "B");
  assert.equal(history.redo(), false);
});

test("a pending edit equal to the last state does not add a step", () => {
  const { page, history } = textHistory();
  page.text = "B";
  history.record();
  history.schedule(10000);
  assert.equal(history.undo(), true);
  assert.equal(page.text, "A");
  assert.equal(history.undo(), false);
});
