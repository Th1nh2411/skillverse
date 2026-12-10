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
import { FeaturesProvider, type Features } from "@/components/features";
import { PhoneSheetHost } from "@/components/phone/phone-sheet";
import { reportPhoneRequired } from "@/lib/phone-gate";

export function Providers({ children, viewer, features }: { children: React.ReactNode; viewer: Viewer; features: Features }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: { queries: { staleTime: 30_000, retry: 1 } },
        // Lỗi tuổi (AGE_REQUIRED / AGE_RESTRICTED) của MỌI thao tác tạo nội dung → sheet tại chỗ trong GateProvider.
        // Lỗi PHONE_REQUIRED (D111) → một sheet xác minh dùng chung; xong thì chạy lại đúng mutation đó (D116).
        // `meta.phoneRetry === false`: bước giữa của luồng nhiều bước, không tự chạy lại được.
        mutationCache: new MutationCache({
          onError: (e, variables, _ctx, mutation) => {
            reportAgeError(e);
            reportPhoneRequired(e, mutation.meta?.phoneRetry === false ? null : () => void mutation.execute(variables).catch(() => undefined));
          },
        }),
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
          <FeaturesProvider value={features}>
            <GateProvider viewer={viewer}>
              {children}
              <RetentionHost />
              {viewer.signedIn ? <PhoneSheetHost /> : null}
            </GateProvider>
          </FeaturesProvider>
        </ToastProvider>
      </TRPCProvider>
    </QueryClientProvider>
  );
}
