const { test } = require("node:test");
const assert = require("node:assert/strict");
const { cleanupDeletedAccount } = require("../accountCleanup");

test("cleanup retries partial failures, pages large collections and isolates users", async () => {
  const docs = new Map([
    ["users/a", "a"], ["users/a/dailySummaries/day", "a"],
    ["users/a/months/month", "a"], ["users/a/entries/1", "a"],
    ["users/b", "b"], ["reports/other", "b"], ["inquiries/anon", "guest"],
    ["inquiries/a", "a"],
  ]);
  for (let i = 0; i < 801; i++) docs.set("reports/" + i, "a");
  let batches = 0;
  const db = {
    async recursiveDelete(path) {
      assert.equal(path, "users/a");
      for (const key of docs.keys()) {
        if (key === path || key.startsWith(path + "/")) docs.delete(key);
      }
    },
    collection(name) {
      return {
        doc: (uid) => name + "/" + uid,
        where(field, op, uid) {
          assert.deepEqual([field, op, uid], ["createdBy", "==", "a"]);
          return { limit: (count) => ({ async get() {
            const page = [...docs.keys()].filter((key) =>
              key.startsWith(name + "/") && docs.get(key) === uid).slice(0, count);
            return { empty: !page.length, docs: page.map((ref) => ({ ref })) };
          } }) };
        },
      };
    },
    batch() {
      const refs = [];
      return {
        delete: (ref) => refs.push(ref),
        async commit() {
          assert.ok(refs.length <= 400);
          if (++batches === 2) throw new Error("transient");
          refs.forEach((ref) => docs.delete(ref));
        },
      };
    },
  };
  await assert.rejects(cleanupDeletedAccount(db, "a"), /transient/);
  await cleanupDeletedAccount(db, "a");
  await cleanupDeletedAccount(db, "a");
  assert.deepEqual([...docs.keys()], ["users/b", "reports/other", "inquiries/anon"]);
  await assert.rejects(cleanupDeletedAccount(db, "guest"), /Invalid/);
});
