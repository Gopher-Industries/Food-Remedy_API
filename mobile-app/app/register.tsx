// Register Page tsx

import React, { useRef, useState } from "react";
import {
  View,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Image,
  Pressable,
} from "react-native";
import { router } from "expo-router";
import { useDirtyForm } from "@/hooks/useDirtyForm";
import Input from "@/components/ui/UIInput";
import IconGeneral from "@/components/icons/IconGeneral";
import Tt from "@/components/ui/UIText";
import { useNotification } from "@/components/providers/NotificationProvider";
import { registerWithEmail } from "@/services";
import { color } from "@/app/design/token";
import { useTheme } from "@/theme";
import { useAuth } from "@/components/providers/AuthProvider";

export default function RegisterPage() {
  const { addNotification } = useNotification();
  const theme = useTheme();
  const { completeAuthentication } = useAuth();
  const { markDirty, markClean, confirmLeave } = useDirtyForm();
  const [firstName, setFirstName] = useState<string>("");
  const [lastName, setLastName] = useState<string>("");
  const [email, setEmail] = useState<string>("");
  const [password, setPassword] = useState<string>("");
  const [confirmPassword, setConfirmPassword] = useState<string>("");
  const [showPassword, setShowPassword] = useState<boolean>(true);
  const [showConfirmPassword, setShowConfirmPassword] = useState<boolean>(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const registrationSubmissionRef = useRef(false);

  /**
   * Handle Register account
   * @returns
   */
  const handleRegister = async () => {
    if (registrationSubmissionRef.current || loading) return;
    setErrorMessage("");
    const validFirstName = firstName.trim();
    const validLastName = lastName.trim();
    const validEmail = email.trim().toLowerCase();
    const validPassword = password;
    const validConfirmPassword = confirmPassword;

    if (!validFirstName) {
      setErrorMessage("Enter a valid first name");
      return;
    }
    if (!validLastName) {
      setErrorMessage("Enter a valid last name");
      return;
    }
    if (!validEmail) {
      setErrorMessage("Enter a valid email");
      return;
    }
    const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailPattern.test(validEmail)) {
      setErrorMessage("Enter a valid email format");
      return;
    }
    if (!validPassword.trim()) {
      setErrorMessage("Enter a valid password");
      return;
    }
    if (validPassword.length < 8) {
      setErrorMessage("Password must be at least 8 characters long.");
      return;
    }
    if (validPassword !== validConfirmPassword) {
      setErrorMessage("Passwords do not match.");
      return;
    }

    registrationSubmissionRef.current = true;
    setLoading(true);
    try {
      const status = await registerWithEmail(
        validFirstName,
        validLastName,
        validEmail,
        validPassword,
      );
      if (!status.success) {
        setErrorMessage(
          status.message ??
            "Unable to complete registration. Please try again.",
        );
        return;
      }

      await completeAuthentication();
      addNotification("Registered Account!", "s");
      markClean();
    } catch (error) {
      console.error("Error registering:", error);
      setErrorMessage("Unable to complete registration. Please try again.");
    } finally {
      setLoading(false);
      registrationSubmissionRef.current = false;
    }
  };

  return (
    <ScrollView
      className="flex-1 p-safe"
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ flexGrow: 1, justifyContent: "center" }}
      style={{ backgroundColor: theme.colors.background }}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        className="flex-1"
      >
        <View className="justify-center flex-1 w-[90%] self-center">
          <View className="items-center">
            <Image
              source={require("../assets/images/FoodRemedyLogo.png")}
              className="w-[50%] aspect-[3/1] max-w-[300px] h-auto"
              resizeMode="contain"
            />
          </View>

          {loading && (
            <View className="mt-8 items-center">
              <ActivityIndicator size="large" color="#FF3F3F" />
              <Tt className="mt-3 text-center">Creating your account…</Tt>
            </View>
          )}

          {!loading && (
            <>
              {errorMessage && (
                <View className="bg-[#FCCACA] border border-primary rounded-md px-4 py-2 mt-8">
                  <Tt
                    accessibilityRole="alert"
                    className="text-center text-primary font-interSemiBold"
                  >
                    {errorMessage}
                  </Tt>
                </View>
              )}

              {/* First Name Input */}
              <Input
                className="py-3 mt-8"
                placeholder="First Name"
                value={firstName}
                onChangeText={(text) => {
                  setFirstName(text);
                  markDirty();
                }}
                keyboardType="default"
                autoCapitalize="none"
                autoComplete="off"
                autoCorrect={false}
              />

              {/* Last Name Input */}
              <Input
                className="py-3 mt-4"
                placeholder="Last Name"
                value={lastName}
                onChangeText={(text) => {
                  setLastName(text);
                  markDirty();
                }}
                keyboardType="default"
                autoCapitalize="none"
                autoComplete="off"
                autoCorrect={false}
              />

              {/* Email Input */}
              <Input
                className="py-3 mt-4"
                placeholder="Email"
                value={email}
                onChangeText={(text) => {
                  setEmail(text);
                  markDirty();
                }}
                keyboardType="email-address"
                autoCapitalize="none"
                autoComplete="off"
                autoCorrect={false}
              />

              {/* Password Input */}
              <View className="relative mt-4">
                <Input
                  className="py-3"
                  value={password}
                  onChangeText={(text) => {
                    setPassword(text);
                    markDirty();
                  }}
                  placeholder="Password"
                  secureTextEntry={showPassword}
                  autoCapitalize="none"
                  autoComplete="off"
                  autoCorrect={false}
                />

                <Pressable
                  onPress={() => setShowPassword((previous) => !previous)}
                  accessibilityRole="button"
                  accessibilityLabel={
                    showPassword ? "Show password" : "Hide password"
                  }
                  className="absolute right-4 top-1/2 -translate-y-1/2"
                  style={({ pressed }) => [
                    { borderColor: pressed ? "#FF3EB5" : "hsl(0 0% 13%)" },
                  ]}
                  hitSlop={{ top: 20, bottom: 20, left: 20, right: 20 }}
                >
                  {({ pressed }) => (
                    <View
                      accessible={false}
                      importantForAccessibility="no"
                      pointerEvents="none"
                    >
                      <IconGeneral
                        type={showPassword ? "visibility" : "visibility-off"}
                        fill={pressed ? color.primary : "hsl(0 0% 70%)"}
                      />
                    </View>
                  )}
                </Pressable>
              </View>

              {/* Confirm Password Input */}
              <View className="relative mt-4">
                <Input
                  className="py-3"
                  value={confirmPassword}
                  onChangeText={(text) => {
                    setConfirmPassword(text);
                    markDirty();
                  }}
                  placeholder="Confirm Password"
                  secureTextEntry={showConfirmPassword}
                  autoCapitalize="none"
                  autoComplete="off"
                  autoCorrect={false}
                />

                <Pressable
                  onPress={() =>
                    setShowConfirmPassword((previous) => !previous)
                  }
                  accessibilityRole="button"
                  accessibilityLabel={
                    showConfirmPassword ? "Show password" : "Hide password"
                  }
                  className="absolute right-4 top-1/2 -translate-y-1/2"
                  style={({ pressed }) => [
                    { borderColor: pressed ? "#FF3EB5" : "hsl(0 0% 13%)" },
                  ]}
                  hitSlop={{ top: 20, bottom: 20, left: 20, right: 20 }}
                >
                  {({ pressed }) => (
                    <View
                      accessible={false}
                      importantForAccessibility="no"
                      pointerEvents="none"
                    >
                      <IconGeneral
                        type={
                          showConfirmPassword ? "visibility" : "visibility-off"
                        }
                        fill={pressed ? color.primary : "hsl(0 0% 70%)"}
                      />
                    </View>
                  )}
                </Pressable>
              </View>

              {/* Register Button */}
              <Pressable
                onPress={handleRegister}
                disabled={loading}
                accessibilityRole="button"
                accessibilityState={{ disabled: loading, busy: loading }}
                className="bg-primary rounded-lg py-3 mt-8 border border-primary active:bg-transparent disabled:opacity-60"
              >
                {loading ? (
                  <View className="flex-row items-center justify-center">
                    <ActivityIndicator color="#FFFFFF" />
                    <Tt className="ml-2 text-center text-lg font-interSemiBold text-white">
                      Creating account…
                    </Tt>
                  </View>
                ) : (
                  <Tt className="text-center text-2xl font-interSemiBold text-white">
                    Register
                  </Tt>
                )}
              </Pressable>

              {/* Navigating to login */}
              <View className="flex-row justify-center items-center mt-12">
                <Tt className="text-sm">Already have an account? </Tt>
                <Pressable
                  onPress={() => confirmLeave(() => router.replace("/login"))}
                >
                  <Tt className="text-sm text-primary font-interSemiBold">
                    Log in
                  </Tt>
                </Pressable>
              </View>
            </>
          )}
        </View>
      </KeyboardAvoidingView>
    </ScrollView>
  );
}
