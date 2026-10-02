import { config } from "dotenv";
import { createClient } from "@supabase/supabase-js";

config({ path: ".env.local" });

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !serviceRoleKey) {
  throw new Error(
    "NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set in .env.local",
  );
}

const supabase = createClient(supabaseUrl, serviceRoleKey);

const products = [
  {
    sku: "KT-OVR-05",
    name: "KINETIC Drift Utility Overshirt",
    category: "Outerwear",
    price: 195,
    description:
      "Lightweight technical overshirt with reinforced pockets and a water-resistant finish.",
    image_url:
      "https://images.unsplash.com/photo-1591047139829-d91aecb6caea?auto=format&fit=crop&w=800&q=80",
    stock: 18,
  },
  {
    sku: "KT-TRK-06",
    name: "KINETIC Signal Track Jacket",
    category: "Outerwear",
    price: 220,
    description:
      "Breathable track jacket with articulated sleeves and secure zip pockets.",
    image_url:
      "https://images.unsplash.com/photo-1551028719-00167b16eac5?auto=format&fit=crop&w=800&q=80",
    stock: 14,
  },
  {
    sku: "KT-CRG-07",
    name: "KINETIC Gridline Cargo Pants",
    category: "Bottoms",
    price: 165,
    description:
      "Durable stretch cargo pants with adjustable hems and low-profile storage.",
    image_url:
      "https://images.unsplash.com/photo-1515886657613-9f3515b0c78f?auto=format&fit=crop&w=800&q=80",
    stock: 22,
  },
  {
    sku: "KT-TEE-08",
    name: "KINETIC Coreweight Training Tee",
    category: "Tops",
    price: 68,
    description:
      "Quick-drying heavyweight training tee with a relaxed fit and flat seams.",
    image_url:
      "https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?auto=format&fit=crop&w=800&q=80",
    stock: 36,
  },
];

async function seedProducts() {
  const { data, error } = await supabase
    .from("products")
    .insert(products)
    .select("id, sku, name");

  if (error) {
    throw new Error(`Failed to seed products: ${error.message}`);
  }

  console.log(`Inserted ${data.length} products:`);
  for (const product of data) {
    console.log(`- ${product.sku}: ${product.name}`);
  }
}

seedProducts().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});