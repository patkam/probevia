import type { z } from "zod";

export interface ToolCall {
  progress(message: string): Promise<void>;
}

export interface Tool {
  name: string;
  description: string;
  input: z.ZodObject;
  readOnly: boolean;
  run(input: unknown, call: ToolCall): Promise<string>;
}

interface ToolDefinition<Input extends z.ZodObject> {
  name: string;
  description: string;
  input: Input;
  readOnly?: boolean;
  run(input: z.infer<Input>, call: ToolCall): Promise<string>;
}

export function defineTool<Input extends z.ZodObject>({
  readOnly = false,
  run,
  ...definition
}: ToolDefinition<Input>): Tool {
  return {
    ...definition,
    readOnly,
    run: (input, call) => run(input as z.infer<Input>, call),
  };
}

export function toJson(value: unknown): string {
  return JSON.stringify(value, null, 1);
}
