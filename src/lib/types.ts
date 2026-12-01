export type PassKind = "visitor" | "vendor";
export type PassStatus = "pending" | "active" | "collected" | "expired";

export type Network = {
  id: string;
  ssid: string;
  limit: number;
  notes: string;
  disabled: boolean;
};

export type Pass = {
  id: string;
  recipient: string;
  kind: PassKind;
  owner: string;
  purpose: string;
  networkId: string;
  ssid: string;
  password: string;
  issuedAt: string;
  expiresAt: string;
  startedAt: string | null;
  collectedAt: string | null;
};

export type Data = { networks: Network[]; passes: Pass[] };
export type PassDetails = Omit<Pass, "id" | "ssid" | "startedAt" | "collectedAt">;
export type PassInput = PassDetails & { id: string; startNow: boolean };
export type Mutation = { ok: true; data: Data } | { ok: false; error: string };

export type PassFilters = {
  from?: string;
  to?: string;
  kind?: PassKind | "";
  networkId?: string;
  recipient?: string;
  status?: PassStatus | "";
};
