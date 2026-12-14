// Auth deletion is the commit point. All operations are safe to retry after partial success.
async function cleanupDeletedAccount(db, uid) {
  if (!uid || uid.includes("/") || uid === "guest") {
    throw new Error("Invalid account identifier");
  }
  await db.recursiveDelete(db.collection("users").doc(uid));
  for (const name of ["reports", "inquiries"]) {
    const owned = db.collection(name).where("createdBy", "==", uid).limit(400);
    for (;;) {
      const page = await owned.get();
      if (page.empty) break;
      const batch = db.batch();
      for (const doc of page.docs) batch.delete(doc.ref);
      await batch.commit();
    }
  }
}

module.exports = { cleanupDeletedAccount };
