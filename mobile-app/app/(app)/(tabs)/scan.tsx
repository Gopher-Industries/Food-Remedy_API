// Scan Page tsx

import Header from "@/components/layout/Header";
import Screen from "@/components/layout/Screen";
import IconGeneral from "@/components/icons/IconGeneral";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
import {
  ActivityIndicator,
  AccessibilityInfo,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  View,
} from "react-native";
import {
  Camera,
  CameraType,
  CameraView,
  useCameraPermissions,
} from "expo-camera";
import * as ImagePicker from "expo-image-picker";
import { useNotification } from "@/components/providers/NotificationProvider";
import BarcodeOverlayMask from "@/components/layout/BarcodeOverlayGuide";
import { useProduct } from "@/components/providers/ProductProvider";
import CameraPermission from "@/components/ui/CameraPermission";
import { useIsFocused } from "@react-navigation/native";
import ProductSearchTab from "@/components/ui/ProductSearchTab";
import ActiveProfileBadge from "@/components/ui/ActiveProfileBadge";
import { useModalManager } from "@/components/providers/ModalManagerProvider";
import { color } from "@/app/design/token";
import { useSessionPreferences } from "@/components/providers/SessionPreferencesProvider";
import Tt from "@/components/ui/UIText";
import { useAuth } from "@/components/providers/AuthProvider";
import Input from "@/components/ui/UIInput";
import { normalizeBarcodeCandidate } from "@/server/productBarcode";

export default function ScanPage() {
  const { sessionType } = useAuth();
  const { addNotification } = useNotification();
  const { setBarcode, lookupProductByBarcode, loading } = useProduct();
  const { openModal } = useModalManager();

  const {
    showContainsBadges,
    toggleShowContains,
    toggleAllergenHighlight,
  } = useSessionPreferences();

  const [scanned, setScanned] = useState<boolean>(false);
  const [collapseSheet, setCollapseSheet] = useState(false);
  const [manualBarcode, setManualBarcode] = useState("");
  const [manualEntryVisible, setManualEntryVisible] = useState(false);
  const [manualSubmitting, setManualSubmitting] = useState(false);
  const [manualLookupMessage, setManualLookupMessage] = useState<string | null>(
    null
  );

  const isFocused = useIsFocused();
  const cameraRef = useRef<CameraView>(null);
  const scanAnnouncementRef = useRef(false);
  const manualSubmissionRef = useRef(false);
  const [facing, setFacing] = useState<CameraType>("back");
  const [permission, requestPermission] = useCameraPermissions();

  const toggleCameraFacing = () =>
    setFacing((p) => (p === "back" ? "front" : "back"));

  const handleOpenProfileSelector = () => {
    if (sessionType === "guest") {
      router.push("/(app)/(tabs)/profiles");
      return;
    }

    openModal("profileSelector");
  };

  /**
   * Resume / Page Camera Preview on Focus/blur
   */
  useFocusEffect(
    useCallback(() => {
      if (Platform.OS === "android") {
        // Small delay helps SurfaceView settle before resuming
        const t = setTimeout(
          () => cameraRef.current?.resumePreview?.(),
          80
        );

        return () => {
          clearTimeout(t);
          cameraRef.current?.pausePreview?.();
        };
      }

      return () => {};
    }, [])
  );

  /**
   * Handle Barcode Scanned
   *
   * This is the existing barcode lookup workflow.
   * It is reused by both the live camera scanner
   * and the selected-image barcode scanner.
   */
  const handleBarCodeScanned = ({
    type,
    data,
  }: {
    type: string;
    data: string;
  }) => {
    if (!scanAnnouncementRef.current) {
      scanAnnouncementRef.current = true;
      AccessibilityInfo.announceForAccessibility("Scanning");
    }
    setScanned(true);
    setBarcode(data);
    router.push("/(app)/product");
    setTimeout(() => {
      scanAnnouncementRef.current = false;
      setScanned(false);
    }, 800);
  };

  const handleManualBarcodeSubmit = async () => {
    if (manualSubmissionRef.current || loading) return;

    const result = normalizeBarcodeCandidate(manualBarcode);
    if (!result.ok) {
      setManualLookupMessage("Enter a valid barcode (8, 12, 13, or 14 digits).");
      return;
    }

    manualSubmissionRef.current = true;
    setManualSubmitting(true);
    setManualLookupMessage(null);
    Keyboard.dismiss();

    try {
      const product = await lookupProductByBarcode(result.barcode);
      if (!product) {
        setManualLookupMessage(
          "No product was found, or the lookup failed. Check the barcode and try again."
        );
        return;
      }

      setManualEntryVisible(false);
      setManualBarcode("");
      router.push("/(app)/product");
    } catch (error) {
      console.error("[Scan] Manual barcode lookup failed", error);
      setManualLookupMessage(
        "Unable to look up this barcode. Check your connection and try again."
      );
    } finally {
      manualSubmissionRef.current = false;
      setManualSubmitting(false);
    }
  };

  /**
   * Close Bottom Sheet
   */
  const closeBottomSheet = () => {
    setCollapseSheet(true);

    setTimeout(() => setCollapseSheet(false), 100);
  };

  /**
   * Choose an image containing a barcode and decode it.
   *
   * Barcode image scanning is currently supported on Android only.
   * Once a barcode is detected, the existing barcode scanning
   * workflow is reused.
   */
  const handleChooseBarcodeImage = async () => {
    // Request permission to access the media library
    const { status } =
      await ImagePicker.requestMediaLibraryPermissionsAsync();

    if (status !== "granted") {
      addNotification(
        "Media library permission is required to choose a barcode image.",
        "e"
      );
      return;
    }

    // Open image picker
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: false,
      quality: 1,
    });

    // User cancelled image selection
    if (result.canceled) {
      addNotification("Image selection cancelled.", "n");
      return;
    }

    const imageUri = result.assets[0].uri;

    console.log("Selected barcode image:", imageUri);

    // Product barcode image scanning is not supported on iOS
    if (Platform.OS === "ios") {
      addNotification(
        "Product barcode images are not supported on iOS.",
        "e"
      );
      return;
    }

    try {
      // Scan the selected image for barcodes
      const barcodes = await Camera.scanFromURLAsync(imageUri, [
        "ean13",
        "ean8",
        "upc_a",
        "upc_e",
        "code128",
        "code39",
        "code93",
        "itf14",
        "codabar",
        "qr",
      ]);

      if (barcodes.length === 0) {
        addNotification(
          "Could not detect a barcode in this image.",
          "e"
        );
        return;
      }

      const barcode = barcodes[0].data;

      if (!barcode) {
        addNotification(
          "Could not read the barcode in this image.",
          "e"
        );
        return;
      }

      console.log("Detected barcode:", barcode);

      // Reuse the existing barcode scanning workflow
      handleBarCodeScanned({
        type: "image",
        data: barcode,
      });

      addNotification(
        `Barcode detected: ${barcode}`,
        "s"
      );
    } catch (error) {
      console.error("Barcode scanning failed:", error);

      addNotification(
        "Unable to scan the selected image.",
        "e"
      );
    }
  };

  return (
    <Screen className="relative px-safe pt-safe">
      <Header />

      {/* ACTIVE PROFILE BADGE */}
      <View className="w-[95%] self-center mt-2 mb-3">
        <ActiveProfileBadge
          compact
          onPress={handleOpenProfileSelector}
        />
      </View>

      <View className="w-[95%] self-center mb-2">
        <Pressable
          onPress={() => {
            setManualLookupMessage(null);
            setManualEntryVisible(true);
          }}
          accessibilityRole="button"
          accessibilityLabel="Enter barcode manually"
          className="rounded-lg border border-primary bg-white dark:bg-hsl15 px-4 py-3"
        >
          <Tt className="text-center font-interSemiBold text-primary">
            Enter barcode manually
          </Tt>
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={{
          flex: 1,
          marginTop: 5,
        }}
      >
        {/* CAMERA WRAPPER */}
        {!permission ? (
          <View className="flex-1 items-center justify-center">
            <ActivityIndicator color={color.primary} />
            <Tt className="mt-2 text-hsl30 dark:text-hsl90">
              Preparing camera…
            </Tt>
          </View>
        ) : !permission.granted ? (
          <CameraPermission
            permission={permission}
            requestPermission={requestPermission}
          />
        ) : (
          <Pressable
            onPress={closeBottomSheet}
            className="relative flex-1"
          >
            {/* Only mount CameraView when focused */}
            {isFocused && (
              <CameraView
                ref={cameraRef}
                key={facing}
                style={{ flex: 1 }}
                facing={facing}
                onBarcodeScanned={
                  !scanned && !manualEntryVisible
                    ? handleBarCodeScanned
                    : undefined
                }
              />
            )}

            <BarcodeOverlayMask />

            {/* Camera Switch Button */}
            <View className="absolute right-4 top-4">
              <Pressable
                onPress={toggleCameraFacing}
                accessibilityRole="button"
                accessibilityLabel="Switch camera"
                className="flex flex-col items-center gap-y-1"
              >
                {({ pressed }) => (
                  <IconGeneral
                    type="camera-switch"
                    fill={
                      pressed
                        ? color.primary
                        : "hsl(0, 0%, 100%)"
                    }
                  />
                )}
              </Pressable>
            </View>

            {/* Allergen Toggle Button */}
            {sessionType !== "guest" && (
            <View className="absolute left-4 top-2">
              <Pressable
                onPress={() => {
                  toggleShowContains();
                  toggleAllergenHighlight();
                }}
                className="bg-primary rounded-lg py-3 px-4 flex-row justify-center items-center shadow-lg"
              >
                {({ pressed }) => (
                  <>
                    <IconGeneral
                      type={
                        showContainsBadges
                          ? "visibility-off"
                          : "visibility"
                      }
                      fill="white"
                      size={20}
                    />

                    <Tt className="text-white font-interSemiBold ml-2">
                      {showContainsBadges
                        ? "Hide Allergen Info"
                        : "View Allergen Info"}
                    </Tt>
                  </>
                )}
              </Pressable>
            </View> )}

            {/* Choose Barcode Image Button */}
            <View className="absolute bottom-28 self-center">
              <Pressable
                onPress={handleChooseBarcodeImage}
                className="bg-primary rounded-lg px-6 py-3"
              >
                <Tt className="text-white font-interSemiBold">
                  Choose Barcode Image
                </Tt>
              </Pressable>
            </View>
          </Pressable>
        )}

        {permission?.granted && sessionType !== "guest" && (
          <ProductSearchTab collapsed={collapseSheet} />
        )}
      </ScrollView>

      <Modal
        visible={manualEntryVisible}
        transparent
        animationType="fade"
        onRequestClose={() => {
          Keyboard.dismiss();
          setManualEntryVisible(false);
        }}
      >
        <KeyboardAvoidingView
          className="flex-1 justify-center bg-black/50 px-6"
          behavior={Platform.OS === "ios" ? "padding" : "height"}
        >
          <View className="rounded-2xl bg-white dark:bg-hsl15 p-5">
            <Tt
              accessibilityRole="header"
              className="text-lg font-interBold text-hsl20 dark:text-hsl90 mb-2"
            >
              Enter barcode
            </Tt>
            <Tt className="text-sm text-hsl50 dark:text-hsl70 mb-4">
              Enter the 8, 12, 13, or 14 digit product barcode.
            </Tt>
            <Input
              value={manualBarcode}
              onChangeText={(value) => {
                setManualBarcode(value);
                setManualLookupMessage(null);
              }}
              placeholder="Barcode"
              keyboardType="number-pad"
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="done"
              accessibilityLabel="Product barcode"
              accessibilityHint="Enter 8, 12, 13, or 14 digits"
              onSubmitEditing={handleManualBarcodeSubmit}
              editable={!manualSubmitting}
            />
            {manualLookupMessage && (
              <Tt
                accessibilityRole="alert"
                className="mt-2 text-sm text-red-600"
              >
                {manualLookupMessage}
              </Tt>
            )}
            <View className="mt-4">
              <Pressable
                onPress={handleManualBarcodeSubmit}
                disabled={manualSubmitting || loading}
                accessibilityRole="button"
                accessibilityLabel="Look up product by barcode"
                accessibilityState={{
                  disabled: manualSubmitting || loading,
                  busy: manualSubmitting || loading,
                }}
                className={`h-12 flex-row items-center justify-center rounded-xl bg-primary ${
                  manualSubmitting || loading ? "opacity-50" : ""
                }`}
              >
                {manualSubmitting || loading ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Tt className="text-sm font-interMedium text-white">
                    Look up product
                  </Tt>
                )}
              </Pressable>
            </View>
            <Pressable
              onPress={() => {
                Keyboard.dismiss();
                setManualEntryVisible(false);
              }}
              disabled={manualSubmitting}
              accessibilityRole="button"
              accessibilityLabel="Cancel barcode entry"
              className="mt-4 py-2"
            >
              <Tt className="text-center font-interSemiBold text-hsl50 dark:text-hsl70">
                Cancel
              </Tt>
            </Pressable>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </Screen>
  );
}
