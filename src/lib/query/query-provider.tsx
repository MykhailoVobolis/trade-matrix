"use client";

import {
  QueryClient,
  QueryClientProvider,
  useQueryClient,
} from "@tanstack/react-query";
import { ReactQueryDevtools } from "@tanstack/react-query-devtools";
import { useEffect, useRef, useState } from "react";

import { useAuthSessionStore } from "@/lib/auth/auth-session-store";

type QueryProviderProps = {
  children: React.ReactNode;
};

function ClearPrivateQueriesOnSessionChange() {
  const queryClient = useQueryClient();
  const userId = useAuthSessionStore((state) => state.currentUser?.id ?? null);
  const accessRestriction = useAuthSessionStore(
    (state) => state.accessRestriction,
  );
  const previousUserId = useRef(userId);

  useEffect(() => {
    if (accessRestriction || previousUserId.current !== userId) {
      queryClient.clear();
    }
    previousUserId.current = userId;
  }, [accessRestriction, queryClient, userId]);

  return null;
}

export function QueryProvider({ children }: QueryProviderProps) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 60 * 1000,
            refetchOnWindowFocus: false,
          },
        },
      }),
  );

  return (
    <QueryClientProvider client={queryClient}>
      <ClearPrivateQueriesOnSessionChange />
      {children}
      <ReactQueryDevtools initialIsOpen={false} />
    </QueryClientProvider>
  );
}
