"use client";

import { useEffect, type ReactNode } from "react";
import { LoaderCircleIcon } from "lucide-react";
import { useRouter } from "next/navigation";

import { useAuthSessionStore } from "@/lib/auth/auth-session-store";

type PrivateRouteGuardProps = {
  children: ReactNode;
};

export function PrivateRouteGuard({ children }: PrivateRouteGuardProps) {
  const router = useRouter();
  const isAuthReady = useAuthSessionStore((state) => state.isAuthReady);
  const isAuthenticated = useAuthSessionStore((state) => state.isAuthenticated);
  const accessRestriction = useAuthSessionStore(
    (state) => state.accessRestriction,
  );
  useEffect(() => {
    if (!isAuthReady) {
      return;
    }

    if (accessRestriction) {
      router.replace("/app/sign-in");
      return;
    }

    if (!isAuthenticated) {
      router.replace("/app/sign-in");
    }
  }, [accessRestriction, isAuthReady, isAuthenticated, router]);

  if (!isAuthReady) {
    return (
      <div className="flex min-h-svh items-center justify-center">
        <LoaderCircleIcon className="size-5 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!isAuthenticated || accessRestriction) {
    return null;
  }

  return children;
}
