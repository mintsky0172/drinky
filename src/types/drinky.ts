import type { Timestamp, FieldValue } from "firebase/firestore";
import { EntryTopping } from "./topping";

// 브랜드가 정한 사이즈명 (예: S, Tall, 그란데)
export type SizeLabel = string;
export type Unit = "cup" | "ml";

// 레시피북에서 오는 데이터
export type DrinkRecipe = {
  id: string;
  name: string;
  drinkIconKey: string;
  calendarIconKey: string;
  isWaterOnly: boolean; // 수분 합산 여부(순수 물만 true)
  baseMl: number; // 355, 473, 200 등
  caffeineMgPerBase: number; // baseMl 기준 카페인
  sugarGPerBase: number; // baseMl 기준 당
};

export type RecipeSnapshot = {
  brand: string | null;
  mlPerServing: number;
  caffeineMgPerServing: number | null;
  sugarGPerServing: number | null;
  calorieKcalPerServing: number | null;
};

// Firestore entries 문서 스키마
export type EntryDoc = {
  dateKey: string; // YYYY-MM-DD;
  consumedAt: Timestamp; // 유저가 마신 시각
  createdAt: Timestamp | FieldValue; // serverTimestamp()
  updatedAt: Timestamp | FieldValue;

  drinkId?: string;
  drinkName: string;

  recipeSnapshot?: RecipeSnapshot | null;
  // 기존 장소 입력값. 레시피 브랜드와 별도로 유지한다.
  brandLabel?: string | null;
  brandNormalized?: string | null;

  iconKey: string;
  calendarIconUrl?: string | null;
  isWaterOnly: boolean;

  sizeLabel?: SizeLabel | null;

  servings: number;
  unit: Unit;
  mlPerUnit: number;
  totalMl: number;

  totalCaffeineMg: number;
  totalSugarG: number;
  totalCalorieKcal: number;
  calorieKcalPerServing?: number | null;

  waterMl: number; // isWaterOnly ? totalMl : 0

  memo?: string | null;
  toppings?: EntryTopping[];
};
