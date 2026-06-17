import type {
  GatewayModel,
  GatewayModelTier,
  GatewayProvider,
  NormalizedGatewayTaskRequest,
  GatewayTaskRequest,
} from "./types.js";

export const GATEWAY_MODEL_TIERS: GatewayModelTier[] = ["fast", "thinking"];

const MODEL_ALIASES: Record<GatewayModel, GatewayModelTier> = {
  fast: "fast",
  instant: "fast",
  flash: "fast",
  thinking: "thinking",
  pro: "thinking",
};

const PROVIDER_MODELS: Record<
  GatewayProvider,
  Record<GatewayModelTier, { oracle: string; tenXChat: "Fast" | "Pro" }>
> = {
  chatgpt: {
    fast: { oracle: "gpt-5.5-instant", tenXChat: "Fast" },
    thinking: { oracle: "gpt-5.5", tenXChat: "Pro" },
  },
  gemini: {
    fast: { oracle: "gemini-2.5-flash", tenXChat: "Fast" },
    thinking: { oracle: "gemini-3-pro", tenXChat: "Pro" },
  },
};

export function normalizeGatewayModel(model: GatewayModel): GatewayModelTier {
  const tier = MODEL_ALIASES[model];
  if (!tier) throw new Error(`model ${String(model)} is not available`);
  return tier;
}

export function normalizeGatewayTask(task: GatewayTaskRequest): NormalizedGatewayTaskRequest {
  return { ...task, model: normalizeGatewayModel(task.model) };
}

export function resolveProviderModel(provider: GatewayProvider, tier: GatewayModelTier): string {
  return PROVIDER_MODELS[provider][tier].oracle;
}

export function resolveTenXChatModel(
  provider: GatewayProvider,
  tier: GatewayModelTier,
): "Fast" | "Pro" {
  return PROVIDER_MODELS[provider][tier].tenXChat;
}
