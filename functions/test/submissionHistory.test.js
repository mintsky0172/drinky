const test = require("node:test");
const assert = require("node:assert/strict");
const { submissionHistory } = require("../submissionHistory");

test("guests and unauthenticated requests cannot read submission history", async () => {
  for (const auth of [undefined, { uid: "guest" }, { uid: "a", token: { firebase: { sign_in_provider: "anonymous" } } }]) {
    await assert.rejects(submissionHistory(null, { auth, data: { uid: "a" } }), { code: "unauthenticated" });
  }
});

test("history uses the verified UID, omits staff notes and merges both kinds newest first", async () => {
  const base = { createdBy: "a", message: "내용", adminMemo: "private", createdByNickname: "private" };
  const reply = { text: "  답변입니다.  ", updatedAt: { toMillis: () => 30 }, privateNote: "private" };
  const rows = {
    reports: [
      { ...base, reply, drinkName: "라떼", type: "new_drink", brand: "카페", status: "reviewing", createdAt: { toMillis: () => 10 } },
      { ...base, createdBy: "b", reply },
      { ...base, isAnonymous: true },
      { ...base, title: "예전 제보", type: "discontinued_drink", status: "rejected" },
    ],
    inquiries: [
      { ...base, reply, subject: "문의", email: "a@example.org", status: "done", createdAt: { toMillis: () => 20 } },
      { ...base, createdBy: "guest" },
    ],
  };
  const db = {
    collection(name) {
      return {
        where(...args) {
          assert.deepEqual(args, ["createdBy", "==", "a"]);
          return this;
        },
        select(...fields) {
          assert.ok(!fields.includes("adminMemo"));
          assert.ok(fields.includes("reply.text") && fields.includes("reply.updatedAt"));
          return this;
        },
        async get() {
          return { docs: rows[name].map((row, i) => ({
            id: String(i), data: () => row,
            createTime: { toMillis: () => 5 }, updateTime: { toMillis: () => 40 },
          })) };
        },
      };
    },
  };
  assert.deepEqual(await submissionHistory(db, { auth: { uid: "a" }, data: { uid: "b" } }), [
    { kind: "inquiry", id: "0", reply: { text: "답변입니다.", updatedAt: 30 }, title: "문의", email: "a@example.org", createdAt: 20, status: "done", message: "내용" },
    { kind: "report", id: "0", reply: { text: "답변입니다.", updatedAt: 30 }, title: "라떼", type: "new_drink", brand: "카페", createdAt: 10, status: "reviewing", message: "내용" },
    { kind: "report", id: "3", title: "예전 제보", type: "discontinued_drink", brand: "", createdAt: null, status: "rejected", message: "내용" },
  ]);
});
