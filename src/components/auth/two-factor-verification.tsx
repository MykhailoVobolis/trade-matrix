"use client";

import { useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { LoaderCircleIcon, ChevronLeftIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { AuthFormShell } from "@/components/auth/auth-form-shell";
import { AuthInlineMessage } from "@/components/auth/auth-inline-message";
import { AuthOtpFields } from "@/components/auth/auth-otp-fields";
import { AuthWithVisualLayout } from "@/components/auth/auth-with-visual-layout";
import { Button } from "@/components/ui/button";
import {
  AuthFlowError,
  resendTwoFactorCodeRequest,
  verifyTwoFactorRequest,
} from "@/lib/auth/auth-api";
import { ApiError } from "@/lib/api/http-client";
import { useAuthSessionStore } from "@/lib/auth/auth-session-store";
import {
  getAuthSessionGeneration,
  isAuthSessionGenerationCurrent,
} from "@/lib/auth/auth-session-sync";
import { verifyCodeSchema } from "@/lib/auth/auth-schemas";
import { useAuthTwoFactorStore } from "@/lib/auth/auth-two-factor-store";

type TwoFactorVerificationProps = {
  method: "email" | "totp";
};

const maxAttempts = 3;

type TwoFactorChallengeIdentity = {
  authGeneration: number;
  issuedAt: string | null;
  twoFactorToken: string | null;
};

export function TwoFactorVerification({ method }: TwoFactorVerificationProps) {
  const router = useRouter();
  const challenge = useAuthTwoFactorStore((state) => state.pendingChallenge);
  const completeChallenge = useAuthTwoFactorStore(
    (state) => state.completeChallenge,
  );
  const clearChallenge = useAuthTwoFactorStore((state) => state.clearChallenge);
  const completeSignIn = useAuthSessionStore((state) => state.completeSignIn);
  const cancelPendingBootstrap = useAuthSessionStore(
    (state) => state.cancelPendingBootstrap,
  );
  const verifyInFlightRef = useRef(false);
  const resendInFlightRef = useRef(false);
  const [code, setCode] = useState("");
  const [isCodeComplete, setIsCodeComplete] = useState(false);
  const [attemptCount, setAttemptCount] = useState(0);
  const [isLocked, setIsLocked] = useState(false);
  const [hasInvalidCode, setHasInvalidCode] = useState(false);
  const [status, setStatus] = useState<{
    title: string;
    message: string;
    variant: "error" | "warning";
  } | null>(null);

  function isCurrentChallenge(identity: TwoFactorChallengeIdentity) {
    if (!isAuthSessionGenerationCurrent(identity.authGeneration)) return false;

    const currentChallenge = useAuthTwoFactorStore.getState().pendingChallenge;

    if (identity.issuedAt === null && identity.twoFactorToken === null) {
      return currentChallenge === null;
    }

    return Boolean(
      currentChallenge &&
      currentChallenge.issuedAt === identity.issuedAt &&
      currentChallenge.twoFactorToken === identity.twoFactorToken,
    );
  }

  function handleAccessRestriction(error: unknown) {
    if (
      !(error instanceof ApiError) ||
      (error.code !== "ACCOUNT_BLOCKED" && error.code !== "ACCESS_EXPIRED")
    ) {
      return false;
    }

    clearChallenge();
    router.replace("/app/sign-in");
    return true;
  }

  const fieldErrorMessage =
    status?.variant === "error" ? status.message : undefined;
  const bannerStatus = status?.variant === "warning" ? status : null;

  const verifyMutation = useMutation({
    mutationFn: ({
      code: submittedCode,
      twoFactorToken,
    }: TwoFactorChallengeIdentity & { code: string }) =>
      verifyTwoFactorRequest({
        code: submittedCode,
        twoFactorToken,
      }),
    onSuccess: (
      { redirectTo, accessToken, currentUser },
      challengeIdentity,
    ) => {
      if (!isCurrentChallenge(challengeIdentity)) return;

      completeSignIn({
        accessToken,
        currentUser,
      });
      completeChallenge();
      router.replace(redirectTo);
    },
    onError: (error, challengeIdentity) => {
      if (handleAccessRestriction(error)) return;
      if (!isCurrentChallenge(challengeIdentity)) return;

      if (error instanceof AuthFlowError) {
        if (error.code === "invalid_code") {
          const nextAttempt = attemptCount + 1;
          setAttemptCount(nextAttempt);
          setHasInvalidCode(true);

          if (nextAttempt >= maxAttempts) {
            setIsLocked(true);
            setStatus({
              title: "Too many attempts",
              message:
                method === "totp"
                  ? "You have reached the retry limit. Wait a moment and use a fresh code from your authenticator app."
                  : "You have reached the retry limit. Request a new code to continue.",
              variant: "warning",
            });
            return;
          }

          setStatus({
            title: "Invalid code",
            message:
              method === "totp"
                ? "That code is invalid. Check the current code in your authenticator app and try again."
                : error.message,
            variant: "error",
          });
          return;
        }

        if (error.code === "expired_code") {
          setHasInvalidCode(false);
          setStatus({
            title: "Code expired",
            message:
              method === "totp"
                ? "That authenticator code has expired. Enter the latest code from your app and try again."
                : error.message,
            variant: "warning",
          });
          return;
        }
      }

      setHasInvalidCode(false);
      setStatus({
        title: "Verification failed",
        message:
          error instanceof Error
            ? error.message
            : "We couldn't verify the code. Try again.",
        variant: "error",
      });
    },
  });

  const resendMutation = useMutation({
    mutationFn: ({ twoFactorToken }: TwoFactorChallengeIdentity) =>
      resendTwoFactorCodeRequest({
        twoFactorToken,
      }),
    onSuccess: (response, challengeIdentity) => {
      if (!isCurrentChallenge(challengeIdentity)) return;

      setAttemptCount(0);
      setIsLocked(false);
      setHasInvalidCode(false);
      setStatus(null);
      useAuthTwoFactorStore.getState().startChallenge({
        method: response.method,
        twoFactorToken: response.twoFactorToken,
        redirectTo: challenge?.redirectTo ?? "/app",
      });
    },
    onError: (error, challengeIdentity) => {
      if (handleAccessRestriction(error)) return;
      if (!isCurrentChallenge(challengeIdentity)) return;
    },
  });

  async function handleSubmit() {
    if (
      verifyInFlightRef.current ||
      resendInFlightRef.current ||
      verifyMutation.isPending ||
      resendMutation.isPending
    ) {
      return;
    }

    const parsed = verifyCodeSchema.safeParse({ code });

    if (!parsed.success) {
      setHasInvalidCode(false);
      setStatus({
        title: "Incomplete code",
        message: parsed.error.issues[0]?.message ?? "Enter the full code.",
        variant: "error",
      });
      return;
    }

    setHasInvalidCode(false);
    setStatus(null);
    verifyMutation.reset();
    verifyInFlightRef.current = true;

    try {
      await verifyMutation.mutateAsync({
        authGeneration: getAuthSessionGeneration(),
        code: parsed.data.code,
        issuedAt: challenge?.issuedAt ?? null,
        twoFactorToken: challenge?.twoFactorToken ?? null,
      });
    } catch {
      // The mutation error is handled via onError state updates.
    } finally {
      verifyInFlightRef.current = false;
    }
  }

  function handleBack() {
    clearChallenge();
    cancelPendingBootstrap();
  }

  return (
    <AuthWithVisualLayout
      title="2FA Required"
      description={
        method === "totp"
          ? "Open your authenticator app and enter the current 6-digit verification code."
          : "We've sent a 6-digit verification code to your email. Please enter it below."
      }
      topAction={
        <Button
          nativeButton={false}
          render={<Link href="/app/sign-in" />}
          variant="outline"
          size="lg"
          className="w-fit px-5"
          onClick={handleBack}
        >
          <ChevronLeftIcon className="size-4" />
          Back
        </Button>
      }
    >
      <AuthFormShell className="border-none bg-transparent shadow-none ring-0">
        {bannerStatus ? (
          <AuthInlineMessage
            variant={bannerStatus.variant}
            title={bannerStatus.title}
            className="mb-6"
          >
            {bannerStatus.message}
          </AuthInlineMessage>
        ) : null}
        <AuthOtpFields
          onResend={
            method === "email"
              ? async () => {
                  if (
                    verifyInFlightRef.current ||
                    resendInFlightRef.current ||
                    verifyMutation.isPending ||
                    resendMutation.isPending
                  ) {
                    return;
                  }

                  resendInFlightRef.current = true;
                  try {
                    await resendMutation.mutateAsync({
                      authGeneration: getAuthSessionGeneration(),
                      issuedAt: challenge?.issuedAt ?? null,
                      twoFactorToken: challenge?.twoFactorToken ?? null,
                    });
                  } finally {
                    resendInFlightRef.current = false;
                  }
                }
              : undefined
          }
          resendCountdownSeconds={30}
          disabled={verifyMutation.isPending || resendMutation.isPending}
          invalid={hasInvalidCode}
          fieldError={fieldErrorMessage}
          onEnter={
            isLocked || verifyMutation.isPending || resendMutation.isPending
              ? undefined
              : handleSubmit
          }
          footerText={
            method === "totp"
              ? "Use the latest code shown in your authenticator app."
              : undefined
          }
          onCompleteChange={(nextCode, complete) => {
            setCode(nextCode);
            setIsCodeComplete(complete);
            if (hasInvalidCode) {
              setHasInvalidCode(false);
            }
            if (status?.variant === "error") {
              setStatus(null);
            }
          }}
        />
        <Button
          size="lg"
          className="mt-8 h-12 w-full rounded-xl text-base"
          disabled={
            !isCodeComplete ||
            verifyMutation.isPending ||
            resendMutation.isPending ||
            isLocked
          }
          onClick={handleSubmit}
        >
          {verifyMutation.isPending || resendMutation.isPending ? (
            <>
              <LoaderCircleIcon className="animate-spin" />
              {verifyMutation.isPending ? "Verifying..." : "Sending..."}
            </>
          ) : (
            "Confirm Code"
          )}
        </Button>
      </AuthFormShell>
    </AuthWithVisualLayout>
  );
}
