import test from "node:test";
import assert from "node:assert/strict";

process.env.ANALYTICS_DB_PATH = ":memory:";

const { resetDbForTests } = await import("../db.js");
const { runEval } = await import("../eval/run.js");

test("golden set keeps retrieval quality and refusal behaviour", async () => {
  resetDbForTests();
  const summary = await runEval({ site: "suppbot" });
  assert.equal(summary.questions, 30);
  assert.ok(summary.hit3 >= 0.8, `hit@3 was ${summary.hit3}`);
  assert.ok(summary.refusalAccuracy >= 0.8, `refusal accuracy was ${summary.refusalAccuracy}`);
});
