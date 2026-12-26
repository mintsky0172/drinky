import {
  arrayUnion,
  collection,
  deleteField,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import { adminBrand, duplicateBrands, nutritionFields, variantKey, type NutritionEdit } from "@/src/features/admin/recipeVariants";
import { brandLabel, drinkNameKey } from "@/src/lib/recipeBrand";
import { db } from "../firebase";
import { InquiryDoc, ReportDoc } from "@/src/types/admin";
import { uploadIconToStorage } from "@/src/features/admin/uploadDrinkIcon";
import type { EntryTopping } from "@/src/types/topping";
import { calculateToppingNutrition } from "@/src/features/toppings/caculateToppingNutrition";

export type Recipe = {
  id: string;
  name?: string;
  brand?: string;
  sizeLabel?: string | null;
  category?: string;
  drinkIconKey?: string;
  iconUrl?: string;
  calendarIconKey?: string;
  ingredientIconUrl?: string;
  mlPerServing?: number;
  caffeineMgPerServing?: number | null;
  sugarGPerServing?: number | null;
  calorieKcalPerServing?: number | null;
  isWaterOnly?: boolean;
  isPublic?: boolean;
  normalizedName?: string;
  aliases?: string[];
  searchKeywords?: string[];
  tags?: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
  updatedBy?: string;
  source?: string;
};

type RecipeWriteInput = {
  name: string;
  brand?: string;
  sizeLabel?: string | null;
  category?: string;
  drinkIconKey?: string;
  iconUrl?: string;
  calendarIconKey?: string;
  ingredientIconUrl?: string;
  mlPerServing: number;
  caffeineMgPerServing: number | null;
  sugarGPerServing: number | null;
  calorieKcalPerServing: number | null;
  isWaterOnly: boolean;
  isPublic: boolean;
  normalizedName?: string;
  aliases?: string[];
  searchKeywords?: string[];
  tags?: string[];
};

export async function getUserRole(uid: string) {
  const ref = doc(db, "users", uid);
  const snap = await getDoc(ref);

  if (!snap.exists()) return "user";

  const data = snap.data();

  return data.role ?? "user";
}

export async function getAdminMeta(uid: string) {
  const ref = doc(db, "users", uid);
  const snap = await getDoc(ref);

  if (!snap.exists()) return null;

  const data = snap.data();
  return data.adminMeta ?? null;
}

export async function markReportSeen(uid: string, reportId: string) {
  const ref = doc(db, "users", uid);
  await updateDoc(ref, {
    "adminMeta.reportSeenIds": arrayUnion(reportId),
    "adminMeta.reportsLastSeenAt": serverTimestamp(),
  });
}

export async function markInquirySeen(uid: string, inquiryId: string) {
  const ref = doc(db, "users", uid);
  await updateDoc(ref, {
    "adminMeta.inquirySeenIds": arrayUnion(inquiryId),
    "adminMeta.inquiriesLastSeenAt": serverTimestamp(),
  });
}

export async function setRecipePublic(
  recipeId: string,
  isPublic: boolean,
  adminUid: string,
) {
  const ref = doc(db, "recipes", recipeId);

  await updateDoc(ref, {
    isPublic,
    updatedAt: serverTimestamp(),
    updatedBy: adminUid,
    source: "admin",
  });
}

export async function getReportById(id: string) {
  const ref = doc(db, "reports", id);
  const snap = await getDoc(ref);

  if (!snap.exists()) return null;

  return {
    id: snap.id,
    ...(snap.data() as ReportDoc),
  };
}

export async function getInquiryById(id: string) {
  const ref = doc(db, "inquiries", id);
  const snap = await getDoc(ref);

  if (!snap.exists()) return null;

  return {
    id: snap.id,
    ...(snap.data() as InquiryDoc),
  };
}

export async function updateReportStatus(
  id: string,
  input: {
    status: "open" | "reviewing" | "done" | "rejected";
    adminMemo?: string;
    reply?: string;
  },
) {
  const ref = doc(db, "reports", id);

  await updateDoc(ref, {
    status: input.status,
    adminMemo: input.adminMemo ?? "",
    ...(input.reply?.trim() && { reply: { text: input.reply.trim(), updatedAt: serverTimestamp() } }),
    updatedAt: serverTimestamp(),
  });
}

export async function updateInquiryStatus(
  id: string,
  input: {
    status: "open" | "done";
    adminMemo?: string;
    reply?: string;
  },
) {
  const ref = doc(db, "inquiries", id);

  await updateDoc(ref, {
    status: input.status,
    adminMemo: input.adminMemo ?? "",
    ...(input.reply?.trim() && { reply: { text: input.reply.trim(), updatedAt: serverTimestamp() } }),
    updatedAt: serverTimestamp(),
  });
}

export async function getRecipeGroup(id: string, groupIds?: string) {
  const selected = await getDoc(doc(db, "recipes", id));
  if (!selected.exists() || selected.get("deletedAt")) return null;
  const first = { ...selected.data(), id: selected.id } as Recipe;
  const name = drinkNameKey(first.name ?? "");
  if (!name) return [first];

  // The list already knows all matching IDs. Direct links lack that index.
  const candidates = groupIds
    ? await Promise.all(
        Array.from(new Set<string>(JSON.parse(groupIds)))
          .filter((otherId) => otherId !== id)
          .map((otherId) => getDoc(doc(db, "recipes", otherId))),
      )
    : (await getDocs(collection(db, "recipes"))).docs;
  const siblings = candidates
    .filter((snap) => snap.id !== id && snap.exists() && !snap.get("deletedAt") && drinkNameKey(snap.get("name") ?? "") === name)
    .map((snap) => ({ ...snap.data(), id: snap.id } as Recipe))
    .sort((a, b) => brandLabel(a.brand).localeCompare(brandLabel(b.brand), "ko")
      || (a.mlPerServing ?? 0) - (b.mlPerServing ?? 0));
  return [first, ...siblings];
}

export class DuplicateRecipeError extends Error {}

async function checkAddedBrands(
  inputs: RecipeWriteInput[], original: Recipe | undefined, edits: NutritionEdit[], removedIds: string[],
) {
  const [first] = inputs;
  if (!first) return;
  const sameRecipe = original && first.name === original.name && variantKey(first) === variantKey(original);
  const additions = sameRecipe ? inputs.slice(1) : inputs;
  if (!additions.length) return;

  const recipes = collection(db, "recipes");
  const snapshots = await Promise.all([
    getDocs(query(recipes, where("normalizedName", "==", first.normalizedName ?? first.name.replace(/\s/g, "")))),
    getDocs(query(recipes, where("name", "==", first.name))),
  ]);
  const pending = new Map(edits.map((edit) => [edit.id, edit.changes]));
  const others = snapshots.flatMap((snapshot) =>
    snapshot.docs.filter((item) => item.id !== original?.id && !removedIds.includes(item.id) && !item.get("deletedAt"))
      .map((item) => ({ ...item.data(), ...pending.get(item.id) })),
  );
  const duplicates = duplicateBrands(additions, others);
  if (duplicates.length) {
    throw new DuplicateRecipeError(`이미 등록된 브랜드와 사이즈예요 · ${duplicates.join(", ")}`);
  }
}

function getServingRatio(entry: Record<string, unknown>, mlPerServing: number) {
  const servings = Number(entry.servings ?? 0);
  if (entry.unit === "cup" && Number.isFinite(servings) && servings > 0) {
    return servings;
  }

  const totalMl = Number(entry.totalMl ?? 0);
  if (Number.isFinite(totalMl) && totalMl > 0 && mlPerServing > 0) {
    return totalMl / mlPerServing;
  }

  return 0;
}

async function recalculateRecipeEntryCalories(
  recipeId: string,
  calorieKcalPerServing: number,
  mlPerServing: number,
  uid: string,
) {
  const calories = Math.max(0, Number(calorieKcalPerServing) || 0);
  const servingMl = Math.max(1, Number(mlPerServing) || 1);
  const entriesQuery = query(
    collection(db, "users", uid, "entries"),
    where("drinkId", "==", recipeId),
  );
  const snapshot = await getDocs(entriesQuery);

  let updated = 0;
  for (let i = 0; i < snapshot.docs.length; i += 450) {
    const batch = writeBatch(db);

    snapshot.docs.slice(i, i + 450).forEach((entryDoc) => {
      const entry = entryDoc.data() as Record<string, unknown>;
      if (entry.recipeSnapshot) return;
      updated++;
      const servingRatio = getServingRatio(entry, servingMl);
      const toppings = (entry.toppings ?? []) as EntryTopping[];
      const toppingNutrition = calculateToppingNutrition(toppings);

      batch.update(entryDoc.ref, {
        calorieKcalPerServing: calories,
        totalCalorieKcal: Math.round(calories * servingRatio + toppingNutrition.calories),
        updatedAt: serverTimestamp(),
      });
    });

    await batch.commit();
  }

  return updated;
}

export async function saveRecipes(
  inputs: RecipeWriteInput[],
  adminUid: string,
  options: {
    original?: Recipe;
    edits: NutritionEdit[];
    removedIds: string[];
    independentIcons?: boolean[];
    drinkUri?: string | null;
    ingredientUri?: string | null;
    reportId?: string;
  },
) {
  const { original, removedIds } = options;
  if (!inputs.length && !removedIds.length) throw new Error("No recipes to save");
  await checkAddedBrands(inputs, original, options.edits, removedIds);
  const refs = inputs.map((_, index) =>
    original && index === 0
      ? doc(db, "recipes", original.id)
      : doc(collection(db, "recipes")),
  );
  const sharedIcons: Record<string, unknown> = {};
  if (refs.length && options.drinkUri) {
    const icon = await uploadIconToStorage({
      uri: options.drinkUri,
      folder: "drink-icons",
      entityId: refs[0].id,
      fileBaseName: inputs[0].drinkIconKey || undefined,
    });
    sharedIcons.iconUrl = icon.iconUrl;
    sharedIcons.iconStoragePath = icon.storagePath;
    sharedIcons.iconUpdatedAt = serverTimestamp();
  }
  if (refs.length && options.ingredientUri) {
    const icon = await uploadIconToStorage({
      uri: options.ingredientUri,
      folder: "ingredient-icons",
      entityId: refs[0].id,
      fileBaseName: inputs[0].calendarIconKey || undefined,
    });
    sharedIcons.ingredientIconUrl = icon.iconUrl;
    sharedIcons.ingredientIconStoragePath = icon.storagePath;
    sharedIcons.ingredientIconUpdatedAt = serverTimestamp();
  }

  const batch = writeBatch(db);
  // Retain the recipe ID for historical entries. Public catalog queries require isPublic.
  for (const id of removedIds) {
    batch.update(doc(db, "recipes", id), {
      isPublic: false, deletedAt: serverTimestamp(), updatedAt: serverTimestamp(), updatedBy: adminUid,
    });
  }
  inputs.forEach((input, index) => {
    const payload = {
      ...input,
      ...(options.independentIcons?.[index] ? {} : sharedIcons),
      updatedAt: serverTimestamp(),
      updatedBy: adminUid,
      source: "admin",
    };
    if (original && index === 0) {
      // Only explicitly edited nutrition fields may replace existing data.
      const patch: Record<string, unknown> = { ...input };
      for (const [field] of nutritionFields) delete patch[field];
      delete patch.sizeLabel;
      if (adminBrand(input.brand) === adminBrand(original.brand)) delete patch.brand;
      for (const field of Object.keys(patch)) {
        const before = original[field as keyof Recipe];
        const value = patch[field];
        if (JSON.stringify(value) === JSON.stringify(before) ||
            (before == null && Array.isArray(value) && !value.length)) {
          delete patch[field];
        }
      }
      if (input.name === original.name) delete patch.normalizedName;
      if (input.isPublic === (original.isPublic ?? true)) delete patch.isPublic;
      if (input.isWaterOnly === Boolean(original.isWaterOnly)) delete patch.isWaterOnly;
      if (input.category === (original.category ?? "other")) delete patch.category;
      if (!original.drinkIconKey && !input.drinkIconKey) delete patch.drinkIconKey;
      if (!original.calendarIconKey && !input.calendarIconKey) delete patch.calendarIconKey;
      // Reused images reference an existing URL. Never retain the previous upload's path.
      if (!options.ingredientUri && original.ingredientIconUrl !== input.ingredientIconUrl) {
        if (!input.ingredientIconUrl) patch.ingredientIconUrl = deleteField();
        patch.ingredientIconStoragePath = deleteField();
        patch.ingredientIconUpdatedAt = serverTimestamp();
      }
      const primary = options.edits.find((edit) => edit.id === original.id);
      Object.assign(patch, sharedIcons, primary?.changes);
      if (Object.keys(patch).length) {
        batch.update(refs[index], {
          ...patch, updatedAt: serverTimestamp(), updatedBy: adminUid, source: "admin",
        });
      }
    } else {
      batch.set(refs[index], { ...payload, createdAt: serverTimestamp() });
    }
  });
  for (const edit of options.edits) {
    if (edit.id === original?.id) continue;
    batch.update(doc(db, "recipes", edit.id), {
      ...edit.changes,
      updatedAt: serverTimestamp(),
      updatedBy: adminUid,
      source: "admin",
    });
  }
  if (options.reportId) {
    batch.update(doc(db, "reports", options.reportId), {
      status: "done",
      adminMemo: "관리자 페이지에서 레시피 반영 완료",
      updatedAt: serverTimestamp(),
    });
  }
  await batch.commit();

  // The recipe batch is committed. Never retry the inserts on a backfill error.
  let updated = 0;
  let failed = false;
  for (const edit of options.edits) {
    if (!edit.recalculate) continue;
    try {
      updated += await recalculateRecipeEntryCalories(
        edit.id,
        edit.recalculate.calorieKcalPerServing,
        edit.recalculate.mlPerServing,
        adminUid,
      );
    } catch {
      failed = true;
    }
  }
  return failed ? null : updated;
}
