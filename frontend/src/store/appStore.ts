import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { recordScanOnChain, verifyProductOnChain } from '../services/chainApi';
import {
  approveManufacturer as approveManufacturerApi,
  fetchPendingManufacturers as fetchPendingManufacturersApi,
  fetchMe,
} from '../services/authApi';
import {
  submitProduct,
  fetchPendingProducts as fetchPendingProductsApi,
  fetchApprovedProducts as fetchApprovedProductsApi,
  fetchMyProductsApi,
  approveProductOnBackend,
  rejectProductOnBackend,
} from '../services/productsApi';

export type UserRole = 'USER' | 'MANUFACTURER' | 'ADMIN' | null;

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  mobile: string;
  role: UserRole;
  companyName?: string; // For manufacturer
  isApproved?: boolean; // For manufacturer approval by admin
}

export interface ScanResult {
  id: string;
  productId: string;
  productName: string;
  timestamp: string;
  status: 'AUTHENTIC' | 'FAKE';
  batchNumber?: string;
  mfgDate?: string;
  expDate?: string;
  manufacturerName?: string;
  txId?: string;
  scanCount: number;
  suspicious?: boolean;
  suspicionMessage?: string | null;
  networkError?: boolean;
}

export interface ProductItem {
  itemId: string;
  txHash: string;
  blockNumber?: number;
}

export interface ProductRegistration {
  id: string;
  manufacturerId: string;
  productName: string;
  category: string;
  batchNumber: string;
  manufacturerName?: string;
  mfgDate: string;
  expDate: string;
  mrp?: string;
  description: string;
  imageUrl?: string;
  quantity: number; // how many physical units this batch registers
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  rejectionReason?: string; // only set when status === 'REJECTED' and admin provided a reason
  rejectedAt?: string; // ISO timestamp of rejection
  items?: ProductItem[]; // set once approved — one entry per physical unit, each independently verifiable
  txId?: string; // kept for backward compatibility with older screens; prefer items[]
  onChain?: boolean; // true = items[] contains real tx hashes from ChainShield.sol on Ganache
}

interface AppState {
  // Auth state
  user: UserProfile | null;
  setUser: (user: UserProfile | null) => void;
  logout: () => void;
  token: string | null;
  setAuth: (user: UserProfile, token: string) => void;

  // Consumer state
  scanHistory: ScanResult[];
  addScanResult: (result: ScanResult) => void;
  scanCounts: Record<string, number>;
  registerScan: (productId: string) => number;

  // Manufacturer state
  myProducts: ProductRegistration[];
  requestProductRegistration: (product: Omit<ProductRegistration, 'id' | 'status' | 'items'>) => Promise<void>;

  // Admin state
  pendingManufacturers: UserProfile[];
  pendingProducts: ProductRegistration[];
  registeredProducts: ProductRegistration[];

  approveManufacturer: (id: string) => Promise<void>;
  rejectManufacturer: (id: string) => void;
  approveProduct: (id: string) => Promise<void>;
  rejectProduct: (id: string, rejectionReason?: string) => Promise<void>;

  // Syncs pendingProducts / registeredProducts with the shared backend —
  // call on screen focus so every device sees the same lists instead of
  // only what was created locally.
  fetchPendingProducts: () => Promise<void>;
  fetchApprovedProducts: () => Promise<void>;
  fetchMyProducts: (manufacturerId: string) => Promise<void>;

  // Syncs pending manufacturers from backend.
  fetchPendingManufacturers: () => Promise<void>;
  // Refreshes the current user from backend (GET /me) — used to pick up
  // approval-status changes made on another device.
  refreshUser: () => Promise<void>;
}


export const useAppStore = create<AppState>()(
  persist(
    (set, get) => ({
      user: null,
      setUser: (user) => set({ user }),
      logout: () => set({ user: null, token: null }),
      token: null,
      setAuth: (user, token) => set({ user, token }),

      scanHistory: [],
      addScanResult: (result) => set((state) => ({ scanHistory: [result, ...state.scanHistory] })),

      scanCounts: {},
      registerScan: (productId) => {
        const nextCount = (get().scanCounts[productId] || 0) + 1;
        set((state) => ({
          scanCounts: { ...state.scanCounts, [productId]: nextCount },
        }));
        return nextCount;
      },

      myProducts: [],
      requestProductRegistration: async (product) => {
        const currentUser = get().user;

        // Manufacturer must be approved before submitting products
        if (
          currentUser?.role === 'MANUFACTURER' &&
          currentUser.isApproved !== true
        ) {
          throw new Error(
            'Your manufacturer account is still pending admin approval.'
          );
        }

        const result = await submitProduct(product);

        if (result.ok && result.product) {
          set((state) => ({
            myProducts: [
              ...state.myProducts,
              result.product as ProductRegistration,
            ],
            pendingProducts: [
              ...state.pendingProducts,
              result.product as ProductRegistration,
            ],
          }));
        } else {
          const id = `p_${Date.now()}_${Math.random()
            .toString(36)
            .slice(2, 8)}`;

          const newProduct: ProductRegistration = {
            ...product,
            id,
            status: 'PENDING',
          };

          set((state) => ({
            myProducts: [...state.myProducts, newProduct],
            pendingProducts: [...state.pendingProducts, newProduct],
          }));
        }
      },

      pendingManufacturers: [],
      pendingProducts: [],
      registeredProducts: [],

      approveManufacturer: async (id) => {
        const result = await approveManufacturerApi(id);

        if (!result.ok || !result.user) {
          throw new Error(
            result.error || 'Failed to approve manufacturer'
          );
        }

        set((state) => ({
          pendingManufacturers: state.pendingManufacturers.filter(
            m => m.id !== id
          ),
          user:
            state.user?.id === id
              ? {
                  ...state.user,
                  isApproved: true,
                }
              : state.user,
        }));
      },
      rejectManufacturer: (id) => set((state) => ({
        pendingManufacturers: state.pendingManufacturers.filter(m => m.id !== id),
      })),

      approveProduct: async (id) => {
        const product = get().pendingProducts.find(p => p.id === id);
        if (!product) return;

        // Real write: backend calls ChainShield.addProduct() once PER
        // physical unit (product.quantity), each with its own unique id,
        // and returns the full record with one QR-worth of data per unit.
        const result = await approveProductOnBackend(id);

        // Derive onChain from actual data: if the backend returned real
        // items with tx hashes that aren't OFFLINE-xxx placeholders, the
        // product is genuinely on-chain.
        const isOnChain = result.ok && result.product?.items?.some(
          (it: any) => it.txHash && !it.txHash.startsWith('OFFLINE-')
        );

        const approvedProduct: ProductRegistration = result.ok && result.product
          ? { ...(result.product as ProductRegistration), onChain: isOnChain }
          : {
            // Backend/Ganache unreachable — approve locally so the demo
            // doesn't die, but mark it clearly as NOT actually on-chain.
            ...product,
            status: 'APPROVED',
            onChain: false,
            items: Array.from({ length: product.quantity || 1 }, (_, i) => ({
              itemId: `${product.id}-${String(i + 1).padStart(4, '0')}`,
              txHash: `OFFLINE-${Math.random().toString(16).slice(2, 10)}`,
            })),
          };

        set((state) => ({
          pendingProducts: state.pendingProducts.filter(p => p.id !== id),
          registeredProducts: [approvedProduct, ...state.registeredProducts],
          myProducts: state.myProducts.map(p => p.id === id ? approvedProduct : p)
        }));
      },

      rejectProduct: async (id, rejectionReason) => {
        const result = await rejectProductOnBackend(id, rejectionReason);

        set((state) => {
          const product = state.pendingProducts.find(p => p.id === id);
          if (!product) return state;

          const rejectedProduct: ProductRegistration = result.ok && result.product
            ? (result.product as ProductRegistration)
            : { ...product, status: 'REJECTED', rejectionReason };

          return {
            pendingProducts: state.pendingProducts.filter(p => p.id !== id),
            myProducts: state.myProducts.map(p => p.id === id ? rejectedProduct : p)
          };
        });
      },

      fetchPendingProducts: async () => {
        const result = await fetchPendingProductsApi();
        if (result.ok && result.products) {
          set({ pendingProducts: result.products });
        }
        // Backend unreachable — silently keep whatever is already in
        // state (mock/local data) rather than wiping the screen.
      },

      fetchApprovedProducts: async () => {
        const result = await fetchApprovedProductsApi();
        if (!result.ok || !result.products) {
          // Backend unreachable — keep whatever is already in state rather
          // than wiping the screen. (Same behaviour as fetchPendingProducts.)
          return;
        }

        // Filter out stale products that belong to a previous Ganache
        // deployment.  We verify the first item of each product against the
        // current blockchain:
        //
        //   ok === true  && exists === true   → genuinely on-chain → KEEP
        //   ok === true  && exists === false  → confirmed NOT on chain → DROP
        //   ok === false                      → network/chain error → KEEP
        //                                       (safe default: never delete
        //                                        due to a temporary outage)
        const liveProducts = await Promise.all(
          result.products.map(async (p) => {
            // Pick the first item's ID for the spot-check.  Fall back to the
            // product's own id for older records that have no items[].
            const itemId =
              p.items && p.items.length > 0 ? p.items[0].itemId : p.id;

            const chainResult = await verifyProductOnChain(itemId);

            // Only drop the product when blockchain explicitly says it
            // doesn't exist — a successful response with exists===false.
            const isConfirmedMissing =
              chainResult.ok === true && chainResult.exists === false;

            return isConfirmedMissing ? null : p;
          })
        );

        // Strip the nulls (stale products) before storing.
        const validProducts = liveProducts.filter(
          (p): p is NonNullable<typeof p> => p !== null
        );

        set({ registeredProducts: validProducts });
      },

      fetchMyProducts: async (manufacturerId) => {
        const result = await fetchMyProductsApi(manufacturerId);
        if (result.ok && result.products) {
          set({ myProducts: result.products });
        }
      },

      fetchPendingManufacturers: async () => {
        const result = await fetchPendingManufacturersApi();
        if (result.ok && result.users) {
          set({ pendingManufacturers: result.users as any });
        }
      },

      refreshUser: async () => {
        const token = get().token;
        if (!token) return;
        const result = await fetchMe(token);
        if (result.ok && result.user) {
          set({
            user: {
              id: result.user.id,
              name: result.user.name,
              email: result.user.email,
              mobile: result.user.mobile || '',
              role: result.user.role,
              companyName: result.user.companyName,
              isApproved: result.user.isApproved,
            },
          });
        }
      },
    }),
    {
      name: 'chainshield-storage',
      storage: createJSONStorage(() => AsyncStorage),
    }
  )
);