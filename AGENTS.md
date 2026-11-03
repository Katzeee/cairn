# Cairn development guidance

Cairn is the shared visual and interaction layer for the React applications built with it. Make reusable UI decisions here so those applications keep one recognizable style, and let each product's character come from its theme. Keep domain models, routing, and persistence in the applications; components receive host data and report user intent through their public contracts. `@cairn/ui` never imports Electron, Tauri, or other host APIs. A package under `packages/hosts/` connects one host's window chrome to Cairn's contracts, such as the title bar tokens and drag region, and prefers the host's own or an established plugin's behavior to reimplementing it.

Cairn and the applications built with it are one team's code, so every decision aims at the cleanest design rather than at compatibility with what exists. When a better structure breaks a public contract, change the contract, migrate every application in the same change, and delete what the old design left behind. Build on what current mainstream engines support, and address a host that falls short when it actually does.

[Develop Cairn](docs/development.md) describes the workspace, the token layers, the catalog, and the checks. [Build an application with Cairn](docs/applications.md) is the contract applications rely on.

## Layers

Each of Cairn's four layers reads only the one below it. Component stylesheets describe structure and state and read `--cairn-*` tokens or variables they declare themselves; `@cairn/lint` enforces this for Cairn's stylesheets and for applications.

A stylistic decision belongs to a theme. Flat cards, shadows only on floating layers, and 32, 40, and 48 pixel controls are forest's values, not rules of the system; another theme may choose large shadows or denser controls. Every value a component draws comes explicitly from the theme: components read contract tokens without CSS fallbacks, and every theme assigns every token. When a component needs a value no token expresses, add a semantic token, or a component token for a decision one component makes, to the contract and assign it in every theme in the same change. A component token holds one value that some theme sets apart from the others; when themes choose between whole drawings of a component, list them in the contract's `componentForms`, draw each in the component's stylesheet, and let the theme name one under `forms`. Components read color only through the contract's purpose-named color tokens and tone roles. Hover, pressed, and selected states use the interaction tokens, links use `link`, primary buttons use `primary`, and brand moments use `brand`, which a theme may set apart from its accent; the accent tone marks state, such as checked controls, the active tab, progress, and counts. Keep every theme complete in both appearances, which the token build enforces, and comfortable to read, which you judge in the rendered catalog.

## Components

Public components declare their own prop types from native element attributes and semantic choices: `variant` for action emphasis, `tone` for status, `size` of `sm`, `md`, or `lg` for controls, and text roles for typography. They never accept `className`, `style`, or `render`, and never expose Base UI types. Behavior props follow native attributes: `disabled`, `required`, `readOnly`, `invalid`, `value` / `defaultValue` / `onValueChange`, and `open` / `defaultOpen` / `onOpenChange`. Compound components expose parts as `Name.Part`. An icon prop takes an `IconGlyph`, any SVG icon component, so the application chooses its icon library; Cairn's own controls draw `lucide-react`, whose stroke style the themes are tuned for. Base UI provides the interaction primitives; WAI-ARIA APG decides keyboard behavior. Cairn's own composition positions a component through a wrapper element, never by styling the component from outside.

Applications cannot style, so every visual element they need comes from Cairn; the choice is only how general to make it. Decide by kind:

- An **atom** is a visual unit without domain meaning, such as a status indicator, a count, or a separator. It belongs in Cairn once established design systems ship it as a general-purpose component, part, or prop; a component present in one of their apps, or restricted to one domain, is no evidence. A missing atom makes applications misuse its neighbours, such as a badge or a toast standing in for a status.
- A **pattern** composes several parts into one interaction, such as a banner, a wizard, or a filtered list. Its API risks fitting its first use case, so it belongs in Cairn once counterparts establish it or a second application needs it; until then, compose it in the application.
- A **domain view**, such as a card describing one of the application's records, stays in the application as a composition of Cairn's parts.

When a view needs a visual rule Cairn lacks, even for one application, add the smallest general capability that expresses it, such as a token, a variant, a slot, or an atom.

Shape the API from **counterparts**: Apple's and HarmonyOS's systems, and for web-only patterns, Material, Polaris, or Primer. Name at least two and match the **capability** they share: the responsibility, the behavior users rely on, and how it adapts to space and input. Where Cairn already expresses the same meaning, reuse its name and form, as `PageBar.Action` and `Callout.Action` share `priority`. Express the capability in React and web idiom, the way Cairn's other components do, never in one framework's syntax: SwiftUI's toolbar modifiers become compound parts, and its `ToolbarSpacer` becomes the parent's `gap`. One responsibility has one home. When a proposal overlaps an existing component, merge them or move the responsibility, and delete what is left.

Applications declare intent, and components choose the presentation. A prop names a responsibility, a priority, or a relationship, such as a primary action, a collapsible sidebar, or a modal task; the component presents it from conditions it can measure: the space its region gets, the region's shape, the input modality, and what the host provides, such as window-control insets. No component branches on a platform name, so a narrow desktop window and a phone of the same shape get the same layout, and only host-provided chrome differs.

A region whose size the layout imposes, such as a pane or sidebar, scrolls through the internal `ScrollRegion`, whose overlay scrollbar leaves the content's width independent of overflow. The document keeps the platform scrollbar and its reserved gutter.

Every style reaches the page through Cairn's stylesheets, so components run under a host's strict content security policy. A Base UI part that would inject a style element runs inside `CSPProvider disableStyleElements`, with the rule it needs in Cairn's stylesheet.

Keyboard behavior is expressed as component actions with a default key table, as the suggestion list does. Key handlers resolve keys to actions, ignore input while composition is active, and let unhandled keys propagate, so an application-level command layer can bind or override them later.

## Catalog

Each component has an entry in `packages/ui/src/catalog/registry.ts` naming its documented exports and examples. An example is one file under `catalog/examples/<component>/<name>.tsx` that exports a default component and imports only from `react`, `lucide-react`, or `@cairn/ui`. The catalog renders that file and shows the same file as its code, so write the example as the code an application would write. Register an example whose layout depends on the viewport with `responsive()` when its content sets the height, or `screen()` when it fills the screen; the catalog then renders it in a resizable iframe at Cairn's breakpoints. API tables are generated from the public entries.

## Tests

A test earns its place by catching a **silent regression**: a break the author of a change would miss while reviewing that change in the catalog. Appearance, layout, example copy, and the catalog's own tooling break on sight, so review in the rendered catalog covers them. Silent regressions surface only after a particular sequence, timing, or host update, or far from the code that caused them: keyboard and IME routing, pointer targets hidden behind other layers, focus across asynchronous host updates, and state or event wiring an application relies on that the catalog does not exercise.

Before writing a test, name the plausible change that would break the behavior and the Cairn code at fault. The test fails on that break and keeps passing through any other change, including a redesign of the markup or styles. Write pure rules as unit tests and reach for the browser only when the behavior itself depends on focus, selection, pointer input, or layout. Cover each branch once, at the layer that owns it; behavior Cairn forwards from native elements or Base UI is tested upstream. Token generation, lint rules, public entry boundaries, and catalog registration each keep their single validation step.

When revising tests, delete any test that names no silent regression. Test count carries no value.

## Complete a change

Keep a public component's implementation, export, stylesheet, registry entry, and examples consistent, and apply the test criteria above to behavioral changes. For a token or theme change, the token build passes its contract check and every theme renders in both appearances on the catalog's foundation pages. When a contract applications rely on changes, update [the application guide](docs/applications.md), and `@cairn/lint` and its tests for a rule they must follow.

Choose verification from the affected behavior: run relevant existing tests for logic changes, and inspect affected catalog examples for presentation changes. Run typecheck and lint for code changes; use the full test suite for shared infrastructure, package boundaries, broad behavioral refactors, or changes to test discovery and execution. Documentation-only changes need a consistency review. Report the checks actually run and any unverified behavior, and keep documentation claims aligned with the current public API and build setup.

## Read when relevant

When naming a component, part, or prop, or writing about one, use the terms in [the glossary](CONTEXT.md), and add a term there as it settles. For theme definitions, generated CSS, or fonts, read [the design-tokens guide](packages/design-tokens/README.md).
