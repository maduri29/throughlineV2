export type Durability = {
  persisted: boolean;
  supported: boolean;
  usageBytes: number | null;
  quotaBytes: number | null;
};

export async function requestDurableStorage(): Promise<Durability> {
  const s = navigator.storage as StorageManager | undefined;
  if (!s || typeof s.persisted !== "function") {
    return { persisted: false, supported: false, usageBytes: null, quotaBytes: null };
  }
  let persisted = false;
  try {
    persisted = (await s.persisted()) || (typeof s.persist === "function" && (await s.persist()));
  } catch {
    persisted = false;
  }
  let usageBytes: number | null = null;
  let quotaBytes: number | null = null;
  try {
    if (typeof s.estimate === "function") {
      const est = await s.estimate();
      usageBytes = est.usage ?? null;
      quotaBytes = est.quota ?? null;
    }
  } catch {
    // estimate is advisory only
  }
  return { persisted, supported: true, usageBytes, quotaBytes };
}

const UNITS = ["B", "KB", "MB", "GB", "TB"];
function formatBytes(value: number): string {
  let i = 0;
  while (value >= 1024 && i < UNITS.length - 1) {
    value /= 1024;
    i++;
  }
  return `${value < 10 && i > 0 ? value.toFixed(1) : Math.round(value)} ${UNITS[i]}`;
}

export function describeUsage(d: Durability): string | null {
  if (d.usageBytes === null) return null;
  return d.quotaBytes
    ? `${formatBytes(d.usageBytes)} of ${formatBytes(d.quotaBytes)}`
    : formatBytes(d.usageBytes);
}
