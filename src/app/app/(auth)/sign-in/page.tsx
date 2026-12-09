"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { LoaderCircleIcon } from "lucide-react";
import { AuthDivider } from "@/components/auth/auth-divider";
import { AuthFieldError } from "@/components/auth/auth-field-error";
import { AuthFormShell } from "@/components/auth/auth-form-shell";
import { AuthGoogleButton } from "@/components/auth/auth-google-button";
import { AuthInlineMessage } from "@/components/auth/auth-inline-message";
import { PublicAuthRouteGuard } from "@/components/auth/public-auth-route-guard";
import { AuthWithVisualLayout } from "@/components/auth/auth-with-visual-layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/components/ui/password-input";
import { getGoogleAuthHref, signInRequest } from "@/lib/auth/auth-api";
import { ApiError } from "@/lib/api/http-client";
import { useAuthSessionStore } from "@/lib/auth/auth-session-store";
import { isAuthSessionGenerationCurrent } from "@/lib/auth/auth-session-sync";
import { signInSchema, type SignInValues } from "@/lib/auth/auth-schemas";
import { useAuthTwoFactorStore } from "@/lib/auth/auth-two-factor-store";
import { getOAuthAuthErrorNotice } from "@/lib/auth/auth-error-messages";
import {
  consumeGoogleAuthIntent,
  markGoogleAuthIntent,
} from "@/lib/auth/google-auth-intent";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef } from "react";
import { useForm } from "react-hook-form";

export default function SignInPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-svh items-center justify-center">
          <LoaderCircleIcon className="size-5 animate-spin text-muted-foreground" />
        </div>
      }
    >
      <SignInForm />
    </Suspense>
  );
}

function SignInForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const oauthErrorCode = searchParams.get("error")?.toUpperCase();
  const hasOAuthError =
    searchParams.has("error") || searchParams.has("message");
  const oauthErrorNotice = hasOAuthError
    ? getOAuthAuthErrorNotice(oauthErrorCode ?? null)
    : null;
  const isAuthReady = useAuthSessionStore((state) => state.isAuthReady);
  const isAuthenticated = useAuthSessionStore((state) => state.isAuthenticated);
  const restoreSessionFromRefresh = useAuthSessionStore(
    (state) => state.restoreSessionFromRefresh,
  );
  const hasAttemptedSessionRestore = useRef(false);
  const completeSignIn = useAuthSessionStore((state) => state.completeSignIn);
  const clearPendingVerification = useAuthSessionStore(
    (state) => state.clearPendingVerification,
  );
  const beginAuthFlow = useAuthSessionStore((state) => state.beginAuthFlow);
  const accessRestriction = useAuthSessionStore(
    (state) => state.accessRestriction,
  );
  const accessRestrictionNotice = oauthErrorNotice ?? accessRestriction;
  const startChallenge = useAuthTwoFactorStore((state) => state.startChallenge);
  const clearChallenge = useAuthTwoFactorStore((state) => state.clearChallenge);
  const form = useForm<SignInValues>({
    resolver: zodResolver(signInSchema),
    defaultValues: {
      email: "",
      password: "",
    },
  });

  useEffect(() => {
    if (!isAuthReady || hasAttemptedSessionRestore.current) {
      return;
    }

    hasAttemptedSessionRestore.current = true;

    const hasGoogleAuthIntent = consumeGoogleAuthIntent();

    if (isAuthenticated || hasOAuthError || !hasGoogleAuthIntent) return;

    void restoreSessionFromRefresh();
  }, [hasOAuthError, isAuthReady, isAuthenticated, restoreSessionFromRefresh]);

  const signInMutation = useMutation({
    mutationFn: ({
      values,
    }: {
      values: SignInValues;
      authGeneration: number;
    }) => signInRequest(values),
    onSuccess: (
      { redirectTo, currentUser, accessToken, pendingTwoFactor },
      variables,
    ) => {
      if (!isAuthSessionGenerationCurrent(variables.authGeneration)) return;

      clearPendingVerification();

      if (pendingTwoFactor) {
        startChallenge({
          method: pendingTwoFactor.method,
          twoFactorToken: pendingTwoFactor.twoFactorToken,
          redirectTo: "/app",
        });
        router.replace(redirectTo);
        return;
      }

      clearChallenge();

      if (currentUser && accessToken) {
        completeSignIn({
          accessToken,
          currentUser,
        });
      }

      router.replace(redirectTo);
    },
  });
  const showSignInError =
    signInMutation.error &&
    isAuthSessionGenerationCurrent(
      signInMutation.variables?.authGeneration ?? -1,
    ) &&
    !(
      signInMutation.error instanceof ApiError &&
      (signInMutation.error.code === "ACCOUNT_BLOCKED" ||
        signInMutation.error.code === "ACCESS_EXPIRED")
    );

  const handleSubmit = form.handleSubmit((values) => {
    if (hasOAuthError) {
      router.replace("/app/sign-in", { scroll: false });
    }

    const authGeneration = beginAuthFlow();
    signInMutation.reset();
    signInMutation.mutate({ values, authGeneration });
  });

  return (
    <PublicAuthRouteGuard allowAuthenticated={hasOAuthError}>
      <AuthWithVisualLayout
        title="Welcome back"
        description="Use your work email and password to continue into the private TradeMatrix workspace."
      >
        <AuthFormShell className="border-none bg-transparent shadow-none ring-0">
          <form className="space-y-5" onSubmit={handleSubmit} noValidate>
            {accessRestrictionNotice ? (
              <AuthInlineMessage
                variant="error"
                title={
                  "title" in accessRestrictionNotice
                    ? accessRestrictionNotice.title
                    : "Account access restricted"
                }
              >
                {accessRestrictionNotice.message}
              </AuthInlineMessage>
            ) : null}
            {showSignInError ? (
              <AuthInlineMessage variant="error" title="Sign-in failed">
                {signInMutation.error.message}
              </AuthInlineMessage>
            ) : null}
            <div className="space-y-2">
              <Label htmlFor="sign-in-email">Email</Label>
              <Input
                {...form.register("email")}
                id="sign-in-email"
                type="email"
                placeholder="Enter your email"
                className="h-12 rounded-xl text-base"
                aria-invalid={Boolean(form.formState.errors.email)}
                disabled={signInMutation.isPending}
              />
              <AuthFieldError>
                {form.formState.errors.email?.message}
              </AuthFieldError>
            </div>
            <div className="space-y-2">
              <Label htmlFor="sign-in-password">Password</Label>
              <PasswordInput
                {...form.register("password")}
                id="sign-in-password"
                placeholder="Enter your password"
                aria-invalid={Boolean(form.formState.errors.password)}
                disabled={signInMutation.isPending}
              />
              <AuthFieldError>
                {form.formState.errors.password?.message}
              </AuthFieldError>
              <div className="flex justify-end">
                <Link
                  href="/app/forgot-password"
                  className="text-sm font-medium text-sidebar-primary transition-colors hover:text-sidebar-primary/80"
                >
                  Forgot password?
                </Link>
              </div>
            </div>
            <Button
              type="submit"
              size="lg"
              className="h-12 w-full rounded-xl text-base"
              disabled={signInMutation.isPending}
            >
              {signInMutation.isPending ? (
                <>
                  <LoaderCircleIcon className="animate-spin" />
                  Signing in...
                </>
              ) : (
                "Sign in"
              )}
            </Button>
          </form>
          <AuthDivider />
          <AuthGoogleButton
            nativeButton={false}
            onClick={markGoogleAuthIntent}
            onContextMenu={markGoogleAuthIntent}
            onAuxClick={(event) => {
              if (event.button === 1) markGoogleAuthIntent();
            }}
            render={<Link href={getGoogleAuthHref()} />}
          />
          <p className="text-center text-sm text-muted-foreground">
            Don&apos;t have an account?{" "}
            <Link
              href="/app/sign-up"
              className="font-medium text-sidebar-primary transition-colors hover:text-sidebar-primary/80"
            >
              Sign up
            </Link>
          </p>
        </AuthFormShell>
      </AuthWithVisualLayout>
    </PublicAuthRouteGuard>
  );
}
