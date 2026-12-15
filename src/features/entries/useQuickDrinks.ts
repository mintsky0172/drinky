import { useEffect, useMemo, useRef, useState } from "react";
import { Alert } from "react-native";
import { arrayRemove, arrayUnion, collection, doc, limit, onSnapshot, orderBy, query, setDoc } from "firebase/firestore";
import { db } from "../../lib/firebase";
import { useAuth } from "../../providers/AuthProvider";
import type { EntryDoc } from "../../types/drinky";
import { listGuestEntries, type GuestEntry } from "./repositories/guestEntriesRepository";
import { guestFavorites, saveGuestFavorites } from "./repositories/guestFavorites";
import { quickLists, type QuickDrink } from "./quickDrinks";

export function useQuickDrinks() {
  const { user, initializing } = useAuth();
  const uid = user?.uid;
  const [history, setHistory] = useState<(EntryDoc | GuestEntry)[] | null>(null);
  const [favorites, setFavorites] = useState<QuickDrink[] | null>(null);
  const [failed, setFailed] = useState(false);
  const writing = useRef(false);

  useEffect(() => {
    setHistory(null);
    setFavorites(null);
    setFailed(false);
    if (initializing) return;
    if (!uid) {
      let active = true;
      Promise.all([listGuestEntries(), guestFavorites()]).then(([entries, saved]) => {
        if (!active) return;
        setHistory(entries.slice(0, 200));
        setFavorites(saved);
      }).catch(() => { if (active) setFailed(true); });
      return () => { active = false; };
    }
    const profile = doc(db, "users", uid);
    const recent = query(collection(profile, "entries"), orderBy("consumedAt", "desc"), limit(200));
    const fail = () => setFailed(true);
    const stopHistory = onSnapshot(recent, snap => {
      setHistory(snap.docs.map(d => d.data() as EntryDoc));
    }, fail);
    const stopFavorites = onSnapshot(profile, snap => setFavorites(snap.data()?.favoriteDrinks ?? []), fail);
    return () => { stopHistory(); stopFavorites(); };
  }, [uid, initializing]);

  const lists = useMemo(() => quickLists(history ?? []), [history]);

  async function toggleFavorite(drink: QuickDrink) {
    if (!favorites || writing.current) return;
    const existing = favorites.find(item => item.id === drink.id);
    writing.current = true;
    try {
      if (uid) {
        await setDoc(doc(db, "users", uid), {
          favoriteDrinks: existing ? arrayRemove(existing) : arrayUnion(drink),
        }, { merge: true });
      } else {
        const next = existing ? favorites.filter(item => item.id !== drink.id) : [...favorites, drink];
        await saveGuestFavorites(next);
        setFavorites(next);
      }
    } catch {
      Alert.alert("즐겨찾기를 변경하지 못했어요", "잠시 후 다시 시도해 주세요.");
    } finally {
      writing.current = false;
    }
  }

  return { ...lists, favorites: favorites ?? [], toggleFavorite, failed, loading: !history || !favorites };
}
