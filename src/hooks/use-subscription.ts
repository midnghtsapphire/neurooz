import { useState, useEffect, useCallback } from "react";
import { isSupabaseConfigured, supabase } from "@/integrations/supabase/client";
import { SESSION_LOOKUP_TIMEOUT_MS, withTimeout } from "@/seo/sessionAvailability";

interface SubscriptionStatus {
  subscribed: boolean;
  productId: string | null;
  priceId: string | null;
  subscriptionEnd: string | null;
}

export const useSubscription = () => {
  const [subscription, setSubscription] = useState<SubscriptionStatus>({
    subscribed: false,
    productId: null,
    priceId: null,
    subscriptionEnd: null,
  });
  const [isLoading, setIsLoading] = useState(isSupabaseConfigured);
  const [error, setError] = useState<string | null>(null);

  const checkSubscription = useCallback(async () => {
    try {
      const { data: { session } } = await withTimeout(
        supabase.auth.getSession(),
        SESSION_LOOKUP_TIMEOUT_MS,
        "Supabase session lookup",
      );
      
      if (!session) {
        setSubscription({
          subscribed: false,
          productId: null,
          priceId: null,
          subscriptionEnd: null,
        });
        return;
      }

      const { data, error } = await supabase.functions.invoke("check-subscription");
      
      if (error) {
        console.error("Error checking subscription:", error);
        setError(error.message);
        return;
      }

      setSubscription({
        subscribed: data.subscribed || false,
        productId: data.product_id || null,
        priceId: data.price_id || null,
        subscriptionEnd: data.subscription_end || null,
      });
    } catch (err) {
      console.error("Error checking subscription:", err);
      setError(err instanceof Error ? err.message : "Unknown error");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured) return;

    let cancelled = false;

    const runCheck = async () => {
      try {
        const { data: { session } } = await withTimeout(
          supabase.auth.getSession(),
          SESSION_LOOKUP_TIMEOUT_MS,
          "Supabase session lookup",
        );

        if (cancelled) return;

        if (!session) {
          setSubscription({
            subscribed: false,
            productId: null,
            priceId: null,
            subscriptionEnd: null,
          });
          return;
        }

        const { data, error } = await supabase.functions.invoke("check-subscription");

        if (cancelled) return;

        if (error) {
          console.error("Error checking subscription:", error);
          setError(error.message);
          return;
        }

        setSubscription({
          subscribed: data.subscribed || false,
          productId: data.product_id || null,
          priceId: data.price_id || null,
          subscriptionEnd: data.subscription_end || null,
        });
      } catch (err) {
        if (cancelled) return;
        console.error("Error checking subscription:", err);
        setError(err instanceof Error ? err.message : "Unknown error");
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    };

    void runCheck();

    // Listen for auth changes
    const { data: { subscription: authSub } } = supabase.auth.onAuthStateChange(() => {
      setIsLoading(true);
      setError(null);
      void runCheck();
    });

    return () => {
      cancelled = true;
      authSub.unsubscribe();
    };
  }, []);

  return {
    ...subscription,
    isLoading,
    error,
    refresh: async () => {
      setIsLoading(true);
      setError(null);
      await checkSubscription();
    },
  };
};
