// app/(app)/checkout.tsx

import React, { useEffect } from "react";
import {
  View,
  Pressable,
  ActivityIndicator,
  ScrollView,
  Alert,
} from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import Tt from "@/components/ui/UIText";
import Screen from "@/components/layout/Screen";
import { BackButton } from "@/components/shared";
import IconLogoHoriz from "@/components/icons/IconLogoHoriz";
import { useShoppingList } from "@/hooks/useShoppingList";
import { usePreferences } from "@/components/providers/PreferencesProvider";
import { getShoppingListRecurrenceLabel } from "@/services/sqlDatabase/shoppingListRecurrence";

export default function CheckoutPage() {
  const { listId, shoppedBarcodes } = useLocalSearchParams<{
    listId: string;
    shoppedBarcodes: string | string[];
  }>();

  const insets = useSafeAreaInsets();
  const {
    ready,
    loading,
    currentItems,
    loadList,
    scheduleNextOccurrence,
  } = useShoppingList();
  const { darkMode } = usePreferences();

  useEffect(() => {
    if (ready && listId) {
      loadList(listId);
    }
  }, [ready, listId, loadList]);

  const checkedItems = currentItems.filter((i) => i.isChecked);
  const rawShoppedBarcodes = Array.isArray(shoppedBarcodes)
    ? shoppedBarcodes[0]
    : shoppedBarcodes;
  let shoppedSet = new Set<string>();
  let invalidShoppedBarcodes = false;
  if (rawShoppedBarcodes) {
    try {
      const parsed: unknown = JSON.parse(rawShoppedBarcodes);
      if (
        Array.isArray(parsed) &&
        parsed.every((barcode): barcode is string => typeof barcode === "string")
      ) {
        shoppedSet = new Set(parsed);
      } else {
        invalidShoppedBarcodes = true;
      }
    } catch {
      invalidShoppedBarcodes = true;
    }
  }
  const boughtItems = currentItems.filter(
    (i) => i.isChecked && shoppedSet.has(i.barcode)
  );
  const pendingItems = checkedItems.filter((i) => !shoppedSet.has(i.barcode));

  const getHighlight = (item: any) => {
    const product = item.product;
    if (!product) return "";

    const nutriments = product.nutriments_normalized || product.nutriments || {};
    const ingredients = product.ingredientsText || "";
    const labels = product.labels || [];
    const nutrientLevels = product.nutrientLevels || {};
    const nutriscore = product.nutriscoreGrade;

    const hasIngredientText =
      typeof ingredients === "string" && ingredients.trim().length > 0;
    const hasLabels = labels.length > 0;
    const hasNutrientLevels = Object.keys(nutrientLevels).length > 0;
    const hasNutriments = Object.keys(nutriments).length > 0;

    if (!hasIngredientText && !hasLabels && !hasNutrientLevels && !hasNutriments) {
      return "";
    }

    const toNumber = (value: any) => {
      if (value == null) return null;
      const normalized =
        typeof value === "string" ? value.replace(",", ".") : value;
      const num = Number(normalized);
      return Number.isFinite(num) ? num : null;
    };

    const getNutrient = (keys: string[]) => {
      for (const key of keys) {
        const value = nutriments[key];
        const numeric = toNumber(value);
        if (numeric != null) return numeric;
      }
      return null;
    };

    const sugar = getNutrient(["sugars_g", "sugars_100g", "sugars"]);
    const satFat = getNutrient([
      "saturated_fat_g",
      "saturated-fat_100g",
      "saturated-fat",
    ]);
    const salt = getNutrient(["salt_100g", "salt", "sodium_100g", "sodium_g"]);
    const carbs = getNutrient([
      "carbohydrates_g",
      "carbohydrates_100g",
      "carbohydrates",
    ]);
    const protein = getNutrient(["proteins_g", "proteins_100g", "proteins"]);
    const fiber = getNutrient([
      "fiber_g",
      "fiber_100g",
      "fiber",
      "fibre_100g",
      "fibre",
    ]);

    const isHigh = (
      level: string | undefined,
      value: number | null,
      threshold: number
    ) => {
      if (level === "high") return true;
      if (level === "low") return false;
      return value != null ? value >= threshold : false;
    };

    const isLow = (
      level: string | undefined,
      value: number | null,
      threshold: number
    ) => {
      if (level === "low") return true;
      if (level === "high") return false;
      return value != null ? value <= threshold : false;
    };

    const sugarLevel = nutrientLevels.sugars;
    const satFatLevel = nutrientLevels["saturated-fat"];
    const saltLevel = nutrientLevels.salt;
    const carbLevel = nutrientLevels.carbohydrates;
    const proteinLevel = nutrientLevels.protein;
    const fiberLevel = nutrientLevels.fibre || nutrientLevels.fiber;

    const sugarKnown = sugarLevel != null || sugar != null;
    const satFatKnown = satFatLevel != null || satFat != null;
    const saltKnown = saltLevel != null || salt != null;
    const carbKnown = carbLevel != null || carbs != null;
    const proteinKnown = proteinLevel != null || protein != null;
    const fiberKnown = fiberLevel != null || fiber != null;

    const highSugar = isHigh(sugarLevel, sugar, 15);
    const highSatFat = isHigh(satFatLevel, satFat, 5);
    const highSalt = isHigh(saltLevel, salt, 0.6);
    const highProtein = isHigh(proteinLevel, protein, 12);
    const lowCarbs = isLow(carbLevel, carbs, 10);
    const lowSugar = isLow(sugarLevel, sugar, 5);
    const lowSatFat = isLow(satFatLevel, satFat, 1.5);
    const lowSalt = isLow(saltLevel, salt, 0.12);
    const highFiber = isHigh(fiberLevel, fiber, 6);

    const healthyNutriscore = nutriscore && /^[AB]$/i.test(nutriscore);

    const glutenKeywords = ["wheat", "gluten", "barley", "rye"];
    const ingredientTextLower = ingredients.toLowerCase();
    const hasGluten =
      hasIngredientText &&
      glutenKeywords.some((keyword: string) =>
        ingredientTextLower.includes(keyword)
      );

    const hasGlutenFreeLabel = labels.some(
      (label: string) =>
        label.toLowerCase().includes("gluten") &&
        label.toLowerCase().includes("free")
    );

    const isGlutenFree = hasGlutenFreeLabel || (hasIngredientText && !hasGluten);
    const isOrganic = labels.some((label: string) =>
      label.toLowerCase().includes("organic")
    );

    if (highProtein && proteinKnown) return "💪 Rich in Protein";

    if (
      sugarKnown &&
      satFatKnown &&
      saltKnown &&
      !highSugar &&
      !highSatFat &&
      !highSalt &&
      (healthyNutriscore || (lowSugar && lowSatFat && lowSalt))
    ) {
      return "❤️ Heart Healthy";
    }

    if (carbKnown && lowCarbs && !highSugar && !highSatFat) {
      return "🍞 Low Carb";
    }

    if (isGlutenFree && hasIngredientText) return "🌾 Gluten Free";
    if (isOrganic) return "🌱 Organic";
    if (highFiber && fiberKnown) return "🌾 High Fiber";
    if (lowSugar && sugarKnown) return "🍬 Low Sugar";
    if (highSugar && sugarKnown) return "🍬 High Sugar";

    const nutrition = product.enrichment?.nutrition;

    if (
      nutrition &&
      Array.isArray(nutrition.reasons) &&
      nutrition.reasons.length > 0
    ) {
      const reason = nutrition.reasons[0];
      const reasonText = String(reason).toLowerCase();

      if (reasonText.includes("protein")) return "💪 Rich in Protein";
      if (
        reasonText.includes("low") &&
        (reasonText.includes("sugar") ||
          reasonText.includes("fat") ||
          reasonText.includes("salt"))
      ) {
        return "❤️ Heart Healthy";
      }

      if (reasonText.includes("carb") || reasonText.includes("carbohydrate")) {
        return "🍞 Low Carb";
      }

      if (reasonText.includes("gluten")) return "🌾 Gluten Free";
      if (reasonText.includes("organic")) return "🌱 Organic";

      return nutrition.reasons[0];
    }

    return "";
  };

  const renderProductCard = (item: any, showPlanNext = false) => {
    const highlight = getHighlight(item);
    const plannedDate = item.plannedPurchaseDate
      ? /^\d{4}-\d{2}-\d{2}$/.test(item.plannedPurchaseDate)
        ? new Date(`${item.plannedPurchaseDate}T00:00:00`)
        : new Date(item.plannedPurchaseDate)
      : null;

    return (
      <View
        key={item.barcode}
        className={`py-3.5 px-4 rounded-3xl shadow-sm ${
          darkMode ? "bg-hsl20 shadow-none" : "bg-white"
        }`}
      >
        <View className="flex-1">
          <Tt
            className={`font-interSemiBold text-sm ${
              darkMode ? "text-white" : "text-hsl30"
            }`}
            style={{ flexShrink: 1 }}
          >
            {item.productName}
          </Tt>

          <Tt
            className={`text-xs mt-0.5 ${
              darkMode ? "text-hsl70" : "text-hsl50"
            }`}
          >
            Qty: {item.quantity}
          </Tt>
          {plannedDate && !Number.isNaN(plannedDate.getTime()) && (
            <Tt className={`text-xs mt-0.5 ${darkMode ? "text-hsl70" : "text-hsl50"}`}>
              Next planned: {plannedDate.toLocaleDateString(undefined, {
                day: "numeric",
                month: "short",
                year: "numeric",
              })}
              {item.recurrenceInterval
                ? ` · Repeats ${getShoppingListRecurrenceLabel(item.recurrenceInterval)}`
                : ""}
            </Tt>
          )}
        </View>

        {showPlanNext && item.recurrenceInterval && (
          <Pressable
            onPress={async () => {
              if (!listId) return;
              try {
                const nextDate = await scheduleNextOccurrence(
                  String(listId),
                  item.barcode
                );
                if (!nextDate) {
                  Alert.alert(
                    "Could not schedule next purchase",
                    "This item no longer has a recurring schedule."
                  );
                  return;
                }

                const nextDateLabel = new Date(
                  `${nextDate}T00:00:00`
                ).toLocaleDateString(undefined, {
                  day: "numeric",
                  month: "short",
                  year: "numeric",
                });
                Alert.alert(
                  "Next purchase planned",
                  `Added to your list for ${nextDateLabel}.`
                );
              } catch (error) {
                console.error("Could not schedule next purchase:", error);
                Alert.alert(
                  "Could not schedule next purchase",
                  "Please try again."
                );
              }
            }}
            accessibilityRole="button"
            accessibilityLabel={`Plan next purchase, ${getShoppingListRecurrenceLabel(item.recurrenceInterval)}`}
            className="self-start mt-3 px-3 py-2 rounded-lg bg-primary"
          >
            <Tt className="text-xs font-interSemiBold text-white">
              Plan next ({getShoppingListRecurrenceLabel(item.recurrenceInterval)})
            </Tt>
          </Pressable>
        )}

        {highlight !== "" && (
          <View
            className={`self-start mt-2 px-3 py-1 rounded-lg ${
              darkMode ? "bg-hsl30" : "bg-hsl90"
            }`}
            style={{ maxWidth: "100%" }}
          >
            <Tt
              className={`text-xs font-interSemiBold ${
                darkMode ? "text-white" : "text-hsl30"
              }`}
              style={{ flexShrink: 1 }}
            >
              {highlight}
            </Tt>
          </View>
        )}
      </View>
    );
  };

  if (!ready || loading) {
    return (
      <Screen className={`p-safe ${darkMode ? "bg-hsl15" : "bg-white"}`}>
        <View className="flex-row items-center justify-center py-2">
          <IconLogoHoriz />
        </View>

        <View className="flex-1 items-center justify-center">
          <ActivityIndicator size="large" color="#FF3F3F" />

          <Tt className={`mt-3 text-sm ${darkMode ? "text-hsl70" : "text-hsl50"}`}>
            Loading checkout…
          </Tt>
        </View>
      </Screen>
    );
  }

  return (
    <Screen className={`p-safe ${darkMode ? "bg-hsl15" : "bg-white"}`}>
      <View className="flex-row items-center justify-center py-2">
        <IconLogoHoriz />
      </View>

      <View className="flex-row items-center px-4 mt-4">
        <BackButton
          onPress={() => {
            if (router.canGoBack()) {
              router.back();
            } else if (listId) {
              router.replace({
                pathname: "/(app)/lists/shopping-cart",
                params: { listId },
              });
            } else {
              router.replace("/(app)/(tabs)/cart");
            }
          }}
        />

        <Tt
          className={`text-xl font-interBold ${
            darkMode ? "text-white" : "text-hsl30"
          }`}
        >
          Checkout
        </Tt>
      </View>

      <ScrollView
        className="flex-1"
        contentContainerStyle={{
          paddingHorizontal: 16,
          paddingTop: 16,
          paddingBottom: insets.bottom + 96,
        }}
        showsVerticalScrollIndicator={false}
      >
        {invalidShoppedBarcodes && (
          <Tt className={`mb-4 text-sm ${darkMode ? "text-hsl70" : "text-hsl50"}`}>
            Shopping summary details could not be read. The item list is still available.
          </Tt>
        )}
        <Tt
        className={`text-lg font-interSemiBold ${
          darkMode ? "text-white" : "text-hsl30"
        }`}
        >
          Product List
        </Tt>

        <View className="mt-4 space-y-6">
          <View>
            <Tt
              className={`text-sm font-interSemiBold ${
                darkMode ? "text-white" : "text-hsl30"
              }`}
            >
              Items bought
            </Tt>

            <View className="mt-3 space-y-3">
              {boughtItems.length > 0 ? (
                boughtItems.map((item) => renderProductCard(item, true))
              ) : (
                <Tt
                  className={`text-sm ${
                    darkMode ? "text-hsl70" : "text-hsl50"
                  }`}
                >
                  No items bought yet
                </Tt>
              )}
            </View>
          </View>

        <View>
          <Tt
            className={`text-sm font-interSemiBold ${
              darkMode ? "text-white" : "text-hsl30"
            }`}
          >
            Items pending
          </Tt>

            <View className="mt-3 space-y-3">
              {pendingItems.length > 0 ? (
                pendingItems.map(renderProductCard)
              ) : (
                <Tt
                  className={`text-sm ${
                    darkMode ? "text-hsl70" : "text-hsl50"
                  }`}
                >
                  No items
                </Tt>
              )}
            </View>
          </View>
        </View>
      </ScrollView>

      <View
        className={`absolute bottom-0 left-0 right-0 px-4 py-3 border-t ${
          darkMode
            ? "bg-hsl15 border-hsl20"
            : "bg-white border-hsl90"
        }`}
        style={{ paddingBottom: insets.bottom + 8 }}
      >
        {/* Return to the shopping cart */}
        <Pressable
          onPress={() => router.replace("/(app)/(tabs)")}
          className="flex-row items-center justify-center py-3 rounded-xl bg-primary active:bg-red-600"
        >
          <Tt className="text-white font-interSemiBold text-sm">
           Back to Cart
          </Tt>
        </Pressable>

      </View>
    </Screen>
  );
}