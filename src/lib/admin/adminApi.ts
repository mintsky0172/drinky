import {
  arrayUnion,
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import { duplicateBrands } from "@/src/features/admin/recipeVariants";
import { brandKey } from "@/src/lib/recipeBrand";
import { db } from "../firebase";
import { InquiryDoc, ReportDoc } from "@/src/types/admin";
import { uploadIconToStorage } from "@/src/features/admin/uploadDrinkIcon";
import type { EntryTopping } from "@/src/types/topping";
import { calculateToppingNutrition } from "@/src/features/toppings/caculateToppingNutrition";

export type Recipe = {
  id: string;
  name?: string;
  brand?: string;
  category?: string;
  drinkIconKey?: string;
  iconUrl?: string;
  calendarIconKey?: string;
  ingredientIconUrl?: string;
  mlPerServing?: number;
  caffeineMgPerServing?: number;
  sugarGPerServing?: number;
  calorieKcalPerServing?: number;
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
  category?: string;
  drinkIconKey?: string;
  iconUrl?: string;
  calendarIconKey?: string;
  ingredientIconUrl?: string;
  mlPerServing: number;
  caffeineMgPerServing: number;
  sugarGPerServing: number;
  calorieKcalPerServing: number;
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
  },
) {
  const ref = doc(db, "reports", id);

  await updateDoc(ref, {
    status: input.status,
    adminMemo: input.adminMemo ?? "",
    updatedAt: serverTimestamp(),
  });
}

export async function updateInquiryStatus(
  id: string,
  input: {
    status: "open" | "done";
    adminMemo?: string;
  },
) {
  const ref = doc(db, "inquiries", id);

  await updateDoc(ref, {
    status: input.status,
    adminMemo: input.adminMemo ?? "",
    updatedAt: serverTimestamp(),
  });
}

export async function getRecipeById(recipeId: string) {
  const ref = doc(db, "recipes", recipeId);
  const snap = await getDoc(ref);

  if (!snap.exists()) return null;

  return { ...snap.data(), id: snap.id } as Recipe;
}

export class DuplicateRecipeError extends Error {}

async function checkAddedBrands(inputs: RecipeWriteInput[], original: Recipe) {
  const [first] = inputs;
  const sameBrand = brandKey(first.brand) === brandKey(original.brand);
  const sameName = first.name === original.name;
  const additions = sameBrand && sameName ? inputs.slice(1) : inputs;
  if (!additions.length) return;

  const recipes = collection(db, "recipes");
  const snapshots = await Promise.all([
    getDocs(query(recipes, where("normalizedName", "==", first.normalizedName ?? first.name.replace(/\s/g, "")))),
    getDocs(query(recipes, where("name", "==", first.name))),
  ]);
  const others = snapshots.flatMap((snapshot) =>
    snapshot.docs.filter((item) => item.id !== original.id).map((item) => item.data()),
  );
  const duplicates = duplicateBrands(additions, others);
  if (duplicates.length) {
    throw new DuplicateRecipeError(`이미 등록된 브랜드예요 · ${duplicates.join(", ")}`);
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
    drinkUri?: string | null;
    ingredientUri?: string | null;
    reportId?: string;
  } = {},
) {
  if (!inputs.length) throw new Error("No recipes to create");
  const { original } = options;
  if (original) await checkAddedBrands(inputs, original);
  const refs = inputs.map((_, index) =>
    original && index === 0
      ? doc(db, "recipes", original.id)
      : doc(collection(db, "recipes")),
  );
  const sharedIcons: Record<string, unknown> = {};
  if (options.drinkUri) {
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
  if (options.ingredientUri) {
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
  inputs.forEach((input, index) => {
    const payload = {
      ...input,
      ...sharedIcons,
      updatedAt: serverTimestamp(),
      updatedBy: adminUid,
      source: "admin",
    };
    if (original && index === 0) {
      // Keep legacy brand codes and absent nutrition fields when adding siblings.
      const patch: Record<string, unknown> = { ...payload };
      if (brandKey(input.brand) === brandKey(original.brand)) delete patch.brand;
      for (const field of ["caffeineMgPerServing", "sugarGPerServing", "calorieKcalPerServing"] as const) {
        if (original[field] == null && input[field] === 0) delete patch[field];
      }
      batch.update(refs[index], patch);
    } else {
      batch.set(refs[index], { ...payload, createdAt: serverTimestamp() });
    }
  });
  if (options.reportId) {
    batch.update(doc(db, "reports", options.reportId), {
      status: "done",
      adminMemo: "관리자 페이지에서 레시피 반영 완료",
      updatedAt: serverTimestamp(),
    });
  }
  await batch.commit();

  // The recipe batch is committed. Never retry the inserts on a backfill error.
  if (original && (original.mlPerServing !== inputs[0].mlPerServing ||
      (original.calorieKcalPerServing ?? 0) !== inputs[0].calorieKcalPerServing)) {
    try {
      return await recalculateRecipeEntryCalories(
        original.id, inputs[0].calorieKcalPerServing, inputs[0].mlPerServing, adminUid,
      );
    } catch {
      return null;
    }
  }
  return 0;
}
