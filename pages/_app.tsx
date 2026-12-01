import AppSidebar, { MobileTopBar } from "@/components/Sidebar";
import PasskeyOffer from "@/components/PasskeyOffer";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { useRouter } from "next/router";
import { StoreProvider as CustomerStoreProvider } from "@/store/customers.store";
import { StoreProvider as InvoiceStoreProvider } from "@/store/invoices.store";
import { StoreProvider as AuthUserStoreProvider } from "@/store/authUser.store";
import { StoreProvider as DashboardStoreProvider } from "@/store/dashboardData.store";
import { StoreProvider as ActivityStoreProvider } from "@/store/activities.store";
import "@/styles/globals.css";
import { SessionProvider } from "next-auth/react";
import type { AppProps } from "next/app";
import { Toaster } from "react-hot-toast";
import { QueryClient, QueryClientProvider } from "react-query";
import { ReactQueryDevtools } from "react-query/devtools";
import { PagesProgressBar as ProgressBar } from "next-nprogress-bar";
import { CgSpinner } from "react-icons/cg";

export default function App({
  Component,
  pageProps: { session, ...pageProps },
}: AppProps) {
  const queryClient = new QueryClient();
  const router = useRouter();
  const isAuthPage = router.pathname.includes("/auth/login");

  const content = (
    <>
      <Toaster position="top-center" reverseOrder={false} />
      <Component {...pageProps} />
      <ProgressBar
        height="4px"
        color="#2463EB"
        options={{ showSpinner: false }}
        shallowRouting
      />
    </>
  );

  return (
    <SessionProvider session={session}>
      <meta
        name="viewport"
        content="minimum-scale=1, initial-scale=1, width=device-width, shrink-to-fit=no, user-scalable=no, viewport-fit=cover"
      />
      <AuthUserStoreProvider>
        <CustomerStoreProvider>
          <DashboardStoreProvider>
            <ActivityStoreProvider>
              <InvoiceStoreProvider>
                <QueryClientProvider client={queryClient}>
                  {isAuthPage ? (
                    <div className="bg-[#FFFFFF]">{content}</div>
                  ) : (
                    <SidebarProvider>
                      <AppSidebar />
                      <PasskeyOffer />
                      <SidebarInset className="bg-[#FFFFFF]">
                        <MobileTopBar />
                        {content}
                      </SidebarInset>
                    </SidebarProvider>
                  )}
                  {process.env.NODE_ENV === "development" && (
                    <ReactQueryDevtools initialIsOpen={false} />
                  )}
                </QueryClientProvider>
              </InvoiceStoreProvider>
            </ActivityStoreProvider>
          </DashboardStoreProvider>
        </CustomerStoreProvider>
      </AuthUserStoreProvider>
    </SessionProvider>
  );
}
