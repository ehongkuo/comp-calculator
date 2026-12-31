import { type ComponentType, type LazyExoticComponent, lazy } from "react";
import type { PriceLookupProps } from "./PriceLookup";
import type { UpdatePriceProps } from "./UpdatePrice";

/** Set in vite.config.ts. True only in the app run locally, with a key. */
declare const __HAS_PRICE_LOOKUP__: boolean;

type Lookup = {
  PriceLookup: LazyExoticComponent<ComponentType<PriceLookupProps>>;
  UpdatePrice: LazyExoticComponent<ComponentType<UpdatePriceProps>>;
};
/**
 * The company search and "Update price", or null where there's no lookup. The rest of the app may import only this file,
 * except as a type, so the build leaves everything else in this folder out of the public site.
 */
export const LOOKUP: Lookup | null = __HAS_PRICE_LOOKUP__
  ? {
      PriceLookup: lazy(() => import("./PriceLookup")),
      UpdatePrice: lazy(() => import("./UpdatePrice")),
    }
  : null;

export const LOOKUP_PRIVACY = __HAS_PRICE_LOOKUP__
  ? " One exception, only in this copy on your computer: looking up a share price sends the company you search for or choose to Twelve Data."
  : "";
