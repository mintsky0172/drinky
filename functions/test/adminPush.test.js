const test = require("node:test");
const assert = require("node:assert/strict");
const { notifySubmission, setSubmissionPush, sendPush } = require("../adminPush");

const token = "ExponentPushToken[valid_123]";
const request = { auth: { uid: "me" }, data: { enabled: true, token, uid: "other" } };
const event = { id: "event1", params: { id: "abc" } };

function database() {
  const rows = new Map();
  const phones = {
    doc: id => ({ id, delete: () => rows.delete(id) }),
    get: () => ({ docs: [...rows.keys()].map(id => ({ ref: phones.doc(id) })) }),
  };
  const user = { role: "admin", collection: name => {
    assert.equal(name, "submissionPushDevices");
    return phones;
  } };
  const users = {
    doc: uid => { assert.equal(uid, "me"); return user; },
    where(...args) {
      assert.deepEqual(args, ["role", "==", "admin"]);
      return { select: () => ({ get: () => ({ docs: user.role === "admin" ? [{ ref: user }] : [] }) }) };
    },
  };
  return {
    rows, user, collection: () => users,
    runTransaction: callback => callback({
      get: ref => ({ get: field => ref[field], data: () => rows.get(ref.id) }),
      set: (ref, fields) => rows.set(ref.id, { ...rows.get(ref.id), ...fields }),
      update: (ref, fields) => rows.set(ref.id, { ...rows.get(ref.id), ...fields }),
      delete: ref => ref.delete(),
    }),
  };
}

test("push registration only accepts an authenticated administrator and a valid token", async () => {
  const db = database();
  await assert.rejects(setSubmissionPush(db, {}), { code: "unauthenticated" });
  await assert.rejects(setSubmissionPush(db, { ...request, data: { enabled: true, token: "no" } }), { code: "invalid-argument" });
  db.user.role = "user";
  await assert.rejects(setSubmissionPush(db, request), { code: "permission-denied" });
  assert.equal(db.rows.size, 0);
});

test("only opted in admins receive new events once and can opt out after losing admin access", async () => {
  const db = database();
  const sent = [];
  const send = async (...args) => { sent.push(args); return "accepted"; };
  await notifySubmission(db, event, "report", send);
  await setSubmissionPush(db, request);
  await notifySubmission(db, event, "report", send);
  await setSubmissionPush(db, request);
  await notifySubmission(db, event, "report", send);
  await notifySubmission(db, { ...event, id: "event2" }, "inquiry", send);
  db.user.role = "user";
  await notifySubmission(db, { ...event, id: "event3" }, "report", send);
  assert.deepEqual(sent, [[token, "report", "abc"], [token, "inquiry", "abc"]]);
  await setSubmissionPush(db, { ...request, data: { token, enabled: false } });
  assert.equal(db.rows.size, 0);
});

test("temporary send failures can retry and expired tokens are removed", async () => {
  const db = database();
  await setSubmissionPush(db, request);
  await assert.rejects(notifySubmission(db, event, "inquiry", async () => { throw new Error("timeout"); }));
  const row = [...db.rows.values()][0];
  row.recent[0].at -= 61000;
  await notifySubmission(db, event, "inquiry", async () => "expired");
  assert.equal(db.rows.size, 0);
});

test("push contains only a generic notice and routing data", async t => {
  t.mock.method(global, "fetch", async (url, options) => {
    assert.equal(url, "https://exp.host/--/api/v2/push/send");
    const message = JSON.parse(options.body);
    assert.deepEqual(message.data, { kind: "inquiry", id: "abc" });
    assert.match(message.title, /문의/);
    assert.equal(message.to, token);
    return { ok: true, json: async () => ({ data: { status: "ok", id: "ticket" } }) };
  });
  assert.equal(await sendPush(token, "inquiry", "abc"), "accepted");
});
