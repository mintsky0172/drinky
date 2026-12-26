const { initializeApp } = require("firebase-admin/app");
const { getFirestore } = require("firebase-admin/firestore");
const { onDocumentWritten } = require("firebase-functions/v2/firestore");
const { reconcileEntry } = require("./popularity");

initializeApp();

exports.syncDrinkPopularity = onDocumentWritten(
  {
    document: "users/{uid}/entries/{entryId}",
    region: process.env.POPULARITY_FUNCTION_REGION || "asia-northeast3",
    retry: true,
    maxInstances: 10,
  },
  async (event) => {
    await reconcileEntry(
      getFirestore(),
      `users/${event.params.uid}/entries/${event.params.entryId}`,
    );
  },
);

// Firebase Auth user deletion events are first-generation triggers.
const functions = require("firebase-functions/v1");
const { cleanupDeletedAccount } = require("./accountCleanup");

exports.cleanupDeletedAccount = functions
  .region("asia-northeast3")
  .runWith({ failurePolicy: true, timeoutSeconds: 540 })
  .auth.user()
  .onDelete((user) => cleanupDeletedAccount(getFirestore(), user.uid));

const { onCall } = require("firebase-functions/v2/https");
const { submissionHistory } = require("./submissionHistory");

exports.getMySubmissions = onCall(
  { region: "asia-northeast3", maxInstances: 5 },
  (request) => submissionHistory(getFirestore(), request),
);

const { onDocumentCreated } = require("firebase-functions/v2/firestore");
const { setSubmissionPush, notifySubmission } = require("./adminPush");

const adminPushOptions = { region: "asia-northeast3", maxInstances: 5 };
exports.setAdminSubmissionPush = onCall(adminPushOptions,
  request => setSubmissionPush(getFirestore(), request));
exports.notifyAdminReport = onDocumentCreated(
  { ...adminPushOptions, document: "reports/{id}", retry: true },
  event => notifySubmission(getFirestore(), event, "report"),
);
exports.notifyAdminInquiry = onDocumentCreated(
  { ...adminPushOptions, document: "inquiries/{id}", retry: true },
  event => notifySubmission(getFirestore(), event, "inquiry"),
);
