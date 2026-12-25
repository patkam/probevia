export interface Schema {
  $ref?: string;
  type?: string | string[];
  description?: string;
  properties?: Record<string, Schema>;
  required?: string[];
  items?: Schema;
  anyOf?: Schema[];
  allOf?: Schema[];
  enum?: unknown[];
  const?: unknown;
  additionalProperties?: boolean | Schema;
  definitions?: Record<string, Schema>;
  $defs?: Record<string, Schema>;
}

export interface Field {
  name: string;
  type: string;
  required: boolean;
  description: string;
}

export interface StepReference {
  kind: string;
  description: string;
  type: string;
  fields: Field[];
}

export interface OptionReference {
  flags: string;
  description: string;
  choices: string[];
}

export interface CommandReference {
  name: string;
  usage: string;
  description: string;
  options: OptionReference[];
}

export interface ToolReference {
  name: string;
  description: string;
  fields: Field[];
}

const locatorKeys = ["role", "label", "placeholder", "text", "testId", "css"];
const stepExtras = ["timeout", "enabled", "thumbnail"];

export class SchemaReader {
  readonly #definitions: Record<string, Schema>;

  constructor(root: Schema) {
    this.#definitions = { ...root.definitions, ...root.$defs };
  }

  open(schema: Schema): Schema {
    if (schema.$ref) {
      const name = schema.$ref.replace(/^#\/(definitions|\$defs)\//, "");
      const found = this.#definitions[name];
      if (!found) throw new Error(`ไม่พบ ${schema.$ref} ใน schema`);
      return this.open(found);
    }
    const [only] = schema.allOf ?? [];
    if (!only) return schema;
    const { allOf: _, ...own } = schema;
    return { ...this.open(only), ...own };
  }

  #choices(schema: Schema): Schema[] {
    const { anyOf } = this.open(schema);
    return anyOf ? anyOf.flatMap((item) => this.#choices(item)) : [schema];
  }

  #objects(schema: Schema): Schema[] {
    return this.#choices(schema)
      .map((item) => this.open(item))
      .filter((item) => item.properties);
  }

  isLocator(schema: Schema): boolean {
    const objects = this.#objects(schema);
    const main = objects.map(({ required = [] }) => required.join());
    return (
      objects.length === locatorKeys.length &&
      locatorKeys.every((key) => main.includes(key)) &&
      objects.every(({ properties = {} }) => !("visible" in properties))
    );
  }

  #isJson({ $ref }: Schema): boolean {
    return (
      $ref !== undefined && JSON.stringify(this.open({ $ref })).includes($ref)
    );
  }

  #types(schema: Schema): string[] {
    if (this.#isJson(schema)) return ["json"];
    if (this.isLocator(schema)) return ["locator"];
    return this.#choices(schema).flatMap((choice) => {
      const item = this.open(choice);
      if (item.const !== undefined) return String(item.const);
      if (item.enum) return item.enum.map(String);
      if (item.items) {
        const inner = this.typeOf(item.items);
        return inner.includes(" ") ? `(${inner})[]` : `${inner}[]`;
      }
      return item.type ?? "object";
    });
  }

  typeOf(...schemas: Schema[]): string {
    const types = schemas.flatMap((schema) => this.#types(schema));
    return [...new Set(types)].join(" | ");
  }

  fields(schema: Schema, prefix = ""): Field[] {
    const objects = this.#objects(schema);
    const names = [
      ...new Set(objects.flatMap((item) => Object.keys(item.properties ?? {}))),
    ];
    return names.flatMap((name) => {
      const uses = objects.flatMap((item) => item.properties?.[name] ?? []);
      const [first = {}] = uses;
      const field: Field = {
        name: `${prefix}${name}`,
        type: this.typeOf(...uses),
        required: objects.every((item) => item.required?.includes(name)),
        description:
          uses
            .map((use) => use.description ?? this.open(use).description)
            .find(Boolean) ?? "",
      };
      return [field, ...this.#inside(first, field)];
    });
  }

  #inside(schema: Schema, { name, type }: Field): Field[] {
    if (type.includes("locator")) return [];
    const { additionalProperties } = this.open(schema);
    if (typeof additionalProperties === "object") {
      return this.fields(additionalProperties, `${name}.<name>.`);
    }
    return this.fields(schema, `${name}.`);
  }
}

export function describeTest(root: Schema) {
  const reader = new SchemaReader(root);
  const variants = reader.open(root.properties?.steps?.items ?? {}).anyOf ?? [];
  const [, click = {}] = variants.map((item) => reader.open(item));
  const steps = variants.map((variant): StepReference => {
    const { properties = {} } = reader.open(variant);
    const kind = Object.keys(properties).find(
      (name) => !stepExtras.includes(name),
    );
    const action = properties[kind ?? ""] ?? {};
    return {
      kind: kind ?? "",
      description: reader.open(action).description ?? "",
      type: reader.typeOf(action),
      fields: [
        ...(reader.isLocator(action) ? [] : reader.fields(action)),
        ...reader
          .fields(variant)
          .filter(
            ({ name }) =>
              !name.startsWith(kind ?? "") && !stepExtras.includes(name),
          ),
      ],
    };
  });
  const extras = reader
    .fields(reader.open(variants[0] ?? {}))
    .filter(({ name }) => stepExtras.includes(name));
  const test = Object.keys(root.properties ?? {}).flatMap((name) => {
    const { properties = {}, required = [] } = root;
    const property = properties[name] ?? {};
    const isSteps = ["steps", "beforeEach", "afterEach"].includes(name);
    return [
      {
        name,
        type: isSteps ? "step[]" : reader.typeOf(property),
        required: required.includes(name),
        description: reader.open(property).description ?? "",
      },
      ...(name === "data" ? reader.fields(property, "data.") : []),
    ];
  });
  return {
    test,
    steps,
    extras,
    locator: reader.fields(click.properties?.click ?? {}),
  };
}

export function describeConfig(root: Schema): Field[] {
  return new SchemaReader(root)
    .fields(root)
    .filter(({ name }) => !name.startsWith("environments.<name>.settings."));
}

export interface CommandLike {
  name(): string;
  usage(): string;
  description(): string;
  commands: readonly CommandLike[];
  options: readonly {
    flags: string;
    description: string;
    argChoices?: string[] | undefined;
  }[];
  registeredArguments: readonly {
    name(): string;
    description: string;
    argChoices?: string[] | undefined;
  }[];
}

export function describeCommands(
  command: CommandLike,
  parents: readonly string[] = [],
): CommandReference[] {
  const path = [...parents, command.name()];
  if (command.commands.length > 0) {
    return command.commands.flatMap((child) => describeCommands(child, path));
  }
  return [
    {
      name: path.join(" "),
      usage: `${path.join(" ")} ${command.usage()}`,
      description: command.description(),
      options: [
        ...command.registeredArguments.map((argument) => ({
          flags: argument.name(),
          description: argument.description,
          choices: argument.argChoices ?? [],
        })),
        ...command.options.map((option) => ({
          flags: option.flags,
          description: option.description,
          choices: option.argChoices ?? [],
        })),
      ],
    },
  ];
}

export function describeTools(
  tools: readonly {
    name: string;
    description?: string | undefined;
    inputSchema: unknown;
  }[],
): ToolReference[] {
  return tools.map(({ name, description = "", inputSchema }) => {
    const schema = inputSchema as Schema;
    return {
      name,
      description,
      fields: new SchemaReader(schema).fields(schema),
    };
  });
}

export function textsIn(value: unknown): string[] {
  if (Array.isArray(value)) return [...new Set(value.flatMap(textsIn))];
  if (typeof value !== "object" || value === null) return [];
  return [
    ...new Set(
      Object.entries(value).flatMap(([name, item]) =>
        name === "description" && item ? [String(item)] : textsIn(item),
      ),
    ),
  ];
}
