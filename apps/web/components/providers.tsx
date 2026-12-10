"use client";
import { MutationCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createTRPCClient, httpBatchLink } from "@trpc/client";
import superjson from "superjson";
import { useState } from "react";
import type { AppRouter } from "@skillverse/api";
import { TRPCProvider } from "@/lib/trpc";
import { ToastProvider } from "@/components/ui/toast";
import { GateProvider, reportAgeError, type Viewer } from "@/components/gate";
import { RetentionHost } from "@/components/retention/host";

export function Providers({ children, viewer }: { children: React.ReactNode; viewer: Viewer }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: { queries: { staleTime: 30_000, retry: 1 } },
        // Lỗi tuổi (AGE_REQUIRED / AGE_RESTRICTED) của MỌI thao tác tạo nội dung → sheet tại chỗ trong GateProvider.
        mutationCache: new MutationCache({ onError: (e) => reportAgeError(e) }),
      }),
  );
  const [trpcClient] = useState(() =>
    createTRPCClient<AppRouter>({
      links: [httpBatchLink({ url: "/api/trpc", transformer: superjson })],
    }),
  );
  return (
    <QueryClientProvider client={queryClient}>
      <TRPCProvider trpcClient={trpcClient} queryClient={queryClient}>
        <ToastProvider>
          <GateProvider viewer={viewer}>
            {children}
            <RetentionHost />
          </GateProvider>
        </ToastProvider>
      </TRPCProvider>
    </QueryClientProvider>
  );
}
