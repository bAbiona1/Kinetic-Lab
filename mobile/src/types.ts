export interface Product {
  id: string;
  sku: string;
  name: string;
  category: string;
  price: number;
  description: string;
  image_url: string;
  stock: number;
}

export interface CartItem extends Product {
  quantity: number;
}

export interface CartRow {
  product_id: string;
  quantity: number;
}
