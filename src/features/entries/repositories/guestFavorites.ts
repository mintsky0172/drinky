import AsyncStorage from "@react-native-async-storage/async-storage";
import type { QuickDrink } from "../quickDrinks";

const key = "drinky.guestFavoriteDrinks";

export async function guestFavorites(): Promise<QuickDrink[]> {
  const saved = await AsyncStorage.getItem(key);
  return saved ? JSON.parse(saved) : [];
}

export function saveGuestFavorites(drinks: QuickDrink[]) {
  return drinks.length
    ? AsyncStorage.setItem(key, JSON.stringify(drinks))
    : AsyncStorage.removeItem(key);
}
