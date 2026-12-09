import { createOpenAI } from "@ai-sdk/openai";
import { streamText, Output, type ModelMessage, type Schema } from "ai";

export function createResponsesCall(
  request: Request,
  config: { baseURL?: string; apiKey: string; model: string },
  messages: ModelMessage[],
  instructions?: string,
  schema?: Schema<unknown>,
) {
  const normalizedBaseURL = config.baseURL
    ? `${config.baseURL.replace(/\/+$/, "").replace(/\/v1$/, "")}/v1`
    : undefined;
  const provider = createOpenAI({
    ...(normalizedBaseURL ? { baseURL: normalizedBaseURL } : {}),
    apiKey: config.apiKey,
  });
  const result = streamText({
    model: provider.responses(config.model),
    ...(instructions ? { system: instructions } : {}),
    messages,
    abortSignal: request.signal,
    maxRetries: 0,
    ...(schema ? { output: Output.object({ schema }) } : {}),
  });
  return {
    result,
    response: () => result.toUIMessageStreamResponse({ sendReasoning: true }),
  };
}
