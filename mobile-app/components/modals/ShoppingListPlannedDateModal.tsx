import React, { useMemo, useState, useEffect } from "react";
import {
  View,
  Pressable,
  Platform,
  TextInput,
  ScrollView,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import ModalWrapper from "@/components/modals/ModalAWrapper";
import Tt from "@/components/ui/UIText";
import { Button } from "@/components/shared/Button";
import type { ShoppingListRecurrence } from "@/types/ShoppingList";

interface ShoppingListPlannedDateModalProps {
  editingItem: {
    barcode: string;
    productName: string;
    plannedPurchaseDate: string | null;
    recurrenceInterval: ShoppingListRecurrence | null;
    recurrenceAnchorDate: string | null;
  } | null;
  today: Date;
  closeModal: (key: string) => void;
  setEditingItem: React.Dispatch<
    React.SetStateAction<ShoppingListPlannedDateModalProps["editingItem"]>
  >;
  saveSchedule: (
    barcode: string,
    plannedPurchaseDate: string | null,
    recurrenceInterval: ShoppingListRecurrence | null,
    recurrenceAnchorDate: string | null
  ) => Promise<void>;
}

const formatDateInputValue = (date: Date) => {
  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(2, "0");
  const day = `${date.getDate()}`.padStart(2, "0");

  return `${year}-${month}-${day}`;
};

const ShoppingListPlannedDateModal: React.FC<
  ShoppingListPlannedDateModalProps
> = ({
  editingItem,
  today,
  closeModal,
  setEditingItem,
  saveSchedule,
}) => {
  const insets = useSafeAreaInsets();

  const RNDateTimePicker = useMemo(() => {
    if (Platform.OS === "ios" || Platform.OS === "android") {
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const mod = require("@react-native-community/datetimepicker");
      return mod.default ?? mod;
    }

    return null;
  }, []);

  const initialDate =
    editingItem?.plannedPurchaseDate
      ? new Date(`${editingItem.plannedPurchaseDate}T00:00:00`)
      : today;

  const [tempDate, setTempDate] = useState<Date>(initialDate);
  const [recurrenceInterval, setRecurrenceInterval] =
    useState<ShoppingListRecurrence | null>(
      editingItem?.recurrenceInterval ?? null
    );
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    setTempDate(initialDate);
    setRecurrenceInterval(editingItem?.recurrenceInterval ?? null);
    setSaveError(null);
  }, [editingItem]);

  const handleClose = () => {
    setEditingItem(null);
    closeModal("editPlannedDate");
  };

  const handleSave = async () => {
    if (!editingItem) return;

    const plannedPurchaseDate = formatDateInputValue(tempDate);
    const canKeepAnchor =
      recurrenceInterval === editingItem.recurrenceInterval &&
      plannedPurchaseDate === editingItem.plannedPurchaseDate;
    const recurrenceAnchorDate = recurrenceInterval
      ? canKeepAnchor
        ? editingItem.recurrenceAnchorDate ?? plannedPurchaseDate
        : plannedPurchaseDate
      : null;

    setSaving(true);
    try {
      await saveSchedule(
        editingItem.barcode,
        plannedPurchaseDate,
        recurrenceInterval,
        recurrenceAnchorDate
      );
      handleClose();
    } catch (error) {
      console.error("Could not save shopping schedule:", error);
      setSaveError("Could not save this schedule. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const handleClearDate = async () => {
    if (!editingItem) return;

    setSaving(true);
    try {
      await saveSchedule(editingItem.barcode, null, null, null);
      handleClose();
    } catch (error) {
      console.error("Could not clear shopping schedule:", error);
      setSaveError("Could not clear this schedule. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const handleQuickSet = (daysToAdd: number) => {
    const d = new Date(today);

    d.setDate(d.getDate() + daysToAdd);

    setTempDate(d);
  };

  return (
    <ModalWrapper modalKey="editPlannedDate">
      {editingItem && (
        <View
          className="flex-1 justify-center items-center px-6"
          style={{
            paddingTop: insets.top + 16,
            paddingBottom: insets.bottom + 16,
          }}
        >
          <ScrollView
            className="w-full"
            contentContainerStyle={{ flexGrow: 1, justifyContent: "center" }}
            keyboardShouldPersistTaps="handled"
          >
          <View className="bg-white dark:bg-hsl15 rounded-2xl p-4 w-full">
            <Tt className="font-interSemiBold text-lg mb-2">
              Planned date
            </Tt>

            <Tt className="text-sm text-hsl40 dark:text-hsl80 mb-4">
              {editingItem.productName}
            </Tt>

            {saveError && (
              <Tt accessibilityRole="alert" className="text-sm text-primary mb-3">
                {saveError}
              </Tt>
            )}

            <Tt className="text-sm font-interMedium mb-2">
              Repeat schedule
            </Tt>
            <View className="flex-row flex-wrap gap-2 mb-4">
              {(
                [
                  [null, "Does not repeat"],
                  ["weekly", "Weekly"],
                  ["biweekly", "Every 2 weeks"],
                  ["monthly", "Monthly"],
                ] as const
              ).map(([value, label]) => {
                const selected = recurrenceInterval === value;
                return (
                  <Pressable
                    key={label}
                    onPress={() => setRecurrenceInterval(value)}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: selected }}
                    className={`px-3 py-2 rounded-full border ${
                      selected
                        ? "bg-primary border-primary"
                        : "border-hsl80 dark:border-hsl30"
                    }`}
                  >
                    <Tt className={selected ? "text-white" : "text-hsl30 dark:text-hsl90"}>
                      {label}
                    </Tt>
                  </Pressable>
                );
              })}
            </View>

            <View className="gap-2 mb-4">
              <Button
                title="Today"
                onPress={() => handleQuickSet(0)}
              />

              <Button
                title="Tomorrow"
                onPress={() => handleQuickSet(1)}
              />

              <Button
                title="Next Week"
                onPress={() => handleQuickSet(7)}
              />
            </View>

            {Platform.OS === "web" ? (
              <View className="mb-4 rounded-xl border border-hsl90 dark:border-hsl20 p-3 bg-white">
                <Tt className="text-sm text-hsl40 dark:text-hsl80 mb-2">
                  Pick a date
                </Tt>

                <TextInput
                  value={formatDateInputValue(tempDate)}
                  onChangeText={(value) => {
                    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return;
                    const parsed = new Date(`${value}T00:00:00`);

                    if (Number.isNaN(parsed.getTime())) return;

                    setTempDate(parsed);
                  }}
                  placeholder="YYYY-MM-DD"
                  className="border border-hsl80 rounded-xl px-3 py-3 text-black"
                />
              </View>
            ) : (
              RNDateTimePicker && (
                <View className="mb-4 rounded-xl overflow-hidden border border-hsl90 dark:border-hsl20">
                  <RNDateTimePicker
                    value={tempDate}
                    mode="date"
                    display={Platform.OS === "ios" ? "inline" : "calendar"}
                    minimumDate={today}
                    themeVariant="light"
                    onChange={(event: any, date?: Date) => {
                      if (Platform.OS === "android") {
                        if (event?.type === "dismissed") {
                          return;
                        }
                      }

                      if (date) {
                        setTempDate(date);
                      }
                    }}
                  />
                </View>
              )
            )}

            <Button
              title="OK"
              onPress={handleSave}
              disabled={saving}
            />

            <View className="h-2" />

            <Button
              variant="outline"
              title="Clear planned date"
              onPress={handleClearDate}
              disabled={saving}
            />

            <View className="h-3" />

            <Pressable
              onPress={handleClose}
              className="items-center"
            >
              <Tt className="text-sm text-hsl40 dark:text-hsl80">
                Cancel
              </Tt>
            </Pressable>
          </View>
          </ScrollView>
        </View>
      )}
    </ModalWrapper>
  );
};

export default ShoppingListPlannedDateModal;