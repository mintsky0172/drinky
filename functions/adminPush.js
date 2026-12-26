const { createHash } = require("node:crypto");
const { HttpsError } = require("firebase-functions/v2/https");
const { FieldValue } = require("firebase-admin/firestore");

const tokenPattern = /^(?:Expo|Exponent)PushToken\[[a-zA-Z0-9_-]{1,200}\]$/;
const devices = "submissionPushDevices";

// This subcollection is server-only and is included in recursive account cleanup.
async function setSubmissionPush(db, request) {
  const uid = request.auth?.uid;
  if (!uid || request.auth.token?.firebase?.sign_in_provider === "anonymous") {
    throw new HttpsError("unauthenticated", "로그인이 필요해요.");
  }
  const { token, enabled } = request.data ?? {};
  if (typeof token !== "string" || !tokenPattern.test(token) || typeof enabled !== "boolean") {
    throw new HttpsError("invalid-argument", "알림 설정을 확인해 주세요.");
  }
  const user = db.collection("users").doc(uid);
  const device = user.collection(devices).doc(createHash("sha256").update(token).digest("hex"));
  if (!enabled) {
    // A former admin can still unregister their own device.
    await device.delete();
  } else {
    await db.runTransaction(async tx => {
      if ((await tx.get(user)).get("role") !== "admin") {
        throw new HttpsError("permission-denied", "관리자 전용 설정이에요.");
      }
      tx.set(device, { token, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    });
  }
  return { enabled };
}

async function sendPush(token, kind, id) {
  const response = await fetch("https://exp.host/--/api/v2/push/send", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal: AbortSignal.timeout(10000),
    body: JSON.stringify({
      to: token,
      title: kind === "report" ? "새 제보가 도착했어요" : "새 문의가 도착했어요",
      body: "눌러서 관리자 페이지에서 확인해 주세요.",
      sound: "default",
      data: { kind, id },
    }),
  });
  if (!response.ok) throw new Error("Push service HTTP " + response.status);
  const { data } = await response.json();
  const ticket = Array.isArray(data) ? data[0] : data;
  if (ticket?.status === "ok") return "accepted";
  if (ticket?.details?.error === "DeviceNotRegistered") return "expired";
  throw new Error("Push ticket rejected: " + (ticket?.details?.error || "unknown"));
}

// Firestore may deliver one event more than once. Keep a bounded list per
// device so a retry for one phone doesn't resend to other successful phones.
async function deliver(db, ref, eventId, kind, id, send) {
  const token = await db.runTransaction(async tx => {
    const row = (await tx.get(ref)).data();
    if (!row) return;
    const recent = row.recent || [];
    const previous = recent.find(entry => entry.id === eventId);
    if (previous?.sent) return;
    if (previous && Date.now() - previous.at < 60000) throw new Error("Push in progress");
    const next = recent.filter(entry => entry.id !== eventId).slice(-127);
    tx.update(ref, { recent: [...next, { id: eventId, at: Date.now() }] });
    return row.token;
  });
  if (!token) return;
  const status = await send(token, kind, id);
  await db.runTransaction(async tx => {
    const row = (await tx.get(ref)).data();
    if (!row) return;
    if (status === "expired") tx.delete(ref);
    else tx.update(ref, { recent: row.recent.map(entry =>
      entry.id === eventId ? { ...entry, sent: true } : entry) });
  });
}

async function notifySubmission(db, event, kind, send = sendPush) {
  // Bound retries during outages and avoid sending stale alerts.
  if (Date.now() - Date.parse(event.time) > 60 * 60 * 1000) return;
  const admins = await db.collection("users").where("role", "==", "admin").select().get();
  await Promise.all(admins.docs.map(async admin => {
    const phones = await admin.ref.collection(devices).get();
    await Promise.all(phones.docs.map(phone =>
      deliver(db, phone.ref, event.id, kind, event.params.id, send)));
  }));
}

module.exports = { setSubmissionPush, notifySubmission, sendPush };
