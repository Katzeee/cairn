# Cairn

Cairn is the design system shared by a family of applications: it owns how their interfaces look and behave, while each application owns its data and domain. This glossary fixes the words used when designing Cairn and building applications with it.

## Language

### Systems and applications

**Application**:
A product built with Cairn that supplies its own data, routing, domain behavior, and platform integration.

**Host**:
The runtime that presents an application's web interface, such as Tauri, Electron, a browser, or an embedded web view.
_Avoid_: Platform, when a window's shape is meant.

**Theme**:
A complete assignment of Cairn's semantic tokens that gives an application its character.

**Counterpart**:
A component, part, or prop that an established design system ships for general use and that matches a Cairn capability.
_Avoid_: Reference app, a product that merely contains a similar element.

### Kinds of capability

**Atom**:
A visual unit without domain meaning, such as a status indicator, a count, or a separator.

**Pattern**:
A composition of several parts into one interaction, such as a banner, a wizard, or a filtered list.

**Domain view**:
An application's composition of Cairn's parts that describes its own records, such as a card for one connected application.

### Navigation

**Navigation**:
An application's set of top-level destinations, declared once and presented according to the space the shell has.
_Avoid_: Navbar, tab bar, sidebar, as names for the whole.

**Destination**:
One place the navigation leads to, with a label, usually an icon, and optionally a badge.

**Sidebar**:
The presentation of the navigation as a column docked beside the content, with group labels, header, and footer.

**Drawer**:
The presentation of the navigation above the content, opened on request, where the shell is too narrow to dock a sidebar.
_Avoid_: Overlay sidebar, hamburger menu.

**Navigation bar**:
The presentation of a few destinations as icons with labels, along the bottom edge of a compact shell or as a rail beside the content.
_Avoid_: Tab bar, bottom tabs.

**Rail**:
A navigation bar placed as a narrow column beside the content.

**Page**:
One destination's content: its page bar, then its blocks, on a column whose width the page names. A pane of a list and detail or an inspector holds a page of its own.
_Avoid_: Screen, view, for the destination's content.

**Page bar**:
The top of a page: a row that holds its back step, title, search, and actions, and below it the tabs. A large title stands below the row and passes under it as the page scrolls.
_Avoid_: Navigation bar, title bar, header.

**Tabs**:
Peer views of one subject within a page, switched in place.
_Avoid_: Tab bar, for top-level destinations.

**Tab navigation**:
Links to the sibling pages of one subject, each its own address, such as a record's overview and settings.
_Avoid_: Tabs, for links that change the page; navigation, which means the application's destinations.

### Content

**Inspector**:
Secondary information about the content, such as the selected item's properties, beside it where there is room and over it as a sheet where not.
_Avoid_: Panel, which names the surface of menus and popovers; sidebar, which holds destinations.

**Chip**:
A compact representation of an item such as a tag, recipient, or selected option, which can be activated or removed when the application allows it.

**Inline chip**:
A chip that shares a line with surrounding content, such as a tag on an outline row.

**Row**:
One entry of a list: a title with an optional description, and at its trailing edge a value, a status, an action of its own, or the control it labels. A row that opens something acts as a whole.
_Avoid_: Cell, list tile.

**List section**:
A titled group of rows on one surface, explained below its rows, such as a group of settings or the properties of a record.
_Avoid_: Settings group, card, for the grouped surface.

### Actions

**Action priority**:
An action's importance among its peers: primary, default, or secondary. Each component presents it in its own way, such as a page bar keeping a primary action's label or a callout emphasizing it.
_Avoid_: Placement, emphasis, variant, for this importance.

### Feedback

**Status**:
The ongoing state of a process or service, such as a connection, shown for as long as the state lasts.

**Badge**:
A passive label attached to content that describes its state or category.

**Hue**:
A color without meaning that tells categories apart, such as labels or authors.
_Avoid_: Tone, which carries state; color, which names any token.

**Destination badge**:
A count shown on a destination, such as unread messages or connected devices.
_Avoid_: Trailing text, notification dot.

**Callout**:
A message about a condition, with the steps that resolve it, shown as the first block of the page it affects.
_Avoid_: Alert, notice, banner.

**Toast**:
A brief announcement that something just happened, which leaves on its own.
_Avoid_: Status, for a state the user must still see.
