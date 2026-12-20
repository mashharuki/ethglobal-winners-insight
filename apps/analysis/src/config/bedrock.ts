// CLI のキャッシュ判定と各 Agent の推論先が食い違わないよう、設定を共有する。
export const region = process.env.AWS_REGION || "ap-northeast-1";
export const modelId = process.env.BEDROCK_MODEL_ID || "jp.amazon.nova-2-lite-v1:0";
