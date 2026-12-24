# Probevia

**English** · [ไทย](README.th.md)

Probevia tests websites in Chrome, Edge, Chromium, Firefox and WebKit. A test is a short YAML file, and every run leaves a report with pictures, video, network traffic and storage. Everything stays on your computer: no account, no telemetry.

There are three ways in, all on the same engine and the same test files:

| For             | Use                                                                        | State       |
| --------------- | -------------------------------------------------------------------------- | ----------- |
| Developers      | The CLI: `probevia run` with YAML or TypeScript tests                      | Works today |
| AI agents       | [MCP server](docs/mcp.md): runs tests and drafts new ones for you to check | Works today |
| QA without code | A desktop app that records tests, for Windows and macOS                    | On Windows  |

![The step editor of the desktop app](docs/images/app-en.png)

![Report of a run in which one of three tests failed](docs/images/report-en.png)

The messages of the CLI and most of the documentation are in Thai. The report switches between Thai and English.

## Install

Windows, in PowerShell:

```powershell
irm https://raw.githubusercontent.com/patkam/probevia/main/install.ps1 | iex
```

macOS 14 (Sonoma) or later, on Apple silicon or Intel:

```sh
curl -fsSL https://raw.githubusercontent.com/patkam/probevia/main/install.sh | sh
```

The script needs no administrator rights. It downloads Node.js if you have none, builds Probevia from this repository, adds `probevia` to your PATH. Tests run in the Chrome or Edge you already have; if you have neither, the script installs Chromium. Run it again to update. [More about installing and uninstalling](docs/install.md) (Thai)

The desktop app for Windows 10 and 11 is one `.msi` file with everything in it, including the `probevia` command. No release is out yet; until then, take the newest build from the `msi` artifact of the [installer workflow](https://github.com/patkam/probevia/actions/workflows/installer.yml), which needs a GitHub account. The file is not signed, so Windows warns you: choose **More info**, then **Run anyway**. [More about the installer](docs/install.md#แอปบน-windows) (Thai)

Probevia is not on npm yet. Once it is, `npm i -g probevia` will do the same for people who already have Node.js.

## Quick start

Open a new terminal, then create a project. This one tests a public practice site made by Playwright; use the address of your own site when you have tried it.

```sh
probevia init my-tests --url https://demo.playwright.dev
cd my-tests
```

`init` creates `probevia.config.yaml`, a test that opens the home page and a login example. Now add a test of your own. Save this as `tests/first.probe.yaml`:

```yaml examples/quick-start/tests/first.probe.yaml
name: Add a task to the list
tags: [smoke]
steps:
  - goto: /todomvc/
  - type: { into: { placeholder: "What needs to be done?" }, text: Buy milk }
  - press: Enter
  - expect: { testId: todo-title, text: Buy milk }
  - screenshot: after adding the task
```

Run it, and watch the browser while it works:

```sh
probevia run tests/first.probe.yaml --headed
```

You see the result of each step. The last line is the path of `report.html`, which opens in any browser. Without `--headed` no window appears, and `probevia run` alone runs every test in `tests/`.

## Write tests

A longer example, from the [demo shop](examples/demo-shop) in this repository:

```yaml examples/demo-shop/tests/product-english.probe.yaml
name: Open a product in English
tags: [product, english]
target: shop-web
steps:
  - goto: /en
  - type: { into: { placeholder: Search products }, text: speaker }
  - click: { role: button, name: Search }
  - click: { role: link, name: Portable speaker }
  - expect: { css: h2, text: Portable speaker }
  - expect: { testId: price, text: 890 THB }
  - click: { role: button, name: Add to cart }
  - expect: { role: status, text: Sold out }
```

These guides are in Thai, with examples that read the same in any language:

- [Every step, locator and check](docs/test-file.md)
- [Steps that several tests share, such as logging in](docs/reusable-steps.md)
- [Test data that can be used only once, such as coupon codes](docs/data-pool.md)
- [Tests in TypeScript](docs/typescript.md)
- [Project settings, environments and secrets](docs/config.md)
- [Reports, pictures, video and network](docs/report.md)

## Run

Probevia is meant to run on your own computer first.

| To                               | Use                                                                |
| -------------------------------- | ------------------------------------------------------------------ |
| Choose tests                     | `probevia run tests/cart`, `--tag smoke` or `--grep "search"`      |
| Choose an environment            | `probevia run --env staging`                                       |
| Use Chromium, Firefox and WebKit | `probevia install-browsers all`, then `probevia run --browser all` |
| Run failed tests again           | `probevia run --retries 2`                                         |

| Exit code | Meaning                                                                 |
| --------- | ----------------------------------------------------------------------- |
| 0         | Every test passed                                                       |
| 1         | A test failed                                                           |
| 2         | A mistake in the config, a test file or the command, or no test matched |

## Use it in CI

CI is optional, and Probevia does not depend on any one service. It writes JUnit XML and needs no display. There are working examples for [GitHub Actions](examples/ci/github-actions.yml), [GitLab CI](examples/ci/gitlab-ci.yml) and [Jenkins](examples/ci/Jenkinsfile), and a [short guide](docs/ci.md) (Thai).

## Contribute

You need Node.js LTS, and pnpm in the version that `packageManager` in `package.json` names.

```sh
pnpm install
pnpm build
pnpm probevia install-browsers auto
pnpm lint
pnpm typecheck
pnpm test
```

`pnpm tauri dev` opens the desktop app and also needs Rust. See the [app guide](docs/desktop-app.md) (Thai).

`pnpm probevia` runs the CLI you just built. Read the [development guide](AGENTS.md) and the [design decisions](docs/adr) (both Thai) before a larger change, and open an issue to discuss it first.

## License

[MIT](LICENSE). The Kanit font is under the [SIL Open Font License](packages/fonts/files/OFL.txt).
