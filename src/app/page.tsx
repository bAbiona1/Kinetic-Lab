"use client";

import React, { useState, useEffect, useRef, useSyncExternalStore } from "react";
import { createClient, type User } from "@supabase/supabase-js";
import {
  ShoppingBag,
  ArrowRight,
  ArrowLeft,
  X,
  Minus,
  Plus,
  Truck,
  CheckCircle2,
  ChevronRight,
  LogIn,
  LogOut,
  Heart,
  Search,
} from "lucide-react";
import { sendOrderConfirmation } from "./actions";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://popqeikzsgehhgwddljn.supabase.co";
const supabaseAnon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";
const supabase = createClient(supabaseUrl, supabaseAnon);

interface Product {
  id: string;
  sku: string;
  name: string;
  category: string;
  price: number;
  description: string;
  image_url: string;
  stock: number;
  created_at?: string | null;
}

interface CartItem extends Product {
  quantity: number;
}

interface OrderSummary {
  orderNumber: string;
  fullName: string;
  email: string;
  totalAmount: number;
  items: CartItem[];
  savedToDatabase: boolean;
  emailSent: boolean;
}

type ProductSort = "featured" | "price-asc" | "price-desc" | "newest";

const wishlistStorageKey = "kinetic-wishlist";
const wishlistChangeEvent = "kinetic-wishlist-change";
const guestCartStorageKey = "kinetic-guest-cart";

function subscribeToWishlist(onChange: () => void) {
  window.addEventListener(wishlistChangeEvent, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(wishlistChangeEvent, onChange);
    window.removeEventListener("storage", onChange);
  };
}

function getWishlistSnapshot() {
  try {
    return window.localStorage.getItem(wishlistStorageKey) ?? "[]";
  } catch {
    return "[]";
  }
}

function getServerWishlistSnapshot() {
  return "[]";
}

function parseWishlist(snapshot: string) {
  try {
    const parsed: unknown = JSON.parse(snapshot);
    return Array.isArray(parsed) ? parsed.filter((sku): sku is string => typeof sku === "string") : [];
  } catch {
    return [];
  }
}

function parseGuestCart(snapshot: string): CartItem[] {
  try {
    const parsed: unknown = JSON.parse(snapshot);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is CartItem =>
      item !== null &&
      typeof item === "object" &&
      typeof item.id === "string" &&
      typeof item.sku === "string" &&
      typeof item.name === "string" &&
      typeof item.category === "string" &&
      typeof item.price === "number" &&
      typeof item.description === "string" &&
      typeof item.image_url === "string" &&
      typeof item.stock === "number" &&
      typeof item.quantity === "number" &&
      Number.isInteger(item.quantity) &&
      item.quantity > 0
    );
  } catch {
    return [];
  }
}

export default function KineticShop() {
  const [products, setProducts] = useState<Product[]>([]);
  const [isLoadingProducts, setIsLoadingProducts] = useState(true);
  const [productsLoadError, setProductsLoadError] = useState(false);
  const [cart, setCart] = useState<CartItem[]>([]);
  const cartRef = useRef<CartItem[]>([]);
  const cartInitUserRef = useRef<string | null>(null);
  const [cartUserId, setCartUserId] = useState<string | null>(null);
  const [cartHydrated, setCartHydrated] = useState(false);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [currentView, setCurrentView] = useState<"shop" | "checkout" | "success" | "contributors">("shop");
  const [lastOrder, setLastOrder] = useState<OrderSummary | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [selectedProductSku, setSelectedProductSku] = useState<string | null>(null);
  const [selectedQuantity, setSelectedQuantity] = useState(1);
  const [activeCategory, setActiveCategory] = useState("All");
  const [searchQuery, setSearchQuery] = useState("");
  const [productSort, setProductSort] = useState<ProductSort>("featured");
  const wishlistSnapshot = useSyncExternalStore(
    subscribeToWishlist,
    getWishlistSnapshot,
    getServerWishlistSnapshot,
  );
  const wishlistSkus = parseWishlist(wishlistSnapshot);
  const [wishlistOnly, setWishlistOnly] = useState(false);
  const [toastMessage, setToastMessage] = useState("");

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [address, setAddress] = useState("");
  const [city, setCity] = useState("");

  const replaceCart = (nextCart: CartItem[]) => {
    cartRef.current = nextCart;
    setCart(nextCart);
    if (!cartUserId) {
      try {
        window.localStorage.setItem(guestCartStorageKey, JSON.stringify(nextCart));
      } catch (error) {
        console.error("Could not save guest cart:", error);
        setToastMessage("Cart could not be saved in this browser.");
      }
    }
  };

  useEffect(() => {
    async function loadData() {
      try {
        const { data: dbProducts, error } = await supabase.from("products").select("*");
        if (error) throw error;
        setProducts((dbProducts as Product[] | null) ?? []);
      } catch (error) {
        console.error("Could not load products from Supabase:", error);
        setProductsLoadError(true);
      } finally {
        setIsLoadingProducts(false);
      }
    }

    void loadData();
  }, []);

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      try {
        const savedCart = window.localStorage.getItem(guestCartStorageKey);
        const guestCart = savedCart ? parseGuestCart(savedCart) : [];
        cartRef.current = guestCart;
        setCart(guestCart);
      } catch (error) {
        console.error("Could not load guest cart:", error);
        setToastMessage("Saved cart could not be loaded in this browser.");
      } finally {
        setCartHydrated(true);
      }
    }, 0);
    return () => window.clearTimeout(timeout);
  }, []);

  useEffect(() => {
    if (!cartHydrated) return;

    const mergeGuestCart = async (userId: string) => {
      const guestCart = cartRef.current;
      if (guestCart.length === 0) return;

      const { data: existingRows, error: existingError } = await supabase
        .from("cart_items")
        .select("product_id, quantity")
        .eq("user_id", userId)
        .is("removed_at", null);
      if (existingError) throw existingError;

      const guestProductIds = guestCart.map((item) => item.id);
      const { data: currentProducts, error: productsError } = await supabase
        .from("products")
        .select("*")
        .in("id", guestProductIds);
      if (productsError) throw productsError;

      const existingQuantityById = new Map(
        (existingRows ?? []).map((row) => [row.product_id, row.quantity]),
      );
      const currentProductById = new Map(
        ((currentProducts ?? []) as Product[]).map((product) => [product.id, product]),
      );
      const mergedRows = guestCart.flatMap((item) => {
        const product = currentProductById.get(item.id);
        if (!product || product.stock <= 0) return [];
        return [{
          user_id: userId,
          product_id: product.id,
          quantity: Math.min(
            product.stock,
            (existingQuantityById.get(product.id) ?? 0) + item.quantity,
          ),
        }];
      });

      if (mergedRows.length > 0) {
        const { error } = await supabase
          .from("cart_items")
          .upsert(mergedRows, { onConflict: "user_id,product_id" });
        if (error) throw error;
      }

      window.localStorage.removeItem(guestCartStorageKey);
      cartRef.current = [];
      setCart([]);
    };

    const { data: authListener } = supabase.auth.onAuthStateChange((event, session) => {
      const signedInUser = session?.user ?? null;
      setUser(signedInUser);
      if (signedInUser) {
        setEmail(signedInUser.email || "");
        setFullName(signedInUser.user_metadata?.full_name || "");
        if (cartInitUserRef.current === signedInUser.id) return;
        if (cartInitUserRef.current && cartInitUserRef.current !== signedInUser.id) {
          cartRef.current = [];
          setCart([]);
          try {
            window.localStorage.removeItem(guestCartStorageKey);
          } catch (error) {
            console.error("Could not clear the previous account cart:", error);
          }
        }
        cartInitUserRef.current = signedInUser.id;
        window.setTimeout(() => {
          void (async () => {
            try {
              await mergeGuestCart(signedInUser.id);
              if (cartInitUserRef.current === signedInUser.id) {
                setCartUserId(signedInUser.id);
              }
            } catch (error) {
              console.error("Could not merge guest cart:", error);
              setToastMessage("Your saved cart could not be merged. Please try again.");
              if (cartInitUserRef.current === signedInUser.id) {
                setCartUserId(signedInUser.id);
              }
            }
          })();
        }, 0);
      } else if (event === "SIGNED_OUT") {
        cartInitUserRef.current = null;
        setCartUserId(null);
        cartRef.current = [];
        setCart([]);
        try {
          window.localStorage.removeItem(guestCartStorageKey);
        } catch (error) {
          console.error("Could not clear the signed-out cart:", error);
        }
      }
    });

    return () => {
      authListener.subscription.unsubscribe();
    };
  }, [cartHydrated]);

  useEffect(() => {
    if (!cartUserId) return;

    let isActive = true;
    const loadAccountCart = async () => {
      const { data: rows, error: cartError } = await supabase
        .from("cart_items")
        .select("product_id, quantity")
        .eq("user_id", cartUserId)
        .is("removed_at", null);
      if (cartError) throw cartError;

      const productIds = (rows ?? []).map((row) => row.product_id);
      if (productIds.length === 0) {
        if (isActive) {
          cartRef.current = [];
          setCart([]);
        }
        return;
      }

      const { data: dbProducts, error: productsError } = await supabase
        .from("products")
        .select("*")
        .in("id", productIds);
      if (productsError) throw productsError;

      const productById = new Map(
        ((dbProducts ?? []) as Product[]).map((product) => [product.id, product]),
      );
      const nextCart = (rows ?? []).flatMap((row) => {
        const product = productById.get(row.product_id);
        if (!product) return [];
        return [{ ...product, quantity: Math.min(product.stock, row.quantity) }];
      }).filter((item) => item.quantity > 0);
      if (isActive) {
        cartRef.current = nextCart;
        setCart(nextCart);
      }
    };

    void loadAccountCart().catch((error: unknown) => {
      console.error("Could not load account cart:", error);
      setToastMessage("Your saved cart could not be loaded. Please try again.");
    });

    const channel = supabase
      .channel(`cart-items:${cartUserId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "cart_items",
          filter: `user_id=eq.${cartUserId}`,
        },
        () => {
          void loadAccountCart().catch((error: unknown) => {
            console.error("Could not refresh account cart:", error);
            setToastMessage("Your cart could not be refreshed.");
          });
        },
      )
      .subscribe((status) => {
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          console.error(`Cart realtime subscription failed: ${status}`);
          setToastMessage("Live cart sync is unavailable. Reconnecting may help.");
        }
      });

    return () => {
      isActive = false;
      void supabase.removeChannel(channel);
    };
  }, [cartUserId]);

  useEffect(() => {
    const syncProductRoute = () => {
      const match = window.location.hash.match(/^#\/product\/(.+)$/);
      if (!match) {
        setSelectedProductSku(null);
        return;
      }

      try {
        setSelectedProductSku(decodeURIComponent(match[1]));
      } catch {
        setSelectedProductSku(null);
      }
    };

    syncProductRoute();
    window.addEventListener("hashchange", syncProductRoute);
    window.addEventListener("popstate", syncProductRoute);
    return () => {
      window.removeEventListener("hashchange", syncProductRoute);
      window.removeEventListener("popstate", syncProductRoute);
    };
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const timeout = window.setTimeout(() => setToastMessage(""), 2400);
    return () => window.clearTimeout(timeout);
  }, [toastMessage]);

  const selectedProduct = products.find((product) => product.sku === selectedProductSku) ?? null;
  const categories = Array.from(new Set(products.map((product) => product.category).filter(Boolean))).sort();
  const filteredProducts = products
    .filter((product) => activeCategory === "All" || product.category === activeCategory)
    .filter((product) => !wishlistOnly || wishlistSkus.includes(product.sku))
    .filter((product) => {
      const query = searchQuery.trim().toLowerCase();
      return !query || `${product.name} ${product.sku} ${product.category}`.toLowerCase().includes(query);
    });

  if (productSort === "price-asc") filteredProducts.sort((a, b) => a.price - b.price);
  if (productSort === "price-desc") filteredProducts.sort((a, b) => b.price - a.price);
  if (productSort === "newest") {
    filteredProducts.sort((a, b) => {
      if (!a.created_at && !b.created_at) {
        return products.indexOf(b) - products.indexOf(a);
      }
      const timeA = a.created_at ? Date.parse(a.created_at) : 0;
      const timeB = b.created_at ? Date.parse(b.created_at) : 0;
      return timeB - timeA;
    });
  }

  const heroProduct = products[0];
  const lookbookProduct = products[1] ?? heroProduct;
  const selectedProductIndex = selectedProduct
    ? products.findIndex((product) => product.sku === selectedProduct.sku)
    : -1;

  const openProduct = (product: Product) => {
    setCurrentView("shop");
    setSelectedQuantity(1);
    const hash = `#/product/${encodeURIComponent(product.sku)}`;
    window.history.pushState(null, "", `${window.location.pathname}${window.location.search}${hash}`);
    setSelectedProductSku(product.sku);
    window.scrollTo({ top: 0, behavior: "auto" });
  };

  const closeProduct = () => {
    window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}`);
    setSelectedProductSku(null);
  };

  const toggleWishlist = (product: Product) => {
    const nextWishlist = wishlistSkus.includes(product.sku)
      ? wishlistSkus.filter((sku) => sku !== product.sku)
      : [...wishlistSkus, product.sku];
    try {
      window.localStorage.setItem(wishlistStorageKey, JSON.stringify(nextWishlist));
      window.dispatchEvent(new Event(wishlistChangeEvent));
    } catch (error) {
      console.error("Could not save wishlist:", error);
      setToastMessage("Wishlist could not be saved in this browser.");
    }
  };

  const handleGoogleSignIn = async () => {
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: typeof window !== "undefined" ? window.location.origin : undefined,
      },
    });
    if (error) {
      console.error("Could not start Google sign-in:", error);
      setToastMessage("Google sign-in could not be started.");
    }
  };

  const handleSignOut = async () => {
    const { error } = await supabase.auth.signOut();
    if (error) {
      console.error("Could not sign out:", error);
      setToastMessage("Sign-out failed. Please try again.");
    }
  };

  const saveAccountCartItem = async (item: CartItem) => {
    if (!cartUserId) return;
    const { error } = await supabase.from("cart_items").upsert(
      {
        user_id: cartUserId,
        product_id: item.id,
        quantity: item.quantity,
        removed_at: null,
      },
      { onConflict: "user_id,product_id" },
    );
    if (error) {
      console.error("Could not sync cart item:", error);
      setToastMessage("Cart changes could not be synced. Please try again.");
    }
  };

  const removeAccountCartItem = async (productId: string) => {
    if (!cartUserId) return;
    const { error } = await supabase
      .from("cart_items")
      .update({ removed_at: new Date().toISOString() })
      .eq("user_id", cartUserId)
      .eq("product_id", productId)
      .is("removed_at", null);
    if (error) {
      console.error("Could not remove synced cart item:", error);
      setToastMessage("Cart changes could not be synced. Please try again.");
    }
  };

  const addToCart = (product: Product, quantity = 1) => {
    if (product.stock <= 0) {
      setToastMessage("This item is sold out.");
      return;
    }

    const existing = cartRef.current.find((item) => item.id === product.id);
    const nextItem = {
      ...product,
      quantity: Math.min(product.stock, (existing?.quantity ?? 0) + quantity),
    };
    const nextCart = existing
      ? cartRef.current.map((item) => item.id === product.id ? nextItem : item)
      : [...cartRef.current, nextItem];
    replaceCart(nextCart);
    void saveAccountCartItem(nextItem);
    setToastMessage(`${product.name} added to cart.`);
  };

  const updateQuantity = (id: string, delta: number) => {
    const currentItem = cartRef.current.find((item) => item.id === id);
    if (!currentItem) return;
    const quantity = Math.min(currentItem.stock, currentItem.quantity + delta);
    const nextCart = quantity > 0
      ? cartRef.current.map((item) => item.id === id ? { ...item, quantity } : item)
      : cartRef.current.filter((item) => item.id !== id);
    replaceCart(nextCart);
    if (quantity > 0) {
      const updatedItem = nextCart.find((item) => item.id === id);
      if (updatedItem) void saveAccountCartItem(updatedItem);
    } else {
      void removeAccountCartItem(id);
    }
  };

  const subtotal = cart.reduce((acc, item) => acc + item.price * item.quantity, 0);
  const shippingFee = cart.length > 0 ? 32 : 0;
  const totalAmount = subtotal + shippingFee;
  const totalCartCount = cart.reduce((acc, item) => acc + item.quantity, 0);

  const handlePlaceOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cart.length === 0) return;
    setIsSubmitting(true);

    const orderNumber = `KT-${Math.floor(100000 + Math.random() * 900000)}`;
    const orderItems = [...cart];

    try {
      let orderId: string | null = null;
      let orderSaved = false;
      let orderItemsSaved = false;

      try {
        const { data: orderRecord, error } = await supabase
          .from("orders")
          .insert({
            order_number: orderNumber,
            user_email: email,
            full_name: fullName,
            shipping_address: { address, city },
            subtotal,
            shipping_fee: shippingFee,
            total_amount: totalAmount,
            status: "confirmed",
          })
          .select("id")
          .single();

        if (error) {
          console.error("Could not save order to Supabase:", error.message);
        } else if (orderRecord) {
          orderId = orderRecord.id;
          orderSaved = true;
        }
      } catch (error) {
        console.error("Could not save order to Supabase:", error);
      }

      if (orderId) {
        const orderItemsPayload = cart.map((item) => ({
          order_id: orderId,
          product_id: item.id.length > 10 ? item.id : null,
          product_name: item.name,
          quantity: item.quantity,
          unit_price: item.price,
        }));

        try {
          const { error } = await supabase.from("order_items").insert(orderItemsPayload);
          if (error) {
            console.error("Could not save order items to Supabase:", error.message);
          } else {
            orderItemsSaved = true;
          }
        } catch (error) {
          console.error("Could not save order items to Supabase:", error);
        }
      } else {
        console.warn("Order items were not saved because the order record is unavailable.");
      }

      let emailSent = false;
      try {
        const emailResult = await sendOrderConfirmation({
          orderNumber,
          customerEmail: email,
          customerName: fullName,
          total: totalAmount,
          items: orderItems.map((item) => ({
            name: item.name,
            quantity: item.quantity,
            price: item.price,
          })),
        });
        emailSent = emailResult.success;
        if (!emailSent) {
          console.error("Order confirmation email was not dispatched:", emailResult.error);
        }
      } catch (error) {
        console.error("Order confirmation email failed:", error);
      }

      setLastOrder({
        orderNumber,
        fullName,
        email,
        totalAmount,
        items: orderItems,
        savedToDatabase: orderSaved && orderItemsSaved,
        emailSent,
      });
      replaceCart([]);
      if (cartUserId) {
        const { error } = await supabase
          .from("cart_items")
          .update({ removed_at: new Date().toISOString() })
          .eq("user_id", cartUserId)
          .is("removed_at", null);
        if (error) {
          console.error("Could not clear synced cart after checkout:", error);
          setToastMessage("Order placed, but the saved cart could not be cleared.");
        }
      }
      setCurrentView("success");
    } catch (err) {
      console.error("Order processing error:", err);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-canvas text-ink font-sans antialiased md:p-6 selection:bg-accent selection:text-white">
      <div className="mx-auto min-h-screen max-w-[1280px] bg-surface shadow-[0_40px_80px_-40px_rgba(0,0,0,0.35)] md:min-h-[calc(100vh-3rem)]">
        {/* Header */}
        <header className="sticky top-0 z-40 flex items-center justify-between bg-surface/90 px-6 py-5 text-[10px] font-medium uppercase tracking-[0.18em] backdrop-blur md:px-10">
          <button onClick={() => { closeProduct(); setCurrentView("shop"); }} className="text-xl font-bold lowercase tracking-tighter">
            lab<span className="text-accent">.</span>
          </button>
          <nav className="hidden gap-8 text-zinc-500 md:flex">
            <button onClick={() => { closeProduct(); setCurrentView("shop"); }} className="hover:text-ink">Collection</button>
            <button onClick={() => { closeProduct(); setCurrentView("contributors"); }} className="hover:text-ink">Contributors</button>
          </nav>
          <div className="flex items-center gap-5">
            {user ? (
              <>
                <span className="hidden font-mono text-[11px] normal-case tracking-normal text-zinc-500 sm:inline">{user.email}</span>
                <button onClick={handleSignOut} title="Sign out" aria-label="Sign out" className="hover:text-accent">
                  <LogOut className="h-4 w-4" />
                </button>
              </>
            ) : (
              <button onClick={handleGoogleSignIn} className="flex items-center gap-2 hover:text-accent">
                <LogIn className="h-3.5 w-3.5" />
                <span>Google Sign-In</span>
              </button>
            )}
            <button onClick={() => setIsCartOpen(true)} aria-label="Open cart" className="relative">
              <ShoppingBag className="h-4 w-4" />
              {totalCartCount > 0 && (
                <span className="absolute -right-2 -top-2 grid h-4 w-4 place-items-center rounded-full bg-accent text-[9px] text-white">
                  {totalCartCount}
                </span>
              )}
            </button>
          </div>
        </header>

        {/* Shop */}
        {currentView === "shop" && !selectedProductSku && (
          <main>
            {/* Hero — "lab." composition */}
            <section className="relative h-[620px] overflow-hidden px-6 md:h-[680px] md:px-10">
              <p className="absolute left-6 top-2 max-w-[17rem] font-mono text-[9px] uppercase leading-relaxed tracking-wider text-zinc-500 md:left-[38%]">
                System // KINETIC-01. Engineered materials for performance &amp; utility protection. Designed for all-weather conditions.
              </p>
              <h1 className="absolute left-6 top-24 text-[8rem] font-bold leading-none tracking-tighter md:left-10 md:top-1/4 md:text-[13rem]">
                lab<span className="text-accent">.</span>
              </h1>
              <span className="absolute bottom-8 left-6 rotate-180 font-mono text-5xl font-bold [writing-mode:vertical-rl] md:left-10 md:text-6xl">
                001
              </span>
              <div className="absolute bottom-0 left-[28%] right-0 h-[48%] bg-accent md:left-[38%] md:h-[52%]" />
              {heroProduct ? (
                <img
                  src={heroProduct.image_url}
                  alt={heroProduct.name}
                  className="absolute bottom-0 right-[14%] h-[78%] w-[58%] object-cover md:right-[22%] md:h-[88%] md:w-[34%]"
                />
              ) : (
                <div className="absolute bottom-0 right-[14%] grid h-[78%] w-[58%] place-items-center bg-zinc-200 font-mono text-[10px] uppercase text-zinc-500 md:right-[22%] md:h-[88%] md:w-[34%]">
                  {isLoadingProducts ? "Loading archive" : "Archive empty"}
                </div>
              )}
              <a
                href="#catalog"
                aria-label="Browse catalog"
                className="absolute bottom-0 left-[28%] grid h-12 w-12 place-items-center bg-ink text-white md:left-[38%]"
              >
                <ArrowRight className="h-4 w-4" />
              </a>
              <p className="absolute right-6 top-24 hidden text-[10px] font-medium uppercase leading-tight tracking-widest [writing-mode:vertical-rl] md:block">
                KINETIC-01 <br /> Materials of creation
              </p>
            </section>

            <section id="catalog" className="px-6 pb-12 pt-12 md:px-10 md:pt-16">
              <div className="mb-7 flex items-end justify-between border-b border-zinc-200 pb-4">
                <div>
                  <p className="mb-2 font-mono text-[9px] uppercase tracking-[0.2em] text-accent">KINETIC-01 / INDEX</p>
                  <h2 className="text-2xl font-semibold tracking-tight md:text-3xl">Archive items</h2>
                </div>
                <span className="font-mono text-[10px] text-zinc-400">
                  {String(filteredProducts.length).padStart(2, "0")} / {String(products.length).padStart(2, "0")}
                </span>
              </div>

              <div className="mb-7 space-y-4">
                <div className="flex gap-2 overflow-x-auto pb-1" aria-label="Filter by category">
                  {["All", ...categories].map((category) => (
                    <button
                      key={category}
                      type="button"
                      aria-pressed={activeCategory === category}
                      onClick={() => setActiveCategory(category)}
                      className={`shrink-0 border px-4 py-2 font-mono text-[10px] uppercase tracking-wider transition-colors ${activeCategory === category ? "border-ink bg-ink text-white" : "border-zinc-300 bg-transparent text-zinc-500 hover:border-ink hover:text-ink"}`}
                    >
                      {category}
                    </button>
                  ))}
                </div>

                <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                  <label className="flex h-11 min-w-0 flex-1 items-center gap-3 border-b border-zinc-300 px-1 focus-within:border-ink">
                    <Search className="h-4 w-4 shrink-0 text-zinc-400" />
                    <span className="sr-only">Search products</span>
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(event) => setSearchQuery(event.target.value)}
                      placeholder="Search the archive"
                      className="h-full w-full bg-transparent text-sm outline-none placeholder:text-zinc-400"
                    />
                  </label>
                  <div className="flex items-center gap-3">
                    <label className="sr-only" htmlFor="product-sort">Sort products</label>
                    <select
                      id="product-sort"
                      value={productSort}
                      onChange={(event) => setProductSort(event.target.value as ProductSort)}
                      className="h-11 flex-1 border-b border-zinc-300 bg-transparent px-2 text-xs text-zinc-600 outline-none focus:border-ink sm:flex-none"
                    >
                      <option value="featured">Featured</option>
                      <option value="price-asc">Price: low to high</option>
                      <option value="price-desc">Price: high to low</option>
                      <option value="newest">Newest</option>
                    </select>
                    <button
                      type="button"
                      aria-pressed={wishlistOnly}
                      onClick={() => setWishlistOnly((savedOnly) => !savedOnly)}
                      className={`flex h-11 items-center gap-2 border-b px-2 text-xs transition-colors ${wishlistOnly ? "border-accent text-accent" : "border-zinc-300 text-zinc-600 hover:text-ink"}`}
                    >
                      <Heart className={`h-4 w-4 ${wishlistOnly ? "fill-accent" : ""}`} />
                      Saved {wishlistSkus.length > 0 && <span className="font-mono">{wishlistSkus.length}</span>}
                    </button>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-px bg-zinc-200 sm:grid-cols-2 lg:grid-cols-4">
                {isLoadingProducts ? (
                  Array.from({ length: 4 }, (_, index) => (
                    <div key={`skeleton-${index}`} className="bg-white p-4" aria-hidden="true">
                      <div className="mb-5 aspect-[4/5] animate-pulse bg-zinc-100" />
                      <div className="mb-3 h-2 w-1/4 animate-pulse bg-zinc-100" />
                      <div className="mb-2 h-4 w-3/4 animate-pulse bg-zinc-100" />
                      <div className="h-3 w-1/2 animate-pulse bg-zinc-100" />
                    </div>
                  ))
                ) : filteredProducts.length > 0 ? (
                  filteredProducts.map((product) => (
                    <article key={product.id} className="group flex min-w-0 flex-col bg-white p-4 sm:p-5">
                      <div className="relative mb-4 aspect-[4/5] overflow-hidden bg-surface">
                        <button type="button" onClick={() => openProduct(product)} aria-label={`View ${product.name}`} className="absolute inset-0 h-full w-full">
                          <img
                            src={product.image_url}
                            alt={product.name}
                            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
                          />
                        </button>
                        <span className="pointer-events-none absolute left-3 top-3 bg-ink px-2 py-1 font-mono text-[9px] text-white">
                          {product.sku}
                        </span>
                        {product.stock <= 0 ? (
                          <span className="absolute bottom-3 left-3 bg-white px-2 py-1 font-mono text-[9px] uppercase text-ink">Sold out</span>
                        ) : product.stock <= 5 ? (
                          <span className="absolute bottom-3 left-3 bg-accent px-2 py-1 font-mono text-[9px] uppercase text-white">Only {product.stock} left</span>
                        ) : null}
                        <button
                          type="button"
                          aria-label={wishlistSkus.includes(product.sku) ? `Remove ${product.name} from wishlist` : `Save ${product.name} to wishlist`}
                          aria-pressed={wishlistSkus.includes(product.sku)}
                          onClick={() => toggleWishlist(product)}
                          className="absolute right-3 top-3 grid h-9 w-9 place-items-center bg-white/95 text-ink transition-colors hover:text-accent"
                        >
                          <Heart className={`h-4 w-4 ${wishlistSkus.includes(product.sku) ? "fill-accent text-accent" : ""}`} />
                        </button>
                      </div>

                      <div className="mb-5 flex-1 space-y-1.5">
                        <span className="font-mono text-[9px] uppercase tracking-[0.18em] text-accent">{product.category}</span>
                        <button type="button" onClick={() => openProduct(product)} className="block text-left text-[15px] font-semibold leading-snug tracking-tight hover:text-accent">
                          {product.name}
                        </button>
                        <p className="line-clamp-2 text-xs leading-relaxed text-zinc-500">{product.description}</p>
                      </div>

                      <div className="flex items-center justify-between gap-2 border-t border-zinc-100 pt-4">
                        <Price value={product.price} className="text-lg font-semibold" />
                        <button
                          type="button"
                          disabled={product.stock <= 0}
                          onClick={() => addToCart(product)}
                          className="h-10 bg-ink px-3 text-[9px] font-medium uppercase tracking-[0.12em] text-white transition-colors hover:bg-accent disabled:cursor-not-allowed disabled:bg-zinc-300"
                        >
                          {product.stock <= 0 ? "Sold out" : "Add to cart"}
                        </button>
                      </div>
                    </article>
                  ))
                ) : (
                  <div className="col-span-full bg-white px-6 py-16 text-center">
                    <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-accent">
                      {productsLoadError ? "Connection interrupted" : products.length === 0 ? "No archive entries" : "No matches"}
                    </p>
                    <h3 className="mt-3 text-xl font-semibold tracking-tight">
                      {productsLoadError ? "The collection could not load." : products.length === 0 ? "The archive is quiet for now." : "Nothing in this selection."}
                    </h3>
                    <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-zinc-500">
                      {productsLoadError ? "Check your connection and try refreshing the page." : products.length === 0 ? "New pieces will appear here when they are available." : "Try another category or search term."}
                    </p>
                    {wishlistOnly && (
                      <button type="button" onClick={() => setWishlistOnly(false)} className="mt-5 border-b border-ink pb-1 text-xs hover:text-accent">
                        Browse the full collection
                      </button>
                    )}
                  </div>
                )}
              </div>
            </section>

            <section className="grid md:grid-cols-2">
              <div className="flex min-h-[300px] flex-col justify-between bg-accent p-8 text-ink md:min-h-[390px] md:p-12">
                <p className="font-mono text-[9px] uppercase tracking-[0.2em]">Field notes / 001</p>
                <div className="max-w-md py-10">
                  <p className="mb-3 font-mono text-[10px] uppercase tracking-[0.18em]">Utility, considered.</p>
                  <h2 className="text-4xl font-semibold leading-[0.98] tracking-tight md:text-6xl">Objects for a life in motion.</h2>
                </div>
                <a href="#catalog" className="flex items-center gap-3 text-xs font-medium uppercase tracking-[0.15em]">
                  Explore the archive <ArrowRight className="h-4 w-4" />
                </a>
              </div>
              <div className="relative min-h-[300px] overflow-hidden bg-zinc-200 md:min-h-[390px]">
                {lookbookProduct ? (
                  <img
                    src={lookbookProduct.image_url}
                    alt={lookbookProduct.name}
                    className="absolute inset-0 h-full w-full object-cover"
                  />
                ) : (
                  <div className="absolute inset-0 grid place-items-center font-mono text-[10px] uppercase text-zinc-500">Lookbook image</div>
                )}
                <span className="absolute bottom-4 left-4 bg-white px-3 py-2 font-mono text-[9px] uppercase tracking-wider">KINETIC-01 / Lookbook</span>
              </div>
            </section>

            <section className="flex flex-col gap-4 border-y border-zinc-200 px-6 py-6 sm:flex-row sm:items-center sm:justify-between md:px-10">
              <div className="flex items-center gap-4">
                <Truck className="h-5 w-5 text-accent" />
                <div>
                  <p className="text-sm font-semibold">Express delivery</p>
                  <p className="font-mono text-[10px] text-zinc-500">2–7 working days</p>
                </div>
              </div>
              <p className="font-mono text-xs text-zinc-500">$32 flat delivery, shown at checkout</p>
            </section>
          </main>
        )}

        {currentView === "shop" && selectedProductSku && (
          selectedProduct ? (
            <main className="pb-10">
              <div className="px-6 pt-7 md:px-10">
                <button
                  type="button"
                  onClick={closeProduct}
                  className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.16em] text-zinc-500 hover:text-ink"
                >
                  <ArrowLeft className="h-3.5 w-3.5" /> Back to collection
                </button>
              </div>

              <section className="grid gap-8 px-6 py-7 md:grid-cols-2 md:gap-12 md:px-10 md:py-10">
                <div className="relative aspect-[4/5] overflow-hidden bg-zinc-100 md:aspect-[5/6]">
                  <img src={selectedProduct.image_url} alt={selectedProduct.name} className="h-full w-full object-cover" />
                  <span className="absolute left-4 top-4 bg-white px-3 py-2 font-mono text-[9px] uppercase tracking-wider text-ink">
                    {selectedProduct.sku}
                  </span>
                </div>

                <div className="flex flex-col justify-center py-2 md:py-8">
                  <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-accent">{selectedProduct.category}</p>
                  <p className="mt-3 font-mono text-[10px] uppercase tracking-[0.14em] text-zinc-400">SKU / {selectedProduct.sku}</p>
                  <h1 className="mt-4 max-w-xl text-4xl font-semibold leading-[1.02] tracking-tight md:text-6xl">{selectedProduct.name}</h1>
                  <p className="mt-5 max-w-lg text-sm leading-relaxed text-zinc-500">{selectedProduct.description}</p>
                  <Price value={selectedProduct.price} className="mt-7 text-2xl font-semibold" />

                  <div className="mt-7 flex items-center gap-3 border-y border-zinc-200 py-4">
                    <span className={`h-2 w-2 rounded-full ${selectedProduct.stock > 0 ? "bg-emerald-600" : "bg-zinc-400"}`} />
                    <span className="font-mono text-[10px] uppercase tracking-wider text-zinc-600">
                      {selectedProduct.stock <= 0
                        ? "Sold out"
                        : selectedProduct.stock <= 5
                          ? `Only ${selectedProduct.stock} left`
                          : "In stock"}
                    </span>
                  </div>

                  <div className="mt-6 flex flex-wrap items-center gap-3">
                    <div className="flex h-12 items-center border border-zinc-300">
                      <button
                        type="button"
                        aria-label="Decrease quantity"
                        disabled={selectedQuantity <= 1}
                        onClick={() => setSelectedQuantity((quantity) => Math.max(1, quantity - 1))}
                        className="grid h-12 w-11 place-items-center text-zinc-500 hover:text-ink disabled:opacity-30"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <span className="grid h-12 w-10 place-items-center font-mono text-xs" aria-live="polite">{selectedQuantity}</span>
                      <button
                        type="button"
                        aria-label="Increase quantity"
                        disabled={selectedQuantity >= selectedProduct.stock}
                        onClick={() => setSelectedQuantity((quantity) => Math.min(selectedProduct.stock, quantity + 1))}
                        className="grid h-12 w-11 place-items-center text-zinc-500 hover:text-ink disabled:opacity-30"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <button
                      type="button"
                      disabled={selectedProduct.stock <= 0}
                      onClick={() => addToCart(selectedProduct, selectedQuantity)}
                      className="h-12 min-w-[160px] flex-1 bg-ink px-5 text-xs font-medium uppercase tracking-[0.14em] text-white hover:bg-accent disabled:cursor-not-allowed disabled:bg-zinc-300 sm:flex-none"
                    >
                      Add to cart
                    </button>
                    <button
                      type="button"
                      aria-label={wishlistSkus.includes(selectedProduct.sku) ? "Remove from wishlist" : "Add to wishlist"}
                      aria-pressed={wishlistSkus.includes(selectedProduct.sku)}
                      onClick={() => toggleWishlist(selectedProduct)}
                      className="grid h-12 w-12 place-items-center border border-zinc-300 text-ink hover:border-accent hover:text-accent"
                    >
                      <Heart className={`h-4 w-4 ${wishlistSkus.includes(selectedProduct.sku) ? "fill-accent text-accent" : ""}`} />
                    </button>
                  </div>
                </div>
              </section>

              <div className="sticky bottom-0 z-30 border-y border-zinc-200 bg-surface/95 px-4 py-3 backdrop-blur md:px-10">
                <div className="mx-auto flex max-w-[1280px] items-center gap-3">
                  <button
                    type="button"
                    aria-label="Previous product"
                    disabled={selectedProductIndex <= 0}
                    onClick={() => openProduct(products[selectedProductIndex - 1])}
                    className="grid h-10 w-10 shrink-0 place-items-center border border-zinc-300 hover:border-ink disabled:opacity-30"
                  >
                    <ArrowLeft className="h-4 w-4" />
                  </button>
                  <div className="min-w-0 flex-1">
                    <div className="mb-1.5 flex items-center justify-between font-mono text-[9px] text-zinc-500">
                      <span>{String(selectedProductIndex + 1).padStart(2, "0")} — {String(products.length).padStart(2, "0")}</span>
                      <span className="hidden truncate pl-3 sm:block">{selectedProduct.name}</span>
                    </div>
                    <div className="h-px bg-zinc-200">
                      <div className="h-px bg-accent transition-[width]" style={{ width: `${((selectedProductIndex + 1) / Math.max(products.length, 1)) * 100}%` }} />
                    </div>
                  </div>
                  <button
                    type="button"
                    aria-label="Next product"
                    disabled={selectedProductIndex < 0 || selectedProductIndex >= products.length - 1}
                    onClick={() => openProduct(products[selectedProductIndex + 1])}
                    className="grid h-10 w-10 shrink-0 place-items-center border border-zinc-300 hover:border-ink disabled:opacity-30"
                  >
                    <ArrowRight className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    disabled={selectedProduct.stock <= 0}
                    onClick={() => addToCart(selectedProduct, selectedQuantity)}
                    className="hidden h-10 bg-ink px-5 text-[10px] font-medium uppercase tracking-wider text-white hover:bg-accent disabled:bg-zinc-300 sm:block"
                  >
                    Add to cart
                  </button>
                </div>
              </div>

              <section className="px-6 py-12 md:px-10 md:py-16">
                <div className="mb-6 flex items-end justify-between border-b border-zinc-200 pb-4">
                  <div>
                    <p className="font-mono text-[9px] uppercase tracking-[0.2em] text-accent">Continue exploring</p>
                    <h2 className="mt-2 text-2xl font-semibold tracking-tight">More from the archive</h2>
                  </div>
                  <button type="button" onClick={closeProduct} className="hidden items-center gap-2 font-mono text-[9px] uppercase tracking-wider text-zinc-500 hover:text-ink sm:flex">
                    All pieces <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-5">
                  {products.filter((product) => product.sku !== selectedProduct.sku).slice(0, 4).map((product) => (
                    <article key={product.id} className="min-w-0">
                      <button type="button" onClick={() => openProduct(product)} className="mb-3 block aspect-[4/5] w-full overflow-hidden bg-zinc-100">
                        <img src={product.image_url} alt={product.name} className="h-full w-full object-cover transition-transform duration-500 hover:scale-[1.04]" />
                      </button>
                      <p className="font-mono text-[9px] uppercase tracking-wider text-accent">{product.category}</p>
                      <button type="button" onClick={() => openProduct(product)} className="mt-1 block text-left text-sm font-medium leading-snug hover:text-accent">{product.name}</button>
                      <Price value={product.price} className="mt-2 block text-sm" />
                    </article>
                  ))}
                </div>
              </section>
            </main>
          ) : (
            <main className="grid min-h-[50vh] place-items-center px-6 text-center">
              <div>
                <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-accent">Product unavailable</p>
                <h1 className="mt-3 text-2xl font-semibold">This piece is not in the archive.</h1>
                <button type="button" onClick={closeProduct} className="mt-6 inline-flex items-center gap-2 border-b border-ink pb-1 text-xs">
                  <ArrowLeft className="h-3.5 w-3.5" /> Back to collection
                </button>
              </div>
            </main>
          )
        )}

        {/* Checkout */}
        {currentView === "checkout" && (
          <main className="mx-auto max-w-4xl px-6 py-10 md:px-10">
            <button
              onClick={() => setCurrentView("shop")}
              className="mb-8 flex items-center gap-2 text-[10px] font-medium uppercase tracking-[0.18em] text-zinc-500 hover:text-ink"
            >
              <ArrowLeft className="h-3 w-3" /> Back
            </button>

            <div className="grid gap-6 md:grid-cols-12">
              <form onSubmit={handlePlaceOrder} className="space-y-6 rounded-[28px] bg-white p-8 md:col-span-7">
                <div>
                  <h2 className="text-2xl font-semibold tracking-tight">Shipping Manifest</h2>
                  <p className="mt-1 font-mono text-[11px] text-zinc-400">Please enter your destination logistics data.</p>
                </div>

                {!user && (
                  <div className="flex items-center justify-between rounded-2xl bg-surface p-3">
                    <span className="font-mono text-[11px] text-zinc-500">Sync order with Google?</span>
                    <button
                      type="button"
                      onClick={handleGoogleSignIn}
                      className="rounded-lg bg-ink px-3 py-2 text-[10px] font-medium uppercase tracking-widest text-white"
                    >
                      Authenticate
                    </button>
                  </div>
                )}

                {[
                  { label: "Full Name", type: "text", value: fullName, set: setFullName, ph: "Boluwatife Abiona" },
                  { label: "Email Address", type: "email", value: email, set: setEmail, ph: "name@domain.com" },
                  { label: "Street Address", type: "text", value: address, set: setAddress, ph: "12 Industrial Way" },
                  { label: "City / Region", type: "text", value: city, set: setCity, ph: "Paris" },
                ].map((f) => (
                  <label key={f.label} className="block">
                    <span className="mb-1.5 block text-[10px] font-medium uppercase tracking-[0.18em] text-zinc-400">{f.label}</span>
                    <input
                      type={f.type}
                      required
                      value={f.value}
                      onChange={(e) => f.set(e.target.value)}
                      placeholder={f.ph}
                      className="h-12 w-full rounded-xl bg-surface px-4 text-sm outline-none focus:ring-1 focus:ring-ink"
                    />
                  </label>
                ))}

                <button
                  type="submit"
                  disabled={isSubmitting || cart.length === 0}
                  className="h-12 w-full rounded-xl bg-gradient-to-b from-zinc-700 to-black text-sm font-medium text-white disabled:opacity-50"
                >
                  {isSubmitting ? "Processing transaction…" : `Pay & dispatch $${totalAmount.toFixed(2)}`}
                </button>
              </form>

              <div className="space-y-4 rounded-[28px] bg-white p-6 md:col-span-5 md:self-start">
                <h3 className="text-[10px] font-medium uppercase tracking-[0.18em] text-zinc-400">Manifest Summary</h3>
                <div className="max-h-60 space-y-3 overflow-y-auto">
                  {cart.map((item) => (
                    <div key={item.id} className="flex items-center gap-3">
                      <img src={item.image_url} alt={item.name} className="h-12 w-14 rounded-xl border border-zinc-200 object-cover" />
                      <div className="flex-1">
                        <p className="text-sm font-semibold leading-tight">{item.name}</p>
                        <p className="font-mono text-[11px] text-zinc-400">QTY {String(item.quantity).padStart(2, "0")}</p>
                      </div>
                      <Price value={item.price * item.quantity} className="text-sm font-semibold" />
                    </div>
                  ))}
                </div>
                <div className="space-y-2 border-t border-zinc-100 pt-4 font-mono text-[12px]">
                  <div className="flex justify-between text-zinc-500"><span>Subtotal</span><span>${subtotal.toFixed(2)}</span></div>
                  <div className="flex justify-between text-zinc-500"><span>Express Logistics</span><span>${shippingFee.toFixed(2)}</span></div>
                  <div className="flex justify-between border-t border-zinc-100 pt-3 font-sans text-xl font-semibold">
                    <span>Total</span><Price value={totalAmount} />
                  </div>
                </div>
              </div>
            </div>
          </main>
        )}

        {/* Success */}
        {currentView === "success" && lastOrder && (
          <main className="mx-auto max-w-xl px-6 py-16 md:px-10">
            <div className="space-y-6 rounded-[28px] bg-white p-10 text-center">
              <div className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-surface">
                <CheckCircle2 className="h-7 w-7" />
              </div>
              <div>
                <p className="text-[10px] font-medium uppercase tracking-[0.18em] text-accent">Order update</p>
                <h1 className="mt-1 text-2xl font-semibold tracking-tight">
                  {lastOrder.savedToDatabase ? "Order received" : "Checkout complete"}
                </h1>
                <p className="mt-2 text-sm text-zinc-500">
                  {lastOrder.savedToDatabase
                    ? "Your order has been recorded. Keep this reference for your records."
                    : "Checkout finished, but we could not save your order. Keep this reference."}
                </p>
                <p className="mt-2 font-mono text-[11px] text-zinc-400">ORDER REF #{lastOrder.orderNumber}</p>
              </div>
              <div className="space-y-2 rounded-2xl bg-surface p-4 text-left font-mono text-[12px]">
                <p><strong>Customer:</strong> {lastOrder.fullName}</p>
                <p><strong>Order record:</strong> {lastOrder.savedToDatabase ? "Order and items saved." : "Order could not be fully saved."}</p>
                <p>
                  <strong>Email confirmation:</strong>{" "}
                  {lastOrder.emailSent
                    ? `Queued for ${lastOrder.email}.`
                    : `Could not be sent to ${lastOrder.email}. Check the address or try again later.`}
                </p>
                <p><strong>Total:</strong> ${lastOrder.totalAmount.toFixed(2)}</p>
              </div>
              <button
                onClick={() => { closeProduct(); setCurrentView("shop"); }}
                className="h-12 w-full rounded-xl bg-gradient-to-b from-zinc-700 to-black text-sm font-medium text-white"
              >
                Continue browsing
              </button>
            </div>
          </main>
        )}

        {/* Contributors */}
        {currentView === "contributors" && (
          <main className="mx-auto max-w-4xl px-6 py-10 md:px-10">
            <div className="space-y-6 rounded-[28px] bg-white p-8">
              <h1 className="text-3xl font-semibold tracking-tight">Project Contributors</h1>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1 rounded-2xl bg-surface p-5">
                  <p className="font-semibold">Boluwatife Abiona</p>
                  <p className="font-mono text-[11px] text-accent">Lead Developer &amp; UI Designer</p>
                  <p className="text-xs text-zinc-500">Next.js architecture, Supabase persistence &amp; Mailgun integration.</p>
                </div>
                <div className="space-y-1 rounded-2xl bg-surface p-5">
                  <p className="font-semibold">Sodiqbinaliu</p>
                  <p className="font-mono text-[11px] text-zinc-500">Technical Lead</p>
                  <p className="text-xs text-zinc-500">Architecture scoping, workflow management &amp; deployment strategy.</p>
                </div>
              </div>
              <button
                onClick={() => { closeProduct(); setCurrentView("shop"); }}
                className="flex items-center gap-2 text-[10px] font-medium uppercase tracking-[0.18em] text-zinc-500 hover:text-ink"
              >
                <ArrowLeft className="h-3 w-3" /> Return to storefront
              </button>
            </div>
          </main>
        )}

        <footer className="bg-ink px-6 pb-7 pt-10 text-white md:px-10 md:pt-14">
          <div className="flex flex-col justify-between gap-8 sm:flex-row sm:items-end">
            <div>
              <p className="mb-3 font-mono text-[9px] uppercase tracking-[0.2em] text-zinc-400">KINETIC-01 / Engineered utility</p>
              <p className="text-[6rem] font-bold lowercase leading-[0.75] tracking-tighter sm:text-[9rem] md:text-[12rem]">
                lab<span className="text-accent">.</span>
              </p>
            </div>
            <nav aria-label="Footer" className="flex gap-6 pb-1 font-mono text-[10px] uppercase tracking-[0.14em] text-zinc-300">
              <button type="button" onClick={() => { closeProduct(); setCurrentView("shop"); window.scrollTo({ top: 0, behavior: "smooth" }); }} className="hover:text-white">Collection</button>
              <button type="button" onClick={() => { closeProduct(); setCurrentView("contributors"); window.scrollTo({ top: 0, behavior: "smooth" }); }} className="hover:text-white">Contributors</button>
            </nav>
          </div>
          <div className="mt-10 flex flex-col justify-between gap-2 border-t border-white/15 pt-4 font-mono text-[9px] uppercase tracking-wider text-zinc-500 sm:flex-row">
            <span>© KINETIC-01</span>
            <span>Materials for movement</span>
          </div>
        </footer>
      </div>

      {toastMessage && (
        <div role="status" aria-live="polite" className="fixed bottom-5 left-1/2 z-[60] flex w-[calc(100%-2rem)] max-w-md -translate-x-1/2 items-center gap-3 border border-zinc-700 bg-ink px-4 py-3 text-white shadow-xl">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-accent" />
          <span className="min-w-0 flex-1 text-xs">{toastMessage}</span>
          <button type="button" aria-label="Dismiss notification" onClick={() => setToastMessage("")} className="grid h-7 w-7 shrink-0 place-items-center text-zinc-400 hover:text-white">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Cart modal — "Final Cart" */}
      {isCartOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4 backdrop-blur-md">
          <div className="w-full max-w-[420px] space-y-5 rounded-[28px] bg-white p-6 shadow-2xl animate-in fade-in zoom-in-95 duration-200">
            <div className="flex items-start justify-between">
              <div>
                <span className="font-mono text-[11px] text-zinc-500">03 / 04</span>
                <h3 className="text-2xl font-semibold tracking-tight">Final Cart</h3>
              </div>
              <button
                onClick={() => setIsCartOpen(false)}
                aria-label="Close cart"
                className="grid h-9 w-9 place-items-center rounded-full bg-surface text-zinc-600 hover:bg-zinc-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="max-h-64 space-y-4 overflow-y-auto">
              {cart.length === 0 ? (
                <p className="py-8 text-center font-mono text-[11px] text-zinc-400">Your cart is empty.</p>
              ) : (
                cart.map((item) => (
                  <div key={item.id} className="flex items-center gap-3">
                    <img src={item.image_url} alt={item.name} className="h-[52px] w-[60px] rounded-xl border border-zinc-200 object-cover" />
                    <div className="min-w-0 flex-1">
                      <h4 className="truncate text-[15px] font-semibold leading-tight">{item.name}</h4>
                      <span className="font-mono text-[11px] text-zinc-400">{item.category}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => updateQuantity(item.id, -1)}
                        aria-label="Decrease quantity"
                        className="grid h-8 w-8 place-items-center rounded-full border border-zinc-200 text-zinc-500 hover:text-ink"
                      >
                        <Minus className="h-3 w-3" />
                      </button>
                      <span className="grid h-9 w-11 place-items-center rounded-xl border border-zinc-200 font-mono text-xs">
                        {String(item.quantity).padStart(2, "0")}
                      </span>
                      <button
                        onClick={() => updateQuantity(item.id, 1)}
                        aria-label="Increase quantity"
                        className="grid h-8 w-8 place-items-center rounded-full border border-zinc-200 text-zinc-500 hover:text-ink"
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                    </div>
                    <Price value={item.price * item.quantity} className="w-[72px] text-right text-base font-semibold" />
                  </div>
                ))
              )}
            </div>

            <div className="space-y-2.5 border-t border-zinc-100 pt-4">
              <div className="flex items-center justify-between text-sm">
                <span className="font-semibold">Delivery Options</span>
                <span className="flex items-center text-xs text-zinc-500">Learn more <ChevronRight className="h-3 w-3" /></span>
              </div>
              <div className="flex items-center gap-3 rounded-2xl bg-surface p-2.5">
                <span className="grid h-11 w-11 place-items-center rounded-xl bg-white"><Truck className="h-4 w-4 text-zinc-700" /></span>
                <div className="flex-1">
                  <p className="text-sm font-semibold leading-tight">2-7 working days</p>
                  <p className="font-mono text-[11px] text-zinc-500">Express Logistics</p>
                </div>
                <Price value={shippingFee} className="rounded-lg bg-white px-2.5 py-1.5 text-xs" />
                <ChevronRight className="h-4 w-4 text-zinc-400" />
              </div>
            </div>

            <div className="space-y-1.5 border-t border-zinc-100 pt-4 font-mono text-xs text-zinc-500">
              <div className="flex justify-between"><span>Quantity</span><span className="text-ink">{String(totalCartCount).padStart(2, "0")}</span></div>
              <div className="flex justify-between"><span>Shipping</span><Price value={shippingFee} className="text-ink" /></div>
            </div>

            <div className="flex items-center justify-between border-t border-zinc-100 pt-4">
              <span className="text-xl font-semibold">Total</span>
              <Price value={totalAmount} className="text-xl font-semibold" />
            </div>

            <div className="grid grid-cols-[1fr_1.4fr] gap-3">
              <button
                onClick={() => setIsCartOpen(false)}
                className="h-12 rounded-xl bg-surface text-sm hover:bg-zinc-200"
              >
                Continue shopping
              </button>
              <button
                disabled={cart.length === 0}
                onClick={() => {
                  setIsCartOpen(false);
                  setCurrentView("checkout");
                }}
                className="flex h-12 items-center justify-center gap-1 rounded-xl bg-gradient-to-b from-zinc-700 to-black text-sm text-white disabled:opacity-50"
              >
                Complete order <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// Reference price style: cents rendered in a lighter tone
function Price({ value, className = "" }: { value: number; className?: string }) {
  const [whole, cents] = Number(value).toFixed(2).split(".");
  return (
    <span className={`font-mono ${className}`}>
      ${whole}
      <span className="text-zinc-400">.{cents}</span>
    </span>
  );
}