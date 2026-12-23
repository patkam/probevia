declare module "playwright-core/lib/coreBundle" {
  export interface RegistryExecutable {
    directory?: string;
    executablePath(): string | undefined;
    executablePathOrDie(language: string): string;
  }

  const coreBundle: {
    registry: {
      registryDirectory: string;
      registry: { findExecutable(name: string): RegistryExecutable };
    };
  };
  export default coreBundle;
}
