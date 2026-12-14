import { cert, initializeApp } from "firebase-admin/app";
import { FieldValue, getFirestore } from "firebase-admin/firestore";
import { isExistingRecipe, recipeDocumentId, recipeFileName } from "./recipeIdentity";
import * as fs from "fs";
import * as path from "path";

function readJson<T = any>(p: string): T {
  const raw = fs.readFileSync(p, "utf-8");
  return JSON.parse(raw) as T;
}

type RecipeSeed = {
  id: string;
  [k: string]: any;
};

async function commitInChunks(docs: RecipeSeed[], chunkSize = 450) {
  for (let i = 0; i < docs.length; i += chunkSize) {
    const chunk = docs.slice(i, i + chunkSize);
    const batch = db.batch();

    chunk.forEach((recipe, index) => {
      const ref = db.collection("recipes").doc(recipe.id);
      batch.create(
        ref,
        {
          ...recipe,
          registrationOrder: recipe.registrationOrder ?? i + index,
          updatedAt: FieldValue.serverTimestamp(),
          createdAt: FieldValue.serverTimestamp(),
          isPublic: true,
        },
      );
    });

    await batch.commit();
    console.log(
      `✅ Uploaded ${Math.min(i + chunkSize, docs.length)}/${docs.length}`,
    );
  }
}

async function filterOnlyNewRecipes(
  docs: RecipeSeed[],
  chunkSize = 300,
): Promise<{ newDocs: RecipeSeed[]; existingCount: number }> {
  const existing = new Map<string, string | null>();

  for (let i = 0; i < docs.length; i += chunkSize) {
    const chunk = docs.slice(i, i + chunkSize);
    const ids = new Set(chunk.flatMap((r) => [r.id, recipeDocumentId(r)]));
    const refs = Array.from(ids, (id) => db.collection("recipes").doc(id));
    const snaps = await db.getAll(...refs);
    snaps.forEach((snap) => {
      if (snap.exists) existing.set(snap.id, snap.get("brand") ?? null);
    });
  }

  const newDocs = docs
    .filter((recipe) => !isExistingRecipe(recipe, existing))
    .map((recipe) => ({ ...recipe, id: recipeDocumentId(recipe) }));
  return { newDocs, existingCount: docs.length - newDocs.length };
}

const serviceAccountPath = path.resolve(
  process.cwd(),
  "seed/serviceAccountKey.json",
);
const serviceAccount = readJson<any>(serviceAccountPath);

initializeApp({
  credential: cert(serviceAccount),
});

const db = getFirestore();

async function main() {
  const file = path.resolve(process.cwd(), "seed/brand", recipeFileName());
  const recipes = readJson<RecipeSeed[]>(file);
  const ids = new Set<string>();
  for (const recipe of recipes) {
    if (!recipe.id?.trim()) throw new Error("Missing recipe ID");
    const id = recipeDocumentId(recipe);
    if (ids.has(id)) throw new Error(`Duplicate recipe ID: ${id}`);
    ids.add(id);
  }

  const { newDocs, existingCount } = await filterOnlyNewRecipes(recipes);
  console.log(
    `New recipes: ${newDocs.length}, already existing: ${existingCount}`,
  );

  if (newDocs.length === 0) {
    console.log("✅ Nothing to upload. All recipes already exist.");
    return;
  }

  await commitInChunks(newDocs);
  console.log(`🚀 Upload complete! Added ${newDocs.length} new recipes.`);
}

main().catch((e) => {
  console.error("❌ Upload failed:", e);
  process.exit(1);
});
