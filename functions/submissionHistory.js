const { HttpsError } = require("firebase-functions/v2/https");

function text(value) {
  return typeof value === "string" ? value.trim() : "";
}

// Only return fields meant for the author. Staff notes stay on the server.
async function submissionHistory(db, request) {
  const uid = request.auth?.uid;
  if (!uid || uid === "guest" || request.auth.token?.firebase?.sign_in_provider === "anonymous") {
    throw new HttpsError("unauthenticated", "로그인 후 내역을 확인해 주세요.");
  }

  const read = async (collection, fields) => {
    const snapshot = await db.collection(collection).where("createdBy", "==", uid)
      .select("createdBy", "isAnonymous", "createdAt", "message", "status", "reply.text", "reply.updatedAt", ...fields).get();
    const items = [];
    for (const doc of snapshot.docs) {
      const data = doc.data();
      if (data.createdBy !== uid || data.isAnonymous === true) continue;
      const answer = text(data.reply?.text);
      const repliedAt = data.reply?.updatedAt?.toMillis?.();
      // A reply is a staff edit, never part of the original submission.
      const validReply = answer && repliedAt > doc.createTime.toMillis() && repliedAt <= doc.updateTime.toMillis();
      const common = {
        id: doc.id,
        createdAt: data.createdAt?.toMillis?.() ?? null,
        message: text(data.message),
        status: text(data.status) || "open",
        ...(validReply && { reply: { text: answer, updatedAt: repliedAt } }),
      };
      items.push(collection === "reports" ? {
        ...common,
        kind: "report",
        type: text(data.type),
        title: text(data.drinkName) || text(data.title),
        brand: text(data.brand),
      } : {
        ...common,
        kind: "inquiry",
        title: text(data.subject),
        email: text(data.email),
      });
    }
    return items;
  };

  const [reports, inquiries] = await Promise.all([
    read("reports", ["type", "title", "drinkName", "brand"]),
    read("inquiries", ["subject", "email"]),
  ]);
  return [...reports, ...inquiries].sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
}

module.exports = { submissionHistory };
