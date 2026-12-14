import React, { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import AppText from "@/src/components/ui/AppText";
import { getRecipeById, type Recipe } from "@/src/lib/admin/adminApi";
import RecipeFormScreen from "@/src/screens/admin/RecipeFormScreen";

export default function RecipeDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [recipe, setRecipe] = useState<Recipe | null>();
  useEffect(() => {
    let active = true;
    setRecipe(undefined);
    getRecipeById(id)
      .then((result) => {
        if (active) setRecipe(result);
      })
      .catch(() => {
        if (active) setRecipe(null);
      });
    return () => {
      active = false;
    };
  }, [id]);

  if (recipe && recipe.id === id) {
    return <RecipeFormScreen key={id} original={recipe} />;
  }

  return (
    <View style={styles.center}>
      {recipe === null ? (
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
