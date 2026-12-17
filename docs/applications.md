# Build an application with Cairn

Cairn owns how an application looks and how its controls behave, and the application owns its data, routing, domain behavior, and platform integration; the [glossary](../CONTEXT.md) defines the terms this guide uses. An application composes Cairn's components and declares what it means, such as a primary action, a collapsible sidebar, or a danger status, and the components choose the presentation from the space and input they measure. Domain views, such as a card that describes one of the application's records, are compositions of Cairn's parts and stay in the application. When a view needs a visual rule Cairn lacks, the rule belongs in Cairn, so every application gains it; see [Develop Cairn](development.md).

## Add Cairn to an application

Add this repository as a git submodule and list its packages as npm workspaces of the application. Build `@cairn/design-tokens` and `@cairn/ui` before the application's own build or typecheck; an application typically runs both from a `build:deps` script. Cairn's test tooling is declared at this repository's root, so an application installs only what the packages need to build.

Import `@cairn/ui/styles.css` and exactly one theme stylesheet at the renderer entry point, then use components from `@cairn/ui`. An unimported theme does not enter the application bundle.

```tsx
import "@cairn/ui/styles.css";
import "@cairn/ui/themes/forest.css";
import { Button } from "@cairn/ui";

export function App() {
  return <Button>Continue</Button>;
}
```

For an application-wide appearance choice and built-in label localization, wrap the application once in `CairnTheme`. Its `appearance` prop accepts `inherit`, `light`, or `dark`; `inherit` follows the system preference. Every color token resolves through `light-dark()`, so portaled overlays follow the same appearance. Its `messages` prop accepts a `Partial<CairnMessages>` dictionary to localize Cairn's built-in accessible labels and defaults (such as sidebar toggles, overflow actions, and outline controls).

## Find a component

The catalog is the reference for every component: run `npm run showcase` in this repository. Each page shows the component's examples beside their source and an API table generated from the public types. An example is written as application code and imports only public entries, so it is the starting point for the same view in an application.

## Declare the navigation

Declare the application's destinations once in `AppShell.Navigation`, as `AppShell.NavItem`, `AppShell.NavAction`, or expandable tree `AppShell.NavNode` rows grouped by `AppShell.NavGroup`; the shell chooses how they appear. An expanded shell docks them as a sidebar. A narrower shell lays up to five icon destinations along a navigation bar, at the bottom edge of a compact upright shell and as a rail beside the content otherwise; more destinations, actions with contextual row controls, or hierarchical `NavNode` trees open as a drawer from `AppShell.NavigationToggle`. `AppShell.NavGroup` supports `collapsible` disclosure sections and a header `action`, `AppShell.NavAction` supports `active`, `trailing`, and hover-revealed `actions`, and `AppShell.NavNode` renders expandable nested trees with per-node `actions`. A group with `placement="end"`, such as one holding Settings, sits at the bottom of a sidebar and last in a bar. A destination's `badge` counts what it holds, such as connected devices.

Pass `ContextMenu.Item` and related parts to the `contextMenu` slot of `AppShell.NavAction`, `AppShell.NavNode`, `Outline.Item`, or `PageBar.Title`. Each trigger covers the destination, outline row, or title itself and leaves nested rows available for their own menus.

`AppShell.NavHeader` and `AppShell.NavFooter` hold content that is not a destination, such as a brand or a `Status`. A sidebar or a drawer shows it and a navigation bar does not, so place there only what the application also shows where the user needs it.

Below the destinations, a subject with several pages of its own, such as a record's overview, settings, and history, links them with `TabNav`, placed in the page bar as `PageBar.TabNav` so the links stay with the title while the page scrolls. Each `TabNav.Link` is a link to one page, and `active` marks the page the user is on. When the views share one page and switch in place, use `Tabs` instead: wrap the page in `Tabs.Root`, put the triggers in `PageBar.TabList`, and the panels in the page's content.

## Lay out a page

Every destination is a `Page`: its `PageBar`, then its `Page.Content`. The page names the measure of its column with `width`, `reading` for prose and settings, `standard` for most pages, `wide` for dashboards, and `full` for content that uses every pixel; the theme sets the gutter and the rhythm between blocks. The bar's title and the content share the column's line. Content that fills the page edge to edge, such as the rows of a pane's list, sits in `Page.Root` after the bar instead of in `Page.Content`. The region around the page scrolls: `AppShell.Main`, a `ListDetail` pane, or an `Inspector` part.

Use `PageBar.Root rowAlignment="pane"` to align the top row to the pane's inset, for example when breadcrumbs belong to the window chrome. A large title below that row still follows the page column.

`PageBar` holds the page's back step (`PageBar.Back`), optional above-title banner (`PageBar.Banner`), title, and subtitle, a `PageBar.Search` for searching the page, its actions, and its tabs. Window-level back/forward navigation uses `AppShell.History`, which stays anchored beside the sidebar toggle in the window chrome strip when the sidebar collapses. Each `PageBar.Action` declares a `priority`, and the bar decides how it shows: primary actions give up their label first, default actions move into More as space runs out, and secondary actions always live there. Where the bar is narrow, the search becomes a button that opens the field across the bar. The title sits inline in the bar's row by default. A page that opens a section of the application, such as a destination in the navigation, the settings, or the list pane of a `ListDetail`, may set `titleDisplay="large"` instead: its title stands large on the content's line below the row, and as the page scrolls it passes under the row, which then shows the title inline. Choose one display for all of an application's section pages: large suits an application that presents content to browse, inline one whose pages are working views. Pages reached from another page, the detail pane, and an `Inspector`'s panel always keep the title inline.

A list with the detail of its selected item is a `ListDetail`; secondary information about the content, such as the selected item's properties, is an `Inspector`. Each fills the region it is given, and each of its parts holds a `Page`. Where the region is expanded the parts sit side by side, and `resizable` lets the user drag the edge between them; where it is not, the list and detail stack and the inspector rises as a sheet.

## Compose a view

For a custom textbox that keeps a text caret and selection while its value is locked, keep `contenteditable="true"` and set `role="textbox"` and `aria-readonly="true"`. Cairn shows a crossed-out pencil pointer, and the textbox handles blocking edits.

Components expose semantic choices rather than visual ones: `variant` for action emphasis, `tone` for status, `size` of `sm`, `md`, or `lg` for controls, and text roles such as `size="label"` for typography. What each choice looks like belongs to the theme. Components accept native attributes and event handlers but no `className` or `style`, so an application's views keep the system's appearance; a needed appearance becomes a semantic variant in Cairn.

Arrange content with `Box`, `Flex`, `Grid`, `Container`, and `Section`. Their spacing props take steps `"0"` to `"9"` of the theme's space scale or CSS lengths, and siblings are separated by the parent's `gap`. Responsive props accept objects such as `{ initial: "1", md: "3" }`, keyed by sm 600px, md 840px, lg 1200px, and xl 1600px, the widths at which `AppShell` also changes its navigation. Inside `AppShell.Main` they measure the main area's width; elsewhere, the window's.

```tsx
import { Badge, Button, Flex } from "@cairn/ui";

<Flex align="center" gap="3" justify="between" wrap="wrap">
  <Badge tone="success">Ready</Badge>
  <Button size="sm">Continue</Button>
</Flex>;
```

Build a page of settings or of a record's properties from `List.Section` groups stacked in a column's `gap`. Each `List.Item` is one row: `leading` holds a status or indicator aligned with row icons, `trailing` holds a value, a status, or the row's own action, `control` holds the select, segmented control, or switch the row labels, and `href` or `onClick` makes the whole row lead onward. A section's `description` explains the group or the consequence of its action. Show code and output with `Code block`, which scrolls inside an overlay scroll region and supports `wrap`, `language`, `lineNumbers`, `maxHeight`, `tone`, `label`, and `actions`.

Choose feedback by how long it lasts and what it describes. `Status` shows the ongoing state of a process or service, such as a connection, and keeps its place while the state lasts. `Badge` labels content: give it a `tone` for a state, such as a record's review state, or a `hue` for a category, such as the application a record belongs to. `Callout` explains a condition the user can still work around, with any `Callout.Action` steps that resolve it, as the first block of the page it affects. When the condition keeps a page from showing its content, such as an unreachable service, the page's content is an `EmptyState` that says why and offers the way out, such as trying again. `toast` announces that something just happened and then leaves, so it never carries a state the user must still see, and a `Dialog` asks for a decision the user must make before going on. A condition of the whole application, such as its connection, is a `Status` in `AppShell.NavHeader` or `AppShell.NavFooter`, and every page it affects explains it in its own content.

Use `Callout.Title` and `Callout.Text` for a condition that needs an explanation. Its actions sit below the text. A titleless Callout can fit an action beside the message and wraps it below in a narrow pane. Put actions in reading and keyboard order and use `priority="primary"` to emphasize the main action. An icon carries the status tone in themes that keep the panel surface neutral.

Regions that scroll, such as the main area of an `AppShell` with `scroll="panes"` or the panes of a `ListDetail`, scroll themselves under an overlay scrollbar, so their content keeps its width as it grows.

Use `Chip` for items such as applied tags or recipients. `onSelect` activates the item, `onRemove` removes it from the current set, and `removeLabel` names that action for assistive technology. These are the capabilities shared by [Material's Input Chip](https://developer.android.com/develop/ui/compose/components/chip#input_chip) and [Primer's Token](https://primer.style/product/components/token/).

Use `Chip inline` when a chip shares a line with text or other compact content. A chip can display a glyph in its `prefix`. When an inline chip has both a prefix and a removal action, the remove button takes the prefix's place on hover or keyboard focus and is visible on touch. Other removable chips show a trailing removal button.

Pass inline content to `Outline.Item` when it has `tags`. The text and chips wrap together, and each chip can move to the following line on its own. For a single-paragraph editor, style its host and editable paragraph as inline boxes so they share the same text flow.

## Connect a host

A package under `packages/hosts/` adapts one host's window chrome.

- `@cairn/host-tauri` exports `tauriDragRegion` (which `AppShell.Root` takes as `windowChrome` or a standalone `TitleBar.Root` spreads) to drag the window through Tauri's script, and a stylesheet the entry point imports after the theme.
- `@cairn/host-electron` exports `electronDragRegion` (which opts drag regions in to CSS `app-region: drag` for `AppShell.Root` `windowChrome` or a standalone `TitleBar.Root`), and `@cairn/host-electron/main` exports `electronWindowOptions` and `bindElectronWindowChrome` to configure Electron's hidden title bar, overlay controls, background color, and system appearance or focus updates from the chosen theme.

Cairn delivers every style through its stylesheets and injects no inline style or script, so a host can keep a strict content security policy such as `default-src 'self'`. Serve the host's own policy in the application's interface tests and fail on a `securitypolicyviolation` event; the tests then load the view under the rules the host applies.

## Check an application

Run `@cairn/lint` in the application. Its ESLint config rejects imports of Base UI and Cairn's internal paths, raw color and absolute length literals, and variables other than `--cairn-*`. Its Stylelint config requires `--cairn-*` semantic tokens for colors and lengths and rejects selectors that target Cairn internals. An exception is disabled per line with a reason after `--`, and a disable that no longer suppresses anything is itself an error.

```js
// eslint.config.mjs
import { appConfig } from "@cairn/lint/eslint";
import tseslint from "typescript-eslint";

export default [
  { files: ["src/**/*.{ts,tsx}"], languageOptions: { parser: tseslint.parser } },
  { files: ["src/**/*.{ts,tsx}"], ...appConfig },
];
```

```js
// stylelint.config.mjs
export { default } from "@cairn/lint/stylelint";
```

## Distribute the fonts

Cairn bundles Inter, Noto Sans SC, HarmonyOS Sans SC, and JetBrains Mono (each theme stylesheet imports only the font families it uses). An application that distributes them retains their attribution and license text in its legal surface; `LegalPage` renders them. The [notices](../NOTICE.md) list the sources.
