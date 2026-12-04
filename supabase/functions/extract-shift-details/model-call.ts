import Anthropic from "npm:@anthropic-ai/sdk@0.131.0";
import { InvalidModelOutput, outputSchema } from "./extraction.ts";

export type Effort = "low" | "medium" | "high";
export type Usage = { input_tokens: number; output_tokens: number };

// The one request the agent sends to read a message. The live bot and the
// test mode both use it, so a test run asks exactly what a real run asks.
export async function callModel(
  claude: Anthropic,
  options: {
    model: string;
    effort: Effort;
    instructions: string;
    text: string;
    signal: AbortSignal;
    usage?: Usage;
  },
): Promise<string> {
  const result = await claude.messages.create({
    model: options.model,
    max_tokens: 400,
    system: options.instructions,
    messages: [{ role: "user", content: options.text }],
    output_config: {
      effort: options.effort,
      format: { type: "json_schema", schema: outputSchema },
    },
  }, { signal: options.signal, timeout: 10_000 });
  if (options.usage) {
    options.usage.input_tokens += result.usage.input_tokens;
    options.usage.output_tokens += result.usage.output_tokens;
  }
  if (result.stop_reason === "refusal") {
    throw new Error("Model refused extraction");
  }
  const content = result.content.find((block) => block.type === "text");
  if (result.stop_reason === "max_tokens" || !content) {
    throw new InvalidModelOutput();
  }
  return content.text;
}
