import { Platform } from 'react-native';
import Constants from 'expo-constants';

// ============================================================
// CHAIN BACKEND URL
// ============================================================
//
// Web:
//   http://localhost:4000
//
// Android Emulator:
//   http://10.0.2.2:4000
//
// Physical phone / Expo Go:
//   Use your PC's LAN IP:
//   http://192.168.x.x:4000
//
// Recommended:
//   Create frontend/.env
//
//   EXPO_PUBLIC_CHAIN_API_URL=http://YOUR_PC_IP:4000
//
// Example:
//   EXPO_PUBLIC_CHAIN_API_URL=http://192.168.1.42:4000
// ============================================================

let defaultHost = Platform.OS === 'android'
  ? '10.0.2.2'
  : 'localhost';

// Expo Go normally exposes the Metro host through hostUri.
// Example: 192.168.1.42:8081
if (Constants.expoConfig?.hostUri) {
  const host = Constants.expoConfig.hostUri.split(':')[0];

  if (host) {
    defaultHost = host;
  }
}

export const CHAIN_API_URL =
  process.env.EXPO_PUBLIC_CHAIN_API_URL ||
  `http://${defaultHost}:4000`;


// ============================================================
// TYPES
// ============================================================

export interface ChainAddProductInput {
  id: string;
  productName: string;
  batchNumber?: string;
  manufacturerName?: string;
  category?: string;
  mfgDate?: string;
  expDate?: string;
}

export interface ChainAddProductResult {
  ok: boolean;
  txHash?: string;
  blockNumber?: number;
  error?: string;
}

export interface ChainProductRecord {
  ok: boolean;
  exists: boolean;

  productName?: string;
  batchNumber?: string;
  manufacturerName?: string;
  category?: string;

  mfgDate?: string;
  expDate?: string;

  onChainTimestamp?: string;

  productIdBytes32?: string;

  error?: string;
}


// ============================================================
// HTTP HELPER
// ============================================================

async function withTimeout<T>(
  promise: Promise<T>,
  ms = 8000
): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) =>
      setTimeout(
        () => reject(new Error('chain-backend request timed out')),
        ms
      )
    ),
  ]);
}


// ============================================================
// ADD PRODUCT ON CHAIN
// ============================================================

export async function addProductOnChain(
  input: ChainAddProductInput
): Promise<ChainAddProductResult> {
  try {
    const res = await withTimeout(
      fetch(`${CHAIN_API_URL}/api/chain/products`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(input),
      }),
      15000
    );

    const data = await res.json();

    if (!res.ok) {
      return {
        ok: false,
        error: data?.error || `Backend returned HTTP ${res.status}`,
      };
    }

    return data;
  } catch (err: any) {
    return {
      ok: false,
      error:
        err?.message ||
        'Could not reach chain-backend',
    };
  }
}


// ============================================================
// VERIFY PRODUCT ON BLOCKCHAIN
// ============================================================
//
// IMPORTANT:
//
// ok === true
//   means backend successfully answered.
//
// exists === true
//   means the product REALLY exists on-chain.
//
// exists === false
//   means backend successfully checked blockchain and
//   confirmed that this product does NOT exist.
//
// ok === false
//   means we DON'T KNOW.
//   It must NOT automatically mean FAKE.
// ============================================================

export async function verifyProductOnChain(
  id: string
): Promise<ChainProductRecord> {
  try {
    if (!id || !id.trim()) {
      return {
        ok: false,
        exists: false,
        error: 'Invalid product ID',
      };
    }

    const encodedId = encodeURIComponent(id);

    const res = await withTimeout(
      fetch(
        `${CHAIN_API_URL}/api/chain/products/${encodedId}`,
        {
          method: 'GET',
          headers: {
            Accept: 'application/json',
          },
        }
      ),
      8000
    );

    let data: any;

    try {
      data = await res.json();
    } catch {
      return {
        ok: false,
        exists: false,
        error: `Invalid response from chain-backend (HTTP ${res.status})`,
      };
    }

    if (!res.ok) {
      return {
        ok: false,
        exists: false,
        error:
          data?.error ||
          `Backend returned HTTP ${res.status}`,
      };
    }

    // Backend responded successfully.
    return {
      ok: true,
      exists: data?.exists === true,

      productName: data?.productName,
      batchNumber: data?.batchNumber,
      manufacturerName: data?.manufacturerName,
      category: data?.category,

      mfgDate: data?.mfgDate,
      expDate: data?.expDate,

      onChainTimestamp: data?.onChainTimestamp,
      productIdBytes32: data?.productIdBytes32,

      error: data?.error,
    };
  } catch (err: any) {
    return {
      ok: false,
      exists: false,
      error:
        err?.message ||
        'Could not reach chain-backend',
    };
  }
}


// ============================================================
// RECORD SCAN ON CHAIN
// ============================================================

export async function recordScanOnChain(
  id: string
): Promise<{
  ok: boolean;
  scanCount?: string;
  txHash?: string;
  error?: string;
}> {
  try {
    const encodedId = encodeURIComponent(id);

    const res = await withTimeout(
      fetch(
        `${CHAIN_API_URL}/api/chain/products/${encodedId}/scan`,
        {
          method: 'POST',
          headers: {
            Accept: 'application/json',
          },
        }
      ),
      15000
    );

    const data = await res.json();

    if (!res.ok) {
      return {
        ok: false,
        error:
          data?.error ||
          `Backend returned HTTP ${res.status}`,
      };
    }

    return data;
  } catch (err: any) {
    return {
      ok: false,
      error:
        err?.message ||
        'Could not record blockchain scan',
    };
  }
}


// ============================================================
// RECORD AUTHENTICATION
// ============================================================

export async function recordAuthentication(
  data: any
): Promise<{
  ok: boolean;
  counted?: boolean;
  recentScanCount?: number;
  error?: string;
}> {
  try {
    const res = await withTimeout(
      fetch(`${CHAIN_API_URL}/api/authentications`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify(data),
      }),
      8000
    );

    const result = await res.json();

    if (!res.ok) {
      return {
        ok: false,
        error:
          result?.error ||
          `Backend returned HTTP ${res.status}`,
      };
    }

    return result;
  } catch (err: any) {
    return {
      ok: false,
      error:
        err?.message ||
        'Could not record authentication',
    };
  }
}


// ============================================================
// AUTHENTICATION STATS
// ============================================================

export async function getAuthenticationStats(): Promise<{
  ok: boolean;
  totalAuthentications?: number;
  error?: string;
}> {
  try {
    const res = await withTimeout(
      fetch(
        `${CHAIN_API_URL}/api/authentications/stats`,
        {
          method: 'GET',
          headers: {
            Accept: 'application/json',
          },
        }
      ),
      8000
    );

    const data = await res.json();

    if (!res.ok) {
      return {
        ok: false,
        error:
          data?.error ||
          `Backend returned HTTP ${res.status}`,
      };
    }

    return data;
  } catch (err: any) {
    return {
      ok: false,
      error:
        err?.message ||
        'Could not reach chain-backend',
    };
  }
}


// ============================================================
// CHAIN HEALTH
// ============================================================

export async function checkChainHealth(): Promise<boolean> {
  try {
    const res = await withTimeout(
      fetch(`${CHAIN_API_URL}/api/chain/health`),
      4000
    );

    if (!res.ok) {
      return false;
    }

    const data = await res.json();

    return data?.ok === true;
  } catch {
    return false;
  }
}