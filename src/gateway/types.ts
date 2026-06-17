export type GatewayProvider = "chatgpt" | "gemini";
export type GatewayFeature = "chat" | "research" | "image";
export type GatewayModelTier = "fast" | "thinking";
export type GatewayModel = GatewayModelTier | "instant" | "pro" | "flash";

export interface GatewayTaskRequest {
  provider: GatewayProvider;
  feature: GatewayFeature;
  model: GatewayModel;
  prompt: string;
  aspectRatio?: string;
}

export interface NormalizedGatewayTaskRequest extends Omit<GatewayTaskRequest, "model"> {
  model: GatewayModelTier;
}

export interface GatewayArtifact {
  name: string;
  path: string;
  url: string;
}

export interface GatewayExecutionResult {
  output: string;
  artifacts: GatewayArtifact[];
  logs: string[];
}

export interface GatewayJob extends NormalizedGatewayTaskRequest {
  id: string;
  status: "queued" | "running" | "completed" | "failed";
  createdAt: string;
  updatedAt: string;
  output?: string;
  error?: string;
  artifacts: GatewayArtifact[];
  logs: string[];
}
