import type { Schema } from "ai";
import { setResponseStatus } from "@tanstack/react-start/server";
import { createResponsesCall } from "./responses.server.ts";

export async function runStructured(
  request: Request,
  schema: Schema<unknown>,
  prompt: string,
  instructions: string,
  onBlocked: (reason: string) => Promise<void>,
) {
  const apiKey = process.env["OPENAI_API_KEY"];
  if (!apiKey) throw new Error("La generación con IA no está configurada");
  const baseURL = process.env["OPENAI_BASE_URL"]?.trim() || undefined;
  const model = process.env["OPENAI_MODEL"]?.trim() || "gpt-6-luna";
  try {
    const call = createResponsesCall(
      request,
      { ...(baseURL ? { baseURL } : {}), apiKey, model },
      [{ role: "user", content: prompt }],
      instructions,
      schema,
    );
    return await call.result.output;
  } catch (error) {
    const e = error as { statusCode?: number; responseBody?: string; message?: string };
    let message = e.message ?? "No se pudo generar el contenido";
    if (e.responseBody) {
      try {
        const body = JSON.parse(e.responseBody);
        message = body.message ?? body.error?.message ?? message;
      } catch {
        /* preserve the safe message */
      }
    }
    if (e.statusCode === 402 || e.statusCode === 403) await onBlocked(message);
    if (e.statusCode && e.statusCode >= 400 && e.statusCode < 600) setResponseStatus(e.statusCode);
    throw new Error(message);
  }
}
