import { useContext } from "react";
import { ProductContext } from "../stores/product-context";
export const useProduct = () => useContext(ProductContext);
