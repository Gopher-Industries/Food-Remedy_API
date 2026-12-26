import React from "react";
import { Pressable, View } from "react-native";
import Tt from "@/components/ui/UIText";
import IconGeneral from "@/components/icons/IconGeneral";
import { Card } from "@/components/shared/Card";
import {
  Gesture,
  GestureDetector,
} from "react-native-gesture-handler";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import type { ShoppingListRecurrence } from "@/types/ShoppingList";
import { getShoppingListRecurrenceLabel } from "@/services/sqlDatabase/shoppingListRecurrence";

interface ShoppingListItemRowProps {
  productName: string;
  brand: string | null;
  quantity: number;
  note?: string | null;
  plannedPurchaseDate: string | null;
  recurrenceInterval: ShoppingListRecurrence | null;
  isSelected: boolean;
  isOverdue: boolean;
  isInCart: boolean;
  onToggleSelected: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onPressItem: () => void;
  onIncreaseQuantity: () => void;
  onDecreaseQuantity: () => void;
  onEditNote: () => void;
  onAddToShoppingCart: () => void;
  onPickPlannedDate: () => void;
}

const formatPlannedDate = (iso: string | null) => {
  if (!iso) return "No planned date";
  const d = /^\d{4}-\d{2}-\d{2}$/.test(iso)
    ? new Date(`${iso}T00:00:00`)
    : new Date(iso);
  if (Number.isNaN(d.getTime())) return "No planned date";
  return d.toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
};

const ACTION_WIDTH = 140;
const SWIPE_THRESHOLD = 60;

export const ShoppingListItemRow: React.FC<ShoppingListItemRowProps> = ({
  productName,
  brand,
  quantity,
  note,
  plannedPurchaseDate,
  recurrenceInterval,
  isSelected,
  isOverdue,
  isInCart,
  onToggleSelected,
  onEdit,
  onDelete,
  onPressItem,
  onIncreaseQuantity,
  onDecreaseQuantity,
  onEditNote,
  onAddToShoppingCart,
  onPickPlannedDate,
}) => {
  const translateX = useSharedValue(0);

  const panGesture = Gesture.Pan()
    .onUpdate(event => {
      const translation = Math.min(0, event.translationX);
      translateX.value = Math.max(translation, -ACTION_WIDTH);
    })
    .onEnd(() => {
      const shouldOpen = translateX.value < -SWIPE_THRESHOLD;
      translateX.value = withTiming(shouldOpen ? -ACTION_WIDTH : 0, {
        duration: 180,
      });
    });

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.value }],
  }));

  const textClassName = "text-hsl30 dark:text-hsl90";

  return (
    <View className="my-1">
      <View className="absolute right-4 top-0 bottom-0 flex-row items-center">
        <Pressable
          onPress={onEdit}
          className="justify-center px-3 py-2 rounded-l-lg bg-amber-500 mr-[1px]"
        >
          <IconGeneral type="edit" fill="#FFFFFF" size={20} />
        </Pressable>

        <Pressable
          onPress={onDelete}
          className="justify-center px-3 py-2 rounded-r-lg bg-[#FF3F3F]"
        >
          <IconGeneral type="delete" fill="#FFFFFF" size={20} />
        </Pressable>
      </View>

      <GestureDetector gesture={panGesture}>
        <Animated.View style={animatedStyle}>
          <Card padding="md">
            <Pressable
              onPress={onPressItem}
              className="flex-row items-start justify-between"
            >
              <Pressable
                onPress={onToggleSelected}
                className="flex-row items-center pt-1"
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <View
                  className={`w-6 h-6 rounded-md border mr-3 items-center justify-center ${
                    isSelected ? "bg-[#FF3F3F1A] border-[#FF3F3F]" : "border-hsl70"
                  }`}
                >
                  {isSelected && (
                    <IconGeneral type="check" fill="#FF3F3F" size={18} />
                  )}
                </View>
              </Pressable>

              <View className="flex-1 pr-2" style={{ minWidth: 0 }}>
                <Tt
                  className={`font-interSemiBold ${textClassName}`}
                  style={{ flexShrink: 1 }}
                >
                  {productName}
                </Tt>

                {brand && (
                  <Tt
                    className="text-xs text-hsl40 dark:text-hsl80"
                    style={{ flexShrink: 1 }}
                  >
                    {brand}
                  </Tt>
                )}

                <View className="flex-row flex-wrap items-center mt-1">
                  <Tt
                    className="text-xs text-hsl40 dark:text-hsl80"
                    style={{ flexShrink: 1 }}
                  >
                    Planned: {formatPlannedDate(plannedPurchaseDate)}
                  </Tt>

                  <Pressable
                    onPress={onPickPlannedDate}
                    accessibilityRole="button"
                    accessibilityLabel="Edit planned date and repeat schedule"
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                    className="ml-2 w-8 h-8 rounded-full items-center justify-center bg-[#FFE5E5] border border-[#FF8A8A]"
                  >
                    <IconGeneral
                      type="calendar"
                      fill="#FF3F3F"
                      size={18}
                    />
                  </Pressable>
                </View>
                {recurrenceInterval && (
                  <Tt className="text-xs text-primary mt-1">
                    Repeats: {getShoppingListRecurrenceLabel(recurrenceInterval)}
                  </Tt>
                )}

                <View className="flex-row flex-wrap items-center mt-2">
                  <View className="flex-row items-center mr-3 mb-1">
                    <Pressable
                      onPress={onDecreaseQuantity}
                      hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                      className="px-1 py-1 rounded bg-hsl95 dark:bg-hsl10 mr-1"
                    >
                      <IconGeneral type="minus" fill="hsl(0,0%,35%)" size={16} />
                    </Pressable>

                    <Tt className="text-xs text-hsl40 dark:text-hsl80">
                      Qty: {quantity}
                    </Tt>

                    <Pressable
                      onPress={onIncreaseQuantity}
                      hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                      className="px-1 py-1 rounded bg-hsl95 dark:bg-hsl10 ml-1"
                    >
                      <IconGeneral type="add" fill="hsl(0,0%,35%)" size={16} />
                    </Pressable>
                  </View>

                  <View className="flex-row items-center flex-1" style={{ minWidth: 0 }}>
                    <Tt
                      className="text-xs text-hsl40 dark:text-hsl80 flex-shrink"
                      style={{ flexShrink: 1 }}
                    >
                      {note ? `Note: ${note}` : "Note: —"}
                    </Tt>

                    <Pressable
                      onPress={onEditNote}
                      hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                      className="ml-2 px-1 py-1 rounded bg-hsl95 dark:bg-hsl10"
                    >
                      <IconGeneral type="edit" fill="hsl(0,0%,35%)" size={14} />
                    </Pressable>
                  </View>
                </View>
              </View>

              <View className="flex-row flex-wrap items-center justify-end ml-2 self-center">
                {isOverdue && (
                  <View className="px-2 py-1 rounded-full bg-[#FF3F3F1A] mr-2">
                    <Tt className="text-[10px] text-[#FF3F3F] font-interSemiBold">
                      Overdue
                    </Tt>
                  </View>
                )}

                
                  <Pressable
                    onPress={onAddToShoppingCart}
                    hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                    className={`px-2 py-2 rounded-xl mr-1 ${isInCart ? "bg-green-500" : "bg-[#FF3F3F]"}`}
                  >
                    <Tt className="text-xs text-center font-interSemiBold text-white">
                      {isInCart ? "In Cart" : "Add to Cart"}
                    </Tt>
                  </Pressable>
                

                <IconGeneral
                  type="chevron-right"
                  fill="hsl(0, 0%, 65%)"
                  size={20}
                />
              </View>
            </Pressable>
          </Card>
        </Animated.View>
      </GestureDetector>
    </View>
  );
};