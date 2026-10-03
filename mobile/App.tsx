import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Image,
  Pressable,
  SafeAreaView,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from "react-native";
import * as Linking from "expo-linking";
import * as WebBrowser from "expo-web-browser";
import type { Session } from "@supabase/supabase-js";
import { isSupabaseConfigured, supabase } from "./src/lib/supabase";
import type { CartItem, CartRow, Product } from "./src/types";

WebBrowser.maybeCompleteAuthSession();

const redirectTo = Linking.createURL("auth/callback", { scheme: "kineticlab" });

export default function App() {
  const [products, setProducts] = useState<Product[]>([]);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [session, setSession] = useState<Session | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  const loadProducts = useCallback(async () => {
    const { data, error } = await supabase.from("products").select("*");
    if (error) throw error;
    setProducts((data ?? []) as Product[]);
  }, []);

  const loadCart = useCallback(async (userId: string) => {
    const { data: rows, error: cartError } = await supabase
      .from("cart_items")
      .select("product_id, quantity")
      .eq("user_id", userId)
      .is("removed_at", null);
    if (cartError) throw cartError;

    const cartRows = (rows ?? []) as CartRow[];
    if (cartRows.length === 0) {
      setCart([]);
      return;
    }

    const { data: dbProducts, error: productsError } = await supabase
      .from("products")
      .select("*")
      .in("id", cartRows.map((row) => row.product_id));
    if (productsError) throw productsError;

    const productById = new Map(
      ((dbProducts ?? []) as Product[]).map((product) => [product.id, product]),
    );
    setCart(
      cartRows.flatMap((row) => {
        const product = productById.get(row.product_id);
        if (!product || product.stock < 1) return [];
        return [{ ...product, quantity: Math.min(product.stock, row.quantity) }];
      }),
    );
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setIsLoading(false);
      return;
    }

    let active = true;
    void (async () => {
      try {
        await loadProducts();
      } catch (error) {
        console.error("Could not load shop products:", error);
        if (active) setErrorMessage("Products could not be loaded. Check your connection and try again.");
      } finally {
        if (active) setIsLoading(false);
      }
    })();

    const { data: authListener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (active) {
        setSession(nextSession);
        if (!nextSession) setCart([]);
      }
    });

    return () => {
      active = false;
      authListener.subscription.unsubscribe();
    };
  }, [loadProducts]);

  useEffect(() => {
    const userId = session?.user.id;
    if (!userId) return;

    let active = true;
    const refresh = async () => {
      try {
        await loadCart(userId);
      } catch (error) {
        console.error("Could not load account cart:", error);
        if (active) setErrorMessage("Your saved cart could not be loaded.");
      }
    };
    void refresh();

    const channel = supabase
      .channel(`ios-cart-items:${userId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "cart_items",
          filter: `user_id=eq.${userId}`,
        },
        () => void refresh(),
      )
      .subscribe((status) => {
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          console.error(`Cart Realtime subscription failed: ${status}`);
          if (active) setErrorMessage("Live cart sync is unavailable. Reconnecting may help.");
        }
      });

    return () => {
      active = false;
      void supabase.removeChannel(channel);
    };
  }, [loadCart, session?.user.id]);

  const cartCount = useMemo(
    () => cart.reduce((total, item) => total + item.quantity, 0),
    [cart],
  );
  const subtotal = useMemo(
    () => cart.reduce((total, item) => total + item.price * item.quantity, 0),
    [cart],
  );

  const signIn = async () => {
    setErrorMessage("");
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo, skipBrowserRedirect: true },
    });
    if (error || !data.url) {
      console.error("Could not start Google sign-in:", error);
      setErrorMessage(error?.message ?? "Google sign-in could not be started.");
      return;
    }

    const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
    if (result.type !== "success") {
      if (result.type === "dismiss" || result.type === "cancel") return;
      setErrorMessage("Google sign-in did not complete. Please try again.");
      return;
    }

    try {
      const callbackUrl = new URL(result.url);
      const code = callbackUrl.searchParams.get("code");
      if (code) {
        const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);
        if (exchangeError) throw exchangeError;
        return;
      }

      const hashParams = new URLSearchParams(callbackUrl.hash.slice(1));
      const accessToken = hashParams.get("access_token");
      const refreshToken = hashParams.get("refresh_token");
      if (accessToken && refreshToken) {
        const { error: sessionError } = await supabase.auth.setSession({
          access_token: accessToken,
          refresh_token: refreshToken,
        });
        if (sessionError) throw sessionError;
        return;
      }
      throw new Error("The sign-in callback did not include an authorization code.");
    } catch (error) {
      console.error("Could not complete Google sign-in:", error);
      setErrorMessage(error instanceof Error ? error.message : "Google sign-in failed.");
    }
  };

  const changeQuantity = async (item: CartItem, amount: number) => {
    const userId = session?.user.id;
    if (!userId) return;
    const quantity = item.quantity + amount;
    const nextCart = quantity > 0
      ? cart.map((cartItem) => cartItem.id === item.id
        ? { ...cartItem, quantity: Math.min(cartItem.stock, quantity) }
        : cartItem)
      : cart.filter((cartItem) => cartItem.id !== item.id);
    setCart(nextCart);

    const { error } = quantity > 0
      ? await supabase.from("cart_items").upsert(
        {
          user_id: userId,
          product_id: item.id,
          quantity: Math.min(item.stock, quantity),
          removed_at: null,
        },
        { onConflict: "user_id,product_id" },
      )
      : await supabase
        .from("cart_items")
        .update({ removed_at: new Date().toISOString() })
        .eq("user_id", userId)
        .eq("product_id", item.id)
        .is("removed_at", null);

    if (error) {
      console.error("Could not update cart quantity:", error);
      setErrorMessage("Cart changes could not be synced. Please try again.");
      try {
        await loadCart(userId);
      } catch (refreshError) {
        console.error("Could not restore the saved cart:", refreshError);
      }
    }
  };

  const addProduct = async (product: Product) => {
    const userId = session?.user.id;
    if (!userId) {
      setErrorMessage("Sign in to add items to your shared cart.");
      return;
    }
    if (product.stock < 1) {
      setErrorMessage("This product is sold out.");
      return;
    }

    const currentQuantity = cart.find((item) => item.id === product.id)?.quantity ?? 0;
    const quantity = Math.min(product.stock, currentQuantity + 1);
    setErrorMessage("");
    const { error } = await supabase.from("cart_items").upsert(
      { user_id: userId, product_id: product.id, quantity, removed_at: null },
      { onConflict: "user_id,product_id" },
    );
    if (error) {
      console.error("Could not add product to cart:", error);
      setErrorMessage("This item could not be added to your cart.");
      return;
    }
    await loadCart(userId);
  };

  const signOut = async () => {
    const { error } = await supabase.auth.signOut();
    if (error) {
      console.error("Could not sign out:", error);
      setErrorMessage("Sign-out failed. Please try again.");
    }
  };

  if (!isSupabaseConfigured) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <StatusBar barStyle="dark-content" />
        <View style={styles.messageScreen}>
          <Text style={styles.wordmark}>lab.</Text>
          <Text style={styles.title}>Connect your Supabase project</Text>
          <Text style={styles.body}>
            Set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY for the mobile app.
            Use the same Supabase project as the website. Never put a service-role key in the app.
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="dark-content" />
      <View style={styles.header}>
        <View>
          <Text style={styles.wordmark}>lab.</Text>
          <Text style={styles.eyebrow}>KINETIC-01 / SHOP</Text>
        </View>
        {session ? (
          <View style={styles.headerActions}>
            <Pressable onPress={signOut} accessibilityRole="button">
              <Text style={styles.headerLink}>SIGN OUT</Text>
            </Pressable>
            <Pressable
              onPress={() => setIsCartOpen((open) => !open)}
              accessibilityRole="button"
            >
              <Text style={styles.cartButton}>CART ({cartCount})</Text>
            </Pressable>
          </View>
        ) : (
          <Pressable onPress={() => void signIn()} style={styles.signInButton} accessibilityRole="button">
            <Text style={styles.signInText}>GOOGLE SIGN-IN</Text>
          </Pressable>
        )}
      </View>

      {errorMessage ? (
        <Pressable style={styles.errorBox} onPress={() => setErrorMessage("")} accessibilityRole="alert">
          <Text style={styles.errorText}>{errorMessage}  ×</Text>
        </Pressable>
      ) : null}

      {isCartOpen ? (
        <ScrollView contentContainerStyle={styles.cartContent}>
          <View style={styles.sectionHeading}>
            <Text style={styles.eyebrow}>YOUR ACCOUNT CART</Text>
            <Pressable onPress={() => setIsCartOpen(false)}>
              <Text style={styles.headerLink}>BACK TO SHOP</Text>
            </Pressable>
          </View>
          {cart.length === 0 ? (
            <Text style={styles.emptyText}>Your synced cart is empty.</Text>
          ) : (
            <>
              {cart.map((item) => (
                <View key={item.id} style={styles.cartRow}>
                  <View style={styles.cartProduct}>
                    <Text style={styles.productName}>{item.name}</Text>
                    <Text style={styles.productMeta}>${item.price.toFixed(2)} / {item.sku}</Text>
                  </View>
                  <View style={styles.quantityControls}>
                    <Pressable onPress={() => void changeQuantity(item, -1)} style={styles.quantityButton}>
                      <Text style={styles.quantityText}>−</Text>
                    </Pressable>
                    <Text style={styles.quantityValue}>{item.quantity}</Text>
                    <Pressable onPress={() => void changeQuantity(item, 1)} style={styles.quantityButton}>
                      <Text style={styles.quantityText}>+</Text>
                    </Pressable>
                  </View>
                </View>
              ))}
              <View style={styles.subtotalRow}>
                <Text style={styles.subtotalLabel}>SUBTOTAL</Text>
                <Text style={styles.subtotalValue}>${subtotal.toFixed(2)}</Text>
              </View>
            </>
          )}
          <Text style={styles.syncNote}>Cart changes sync with the KINETIC LAB website.</Text>
        </ScrollView>
      ) : (
        <FlatList
          data={products}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.productList}
          ListHeaderComponent={
            <View style={styles.intro}>
              <Text style={styles.heroTitle}>Engineered{`\n`}for movement.</Text>
              <Text style={styles.heroBody}>
                Technical materials. All-weather protection. Built to move.
              </Text>
              {!session ? (
                <Text style={styles.signInPrompt}>Sign in with your website account to sync your cart.</Text>
              ) : null}
            </View>
          }
          ListEmptyComponent={
            <View style={styles.loading}>
              {isLoading ? <ActivityIndicator color="#ff3b00" /> : null}
              <Text style={styles.emptyText}>
                {isLoading ? "Loading collection…" : "No products are available right now."}
              </Text>
            </View>
          }
          renderItem={({ item }) => (
            <View style={styles.productCard}>
              <Image source={{ uri: item.image_url }} style={styles.productImage} />
              <View style={styles.productDetails}>
                <Text style={styles.productCategory}>{item.category}</Text>
                <Text style={styles.productName}>{item.name}</Text>
                <Text style={styles.productMeta}>{item.sku} · ${item.price.toFixed(2)}</Text>
                <Pressable
                  onPress={() => void addProduct(item)}
                  disabled={item.stock < 1}
                  style={[styles.addButton, item.stock < 1 && styles.disabledButton]}
                  accessibilityRole="button"
                >
                  <Text style={styles.addButtonText}>
                    {item.stock < 1 ? "SOLD OUT" : session ? "ADD TO CART" : "SIGN IN TO ADD"}
                  </Text>
                </Pressable>
              </View>
            </View>
          )}
          refreshing={isLoading}
          onRefresh={() => {
            setIsLoading(true);
            void loadProducts()
              .catch((error: unknown) => {
                console.error("Could not refresh products:", error);
                setErrorMessage("Products could not be refreshed.");
              })
              .finally(() => setIsLoading(false));
          }}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#f4f4f2" },
  header: {
    minHeight: 82,
    paddingHorizontal: 22,
    paddingVertical: 14,
    backgroundColor: "#f4f4f2",
    borderBottomWidth: 1,
    borderBottomColor: "#e5e5e0",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  headerActions: { flexDirection: "row", alignItems: "center", gap: 16 },
  wordmark: { color: "#111111", fontSize: 34, fontWeight: "900", letterSpacing: -3 },
  eyebrow: { color: "#777772", fontSize: 9, fontWeight: "700", letterSpacing: 2 },
  headerLink: { color: "#777772", fontSize: 10, fontWeight: "700", letterSpacing: 1 },
  cartButton: { color: "#fff", backgroundColor: "#111", paddingHorizontal: 14, paddingVertical: 12, fontSize: 10, fontWeight: "700", letterSpacing: 1 },
  signInButton: { backgroundColor: "#111", paddingHorizontal: 14, paddingVertical: 12 },
  signInText: { color: "#fff", fontSize: 10, fontWeight: "700", letterSpacing: 1 },
  errorBox: { marginHorizontal: 18, marginTop: 12, padding: 12, backgroundColor: "#ffe2d8" },
  errorText: { color: "#9b2600", fontSize: 12 },
  productList: { paddingBottom: 40 },
  intro: { paddingHorizontal: 22, paddingTop: 36, paddingBottom: 22 },
  heroTitle: { color: "#111", fontSize: 43, fontWeight: "800", letterSpacing: -2, lineHeight: 46 },
  heroBody: { marginTop: 10, color: "#777772", fontSize: 13, lineHeight: 20 },
  signInPrompt: { marginTop: 16, color: "#ff3b00", fontSize: 11, fontWeight: "600" },
  productCard: { marginHorizontal: 18, marginBottom: 16, backgroundColor: "#fff" },
  productImage: { width: "100%", height: 220, backgroundColor: "#e7e7e3" },
  productDetails: { padding: 16 },
  productCategory: { color: "#ff3b00", fontSize: 9, fontWeight: "700", letterSpacing: 1.5, textTransform: "uppercase" },
  productName: { marginTop: 5, color: "#111", fontSize: 16, fontWeight: "700" },
  productMeta: { marginTop: 5, color: "#777772", fontSize: 11 },
  addButton: { marginTop: 14, paddingVertical: 14, alignItems: "center", backgroundColor: "#111" },
  disabledButton: { backgroundColor: "#a3a3a0" },
  addButtonText: { color: "#fff", fontSize: 10, fontWeight: "700", letterSpacing: 1.5 },
  loading: { padding: 30, alignItems: "center", gap: 12 },
  emptyText: { paddingVertical: 28, color: "#777772", fontSize: 13, textAlign: "center" },
  cartContent: { paddingHorizontal: 20, paddingTop: 26, paddingBottom: 48 },
  sectionHeading: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingBottom: 16, borderBottomWidth: 1, borderBottomColor: "#deded9" },
  cartRow: { minHeight: 82, flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderBottomWidth: 1, borderBottomColor: "#e4e4df" },
  cartProduct: { flex: 1, paddingRight: 8 },
  quantityControls: { flexDirection: "row", alignItems: "center", gap: 12 },
  quantityButton: { width: 32, height: 32, alignItems: "center", justifyContent: "center", backgroundColor: "#fff" },
  quantityText: { color: "#111", fontSize: 18 },
  quantityValue: { minWidth: 16, color: "#111", fontSize: 13, textAlign: "center" },
  subtotalRow: { marginTop: 20, flexDirection: "row", justifyContent: "space-between" },
  subtotalLabel: { color: "#777772", fontSize: 10, fontWeight: "700", letterSpacing: 1 },
  subtotalValue: { color: "#111", fontSize: 16, fontWeight: "700" },
  syncNote: { marginTop: 24, color: "#777772", fontSize: 11, lineHeight: 17 },
  messageScreen: { flex: 1, justifyContent: "center", padding: 28 },
  title: { marginTop: 18, color: "#111", fontSize: 23, fontWeight: "700" },
  body: { marginTop: 10, color: "#666", fontSize: 14, lineHeight: 21 },
});
