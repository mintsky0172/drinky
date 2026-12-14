import React, { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import AppText from "@/src/components/ui/AppText";
import { getRecipeGroup, type Recipe } from "@/src/lib/admin/adminApi";
import RecipeFormScreen from "@/src/screens/admin/RecipeFormScreen";

export default function RecipeDetailScreen() {
  const { id, groupIds } = useLocalSearchParams<{ id: string; groupIds?: string }>();
  const router = useRouter();
  const [recipes, setRecipes] = useState<Recipe[] | null>();
  useEffect(() => {
    let active = true;
    setRecipes(undefined);
    getRecipeGroup(id, groupIds)
      .then((result) => {
        if (active) setRecipes(result);
      })
      .catch(() => {
        if (active) setRecipes(null);
      });
    return () => {
      active = false;
    };
  }, [id, groupIds]);

  if (recipes?.[0]?.id === id) {
    return <RecipeFormScreen key={id} originals={recipes} />;
  }

  return (
    <View style={styles.center}>
      {recipes === null ? (
        <>
          <AppText>레시피를 불러올 수 없어요.</AppText>
          <Pressable hitSlop={10} onPress={() => router.back()}>
            <AppText>목록으로 돌아가기</AppText>
          </Pressable>
        </>
      ) : (
        <ActivityIndicator />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, justifyContent: "center", alignItems: "center", gap: 16 },
});
