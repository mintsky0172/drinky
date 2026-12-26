import { useEffect, useState } from "react";
import { collection, onSnapshot, query, where } from "firebase/firestore";
import { db } from "../../lib/firebase";
import { ingredientCatalog, mergeIngredientIcons } from "./ingredientCatalog";

// Uploads use unique timestamped URLs. Share metadata requests across both pickers.
const fingerprints = new Map<string, Promise<string>>();
function fingerprint(url: string): Promise<string> {
  if (!url.startsWith("https://firebasestorage.googleapis.com/")) return Promise.resolve(url);
  const cached = fingerprints.get(url);
  if (cached) return cached;
  const pending = (async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const response = await fetch(url, { method: "HEAD", signal: controller.signal });
      const checksum = response.headers.get("x-goog-hash")?.match(/md5=([^,\s]+)/)?.[1];
      if (response.ok && checksum) return "md5:" + checksum;
      // Some clients expose only the first value of the combined response header.
      if (url.includes("alt=media")) {
        const metadata = await fetch(url.replace("alt=media", "alt=json"), { signal: controller.signal });
        const hash = metadata.ok && (await metadata.json()).md5Hash;
        if (hash) return "md5:" + hash;
      }
    } catch {
      // Keep the individual image available if metadata is temporarily unavailable.
    } finally {
      clearTimeout(timer);
    }
    fingerprints.delete(url);
    return url;
  })();
  fingerprints.set(url, pending);
  return pending;
}

export function useIngredientCatalog(includeHidden = false) {
  const [catalog, setCatalog] = useState(() => ({
    ...ingredientCatalog([]), aliases: new Map<string, string>(),
  }));
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let revision = 0;
    const recipes = query(collection(db, "recipes"), where("ingredientIconUrl", ">", ""));
    const unsubscribe = onSnapshot(recipes, snapshot => {
      const current = ++revision;
      const next = ingredientCatalog(snapshot.docs.map(doc => ({ ...doc.data(), id: doc.id })), includeHidden);
      setFailed(false);
      void Promise.all(next.icons.map(async ({ url }) => [url, await fingerprint(url)] as const))
        .then(pairs => {
          if (current !== revision) return;
          setCatalog({ ...next, ...mergeIngredientIcons(next.icons, new Map(pairs)) });
        });
    }, () => setFailed(true));
    return () => { revision++; unsubscribe(); };
  }, [includeHidden]);
  return { ...catalog, failed };
}
