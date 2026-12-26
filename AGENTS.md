# Repository Guidelines

## Project Structure & Module Organization

The application is a dependency-free browser frontend in `ui/`. `ui/index.html` contains the main UI, inline styles, state management, webhook requests, localization, consent handling, and responsive behavior. Keep `privacy-policy.html` and `terms.html` aligned with consent-facing changes. The root JavaScript utilities (`webhook-check.js` and `run-check.mjs`) support webhook diagnostics; n8n workflow helper code and prompts live under `Part_1/` and `Part_2/`. Reference material is under `RAG/`, and the UI is deployed directly from `ui/`.

## Build, Test, and Development Commands

- `ui-start.cmd` serves the UI locally.
- `ui-build.cmd` increments the application version and prepares asset URLs directly in `ui/`.
- `ui-deploy.cmd` uploads `ui/*` using the target configured in `.env`.
- `build-deploy.cmd` runs the existing build and deployment workflow.

There is no package manifest or automated browser test suite in this repository. For frontend changes, inspect the page at desktop width, at 640px or below, and at 400px or below. Check JavaScript syntax and run `git diff --check` before handoff.

## Browser Testing Instructions

On a fresh site load, the consent overlay is expected. Accept the agreement yourself before testing the page; never wait for the user to click the consent button. Then verify mouse, keyboard, and touch-oriented interactions as relevant. Preserve consent behavior and its localStorage state unless the requested task explicitly changes it.

## NeuralDeep limits API

- Use the selected provider's credentials for the read-only limits request. Example `GET https://api.neuraldeep.ru/v1/limits` with `Authorization: Bearer $NEURALDEEP_API_KEY`. See the [NeuralDeep limits API reference](https://neuraldeep.ru/docs/limits-api). The UI links to the NeuralDeep account overview and billing pages.

## Proxy health contract

Validate `/health` against service `universal-http-proxy` and status `ok`. After an actual relay response, recheck health when the shared proxy indicator is not connected; keep upstream API status separate from proxy availability. Universal HTTP Proxy 1.1.0+ accepts all browser origins; do not suggest origin allowlists, origin prompts or --allow-origin. Troubleshooting should check the actual port, proxy version and browser local-network permission.

## Configuration

All configurable settings and defaults must be declared only in the `CONFIGURABLE DEFAULTS` block at the top of `ui/index.html`. Other files consume these settings and must not introduce independent configurable defaults. `CFG_PANEL_LAYOUT_ORDER` defines both the initial window mode (first entry, unless a saved browser preference exists) and the switching order.

## Coding Style & Naming Conventions

Keep the site's UI vertically compact. Match navigation and lab bars to the standard 34px application header; use small headings, buttons, progress indicators, and form fields with modest spacing. Avoid oversized hero titles and tall cards or controls. Prefer collapsible detail/answer sections for long content, while retaining readable text and usable controls on mobile.

Match the existing inline HTML/CSS/JavaScript style in `ui/index.html`: two-space indentation, compact DOM helpers, CSS custom properties for theme colors, and `CFG_` prefixes for configuration constants. Reuse existing components and variables instead of introducing a framework or external dependency. Keep mobile rules near the existing responsive media queries.

- The RAG «Проверить подключение» button checks readiness with GET `/readyz` and reads the responding Qdrant instance version with GET `/`. Display both results in the reserved connection status and record both requests in the connection log. Collection loading belongs to the collection section's own controls.

## Connection layout

- Match the OpenAI API settings window's outer inset to the RAG window at desktop and mobile widths. Keep the embeddings documentation link in RAG, where the embedding provider appears above the Qdrant provider. Preserve the existing RAG connection grids.
- Use the shared panel header from RAG for «OpenAI API · Управление провайдерами». Label the inventory «Провайдеры» and separate its compact table from the 2×2 editor with a horizontal rule. Store each provider's API key separately. Show a masked key in the provider table, such as `sk-****HICw`, and put a copy button beside it to copy the full key on demand. Keep API key fields masked and omit reveal controls. Put the limits disclosure inside the same provider panel below the editor. Show structured quota values, place an independent per-provider `use Proxy` for limits beside «Обновить», and place the shared `view logs` trigger to the right of the refresh controls. Keep the full masked request and response, including pending and failed requests, in the in-memory popup. Give agent settings a separate heading.

- Restore the active Qdrant profile, REST URL, API key, proxy flag, and collection across browser tabs. A request that leaves profile fields unchanged must not overwrite previously saved profile settings.

- Resolve OpenAI API provider references by stable ASCII profile ID. Expose connection data to application code as `url` and `api_key` for that ID, and keep the API key masked in diagnostics. Edit the display name in the provider form. In RAG show the selected provider URL read-only, keep its key out of the visible form, and open the shared provider editor with the gear.
- Show compact remaining/total figures for the chat session and requests per minute in the provider limits header. Put thin remaining-quota bars beneath the figures with a softly red consumed segment on the right. Keep refresh and `view logs` in the limits heading and display the exact request URL beside the independent limits proxy toggle. «Подключиться» checks the model endpoint and refreshes limits while leaving the model picker closed.
- OpenAI API provider pickers in RAG and Chat use the same saved profiles. Do not add a separate Custom option. Reserve space for conditional notices and statuses, including «Этот профиль используется в Chat.», so showing or hiding them never moves nearby controls.

- In RAG model settings, place `only Embeddings` directly below the `Список моделей (N)` caption in the left column. Keep the scrollable model field in the right column. Loading must preserve the controls' positions and the model field's dimensions. If a layout instruction is ambiguous, ask which element and position the user means before changing it.

- Connection settings use a strict 2×2 grid on wide screens: provider/profile and URL in the first row, API key and connection/resource controls in the second. Align the top and bottom edges of corresponding inputs and buttons across columns. Help icons and log links are centered on the control row. Status text sits below the controls and must not shift their alignment. At narrow widths, stack the cells in their existing order. Verify alignment with browser element coordinates as well as screenshots after changing these panels.

## Shared UI consistency

- Use AppDialog.ask for questions and text input, and AppDialog.remove for deletion confirmations. Reuse InventoryTable for table removals. Do not call browser confirm, alert or prompt. Use the same switch and slider controls for function settings and overrides.
- In «Управление ИИ-агентами», reuse the provider inventory row component before the selected agent's form. Prioritize URL and model in the agent table and abbreviate a provider name that does not fit using its first eight and last six characters. Show the provider URL in muted text in the form. Keep provider connections and agent request parameters in separate stored records. Use the agent's provider reference and model in model loading, chat requests, and tool continuations. Keep the provider inventory selection independent of the selected agent. Supply one protected built-in agent and protect built-in providers from deletion. Use the shared Default / Custom switch for built-in names and each agent's provider and model. Keep disabled action buttons visually quiet on hover. Use the shared InventoryTable component for removal in provider, agent, and comparable tables. Center its confirmation dialog in the viewport. Confirm provider and agent removal with the Delete button alone. After confirmation, strike through the row and replace its action icons with Undo, a numeric five-second countdown, and a shrinking progress bar inside the same cell. Use a soft red tint for the pending row and its countdown bar. Give Undo a restrained green highlight. Keep a separate timer for each row and retain the saved records and credentials until its timer expires.

- Text within a block must use a font size at or below that block's heading. Use smaller typography for nested labels such as «Опции тарифа». Separate adjacent blocks with the shared section divider and consistent space on both sides. Use a distinct heading above each detail grid and shared row and column gaps between fields. Mark the detail section opened from an inventory table with a clearly visible separator. Use a single parent-panel background for the inventory section, selected-item editor and limits, without additional tinted cards. Run section dividers to the outer panel edges; keep table frames, selected-row accents and individual controls styled. Use the singular item name as the editor heading, with the same typography and accent as the inventory heading (Providers → Provider; Manage AI agents → AI agent). Keep the existing field and Default / Custom controls beside that heading. Apply this shared pattern to equivalent inventory/detail sections. The selected OpenAI API provider editor starts with its fields after the horizontal divider. Put the OpenAI API description link after «Провайдеры» and align «+ Добавить» to the right of that header row. Use the same section divider before provider limits.
- Place provider copy and delete icons in every provider row's actions column. Distinguish disabled actions visually. Use the same collapsible header and gear as RAG, and show each provider's connection indicator in its table row. The OpenAI API heading uses the same status dot as RAG, green when at least one current provider is verified and grey otherwise. Keep their labels, keyboard behavior and existing protections. Put the «+ Добавить» action beside the inventory heading.

- Reuse the inventory table row spacing, current-row highlight, selectable names, and row selection behavior for comparable lists such as OpenAI API providers and RAG collections. Keep the selected item's details in the existing form or panel and reuse the compact profile selector for providers and agents. Preserve text selection and independent row actions. Use the same spacing for the shared 2×2 connection grids and stack the cells in order on narrow panels.
- Show tariff options at the top of the provider limits results as an always-visible block.

- Give headings of equivalent panels and blocks the same typography, spacing, and frame across the site. Reuse shared heading classes and components, including the primary title and muted subtitle pattern used by RAG and OpenAI API, before adding styles for a new panel.

- Keep UI text selectable throughout the application, including tab captions. Selecting text within a tab must not activate it.
- Keep layout stable when transient labels, statuses, progress, notices, or validation messages appear, change, or clear. Use space reserved in all states or an out-of-flow surface. Never insert a status row that moves nearby controls. Verify element coordinates during pending, success, and failure states.
- Keep editable document metadata visible in the form and give it, text fields, and embedding model pickers standard help controls. Avoid duplicate headings and standalone explanations in semantic search. Put search scope in the query help and show the result area after a search.
- Label the selected collection settings tab «Параметры». Put editable vector and collection fields first and synchronize their changes immediately with the editable JSON request below. Read the server configuration again after applying changes.
- In «Добавить коллекцию», reuse the shared embedding model picker and dimension check above «Новая коллекция». The dimension field help points to that check. Lay out the «Новая коллекция» fields in two columns when space permits, with name and dimension first, followed by metric and vector name. Stack them in that order on narrow panels. Match the width, edges, and legend style of the two panels and keep field explanations in the help controls. In shared embedding settings, order the model picker, check button, dimension result, and copy control. Emphasize the numeric result and copy only the number.
- In «Добавить», show the target vector with its dimension and distance metric. Create a separate named dense vector from «Параметры» on supported Qdrant instances. Keep its dimension and metric fixed after creation, and guide users to a new collection if the existing schema uses an unnamed vector.
- In the collection header and table, format named vectors as `name (dimension · metric)` and separate multiple vectors with a comma. For an unnamed vector show only `dimension · metric`.
- Allow collection tabs to be reordered live with a dedicated drag handle at the far right and remember their order. Place the standard help control immediately after the tab caption, before auxiliary actions.
- In collection headers, show vector size and metric alongside the other metadata. Keep document cards compact and show the text once. Use low-emphasis icon buttons for collection actions and compact summaries for JSON viewers.
- In «Добавить», place one shared settings block above the source switch for text and files. Both sources use the same model, target vector, chunk length, overlap, and batch size. Use the same settings block style for document editing. Show each queued filename once with its size and a labelled remove icon. Add later file selections and direct HTTP(S) downloads to the same queue. Apply the same format, size, and count limits to both sources. After a successful import, refresh the document list and exact count with a fresh request deadline. Keep the file tab open, show the file and fragment counts by the upload button, and point to the «Документы» tab. Fetch URLs from the browser without credentials or a proxy and keep their query strings out of metadata and logs. Assign new document IDs automatically. Label manually entered metadata optional and keep it in the text source.
- Keep «По ID» as one tab with one lookup field and document and point JSON modes. Provide clear controls for ID lookup, semantic search, collection search, and the request journal's URL filter. Preserve the operation settings when clearing a search.
- Give RAG collection tasks dedicated tabs for browsing, adding documents, lookup and editing by ID, semantic search, collection parameters, indexes, and snapshots. Put model, vector selection, and the relevant prefix in the operation that uses them. For adding and editing, prepend the document prefix to each fragment sent for embedding. For semantic search, prepend the query prefix to the search text. Preserve the original document text and the literal prefix, including trailing spaces. Offer horizontal and vertical tab layouts and remember the user's choice.

- Use only the selected collection name in the static RAG collection heading. Keep it and its metadata on one compact line when they fit and wrap whole parameter/value pairs on narrower panels. The heading has no collapse control. Show the selected collection content while the panel is visible.

- A tab that displays a list uses the label «Название (N)» followed by the standard help icon. Show «(…)» while the total is unknown and «(0)» for a confirmed empty list. The count refers to the whole list, not the current page. Place an available refresh action inside the tab outline, as in «Коллекции (2) ?». Avoid a duplicate title and refresh toolbar above the list.

- Record each user-approved UI rule here and state in the handoff how it was interpreted and what was recorded.
- All tabs use the same visual style across the UI, including their active and inactive states, unless the user explicitly requests an exception for a specific tab. If it is unclear whether a tab should follow the shared style or have a unique look, ask before changing it.
- Reuse the shared tab component for any switch between sibling content panels, including nested groups such as «Из текста» and «Из файла» in RAG. Keep the same outline, active and inactive states, full click area, and keyboard navigation. Apply the same reuse principle to other controls that serve the same purpose.
- Highlight the entire tab outline on hover. The frame, label, and internal gaps all activate the tab. Help, refresh, and log controls inside the outline keep their own actions.
- Keep the RAG collection table compact and use one help control for the collection column and its filter. Open its filter from a compact search icon without resizing the table. Keep the labelled editing, snapshot, and deletion buttons in the rightmost column and pin that column during horizontal scrolling. Deleting a collection requires the exact phrase `удалить <collection name>` in a confirmation dialog.
- In RAG, inactive tabs use the original «Коллекции» style: a visible border on the top and sides, transparent background, and a shared bottom baseline. Apply the same outline to every inactive tab. The «Коллекции» refresh control belongs inside its tab outline. Keep the active tab's accent fill and underline.

- Preserve the site's established styles for parameter/value pairs, JSON viewers, panels, tabs, dropdowns, buttons, and help popovers. Reuse existing components, CSS classes, typography, colors, spacing, and interaction patterns before adding a new style. Present the same kind of element consistently across pages; avoid page-specific visual variants without a functional reason.
- Show RAG document creation errors next to «Создать документ» in a reserved, wrap-capable status area. Keep collection refresh feedback next to the cluster tabs and show the collection total in the «Коллекции (N)» tab.
- Display metadata (IDs, status, model, counts, timing and similar parameters) as the standard labelled parameter/value pairs. Keep artifact hierarchy explicit: collection operations belong inside their collection, and sibling operations use the same tab style. A document-list tab starts with the list; creation/import actions belong in their own clearly named place.

- Use one continuous progress-bar animation for removal with Undo, including inventory rows, single-message deletion, chat clearing, and resetting custom parameters. Drive each bar from its own Undo deadline so rerendering preserves elapsed progress.
- After clearing Chat, offer Undo with a ten-second countdown in the shared popup style. Keep the cleared transcript in memory during that window and restore it ahead of any new messages, including its original Debug views and message controls.

- Use the shared three-second Undo with a countdown and progress bar for removing any saved Custom value. Restore the prior display mode and saved value for the same provider, agent, or RAG collection.
- Use a shared accent and name typography to connect a selected inventory row to its detail panel. Give both the same thin, muted left marker and use closely related background shades. Apply the same visual connection wherever a selected item is repeated, including the model dropdown and its metadata heading.
- Treat the provider model picker as a browse-and-filter catalog and keep model selection in agent settings. When the edited provider matches the active agent’s provider, show that agent’s model in the closed catalog after reload. Render supported model capabilities as aligned icons in model dropdowns and reuse the header SVGs for chat, tools, and embeddings (RAG). Show unknown capabilities separately and expose the full masked metadata in a JsonViewer popup. Allow two seconds to move the pointer from the model row into the popup. Pin it only through the info control or its keyboard shortcut and dismiss pinned popups on an outside click, including across workspace panels.

## URL request visibility

- Style the shared view logs filter with the site input and compact clear-filter and close icon buttons. Give both buttons accessible labels and retain the same look in all log hosts.

- Open RAG logs as compact collapsed rows ordered by action label, HTTP method, URL, HTTP status, response duration, and request timestamp within each row. Limit the action label to eight characters and expose the full action and request purpose in its tooltip. Preserve the actual HTTP status when validation fails in the application, and show the validation issue separately. Render standard HttpDebug request and response sections only in expanded rows. Filter by any URL substring and show all requests when the filter is empty. Document logs include automatic loads, refresh, and pagination.

- Use the same shared trigger and popup styling for every `view logs`. Place one RAG collection journal link at the far right of the cluster tab row, outside the tab outlines. It includes the latest inventory refresh and requests for the selected collection, including automatic loads, document operations, vectorization, indexes, configuration, and snapshots. Open it with the URL filter empty.
- Keep `view logs` open when the surrounding page scrolls. Provide a close button and support Escape. Preserve token usage counters and their detail objects when masking credentials in HTTP logs.
- Show the full top-level `sessionId` from the JSON request body in Chat Webhook Debug. Keep normal masking for credentials, headers, query parameters, response bodies, and other log views.
- In Chat Debug, show the Response section from the start of the request. Display the literal `N/A` while the response body is unavailable, and use JsonViewer as soon as a body is present.

- Every outgoing URL request must record the request before sending and then its response or network error. Provide a compact control to inspect these records, including pending and failed requests. For collection operations use the shared collection journal in the header. Show method, URL, HTTP status, and timing as standard labelled parameter/value pairs; show request and response JSON with the shared JsonViewer. Mask credentials and secrets in headers and echoed responses, and keep diagnostics in memory rather than persistent storage.

- Render the full HTTP exchange everywhere through `HttpDebug.record` (`ui/http-debug.js` and `ui/http-debug.css`), including Chat Debug and RAG logs. Keep the same request/response markup and styles across hosts. Hosts can set data and the initial expanded state. Show the request start date and time in the exchange heading when available. Use the same 34px header for requests and responses in every host, including Chat and RAG. Put bold method and URL in the request header without labels. Use «Response» for the response header. Put the respective HTTP headers toggle in each header and omit source badges. Mask secrets and use JsonViewer only for actual bodies. GET/HEAD requests have no body or JSON view. RAG connection settings show only Connect, the standard help control, and `view logs`; the popup shows the three latest requests, never an inline journal or a duplicate collection list.

## JSON presentation

- In RAG, configure content and metadata keys per Qdrant REST URL and collection. Reuse the shared Default / Custom control for each key. Put n8n configuration examples in the corresponding field help popovers. Read legacy payloads without migrating them. Load vectors on demand in Point JSON and shorten arrays only in the display. Show at most four items per collapsed array. In text mode, place the array control after the opening bracket and repeat it after the last item when expanded. Place the ID and JSON copy actions immediately after the point ID. Copy actions always use the full original data.

- Show selected RAG model metadata beside the model list with the shared JsonViewer. Compact styling may reduce spacing and font size while preserving syntax colors and expand/collapse controls. Keep the viewer within the panel and scroll long content internally.

- Always render read-only JSON using the shared site `JsonViewer` component (`ui/json-viewer.js` and its CSS), with the standard syntax colors and expand/collapse behavior. Do not display JSON as uncolored plain text or introduce a separate highlighter. Use the same Text / Tree and copy controls for every preview and result, including standalone JSON outside HTTP exchanges. Use JsonViewer.standalone for blocks without a heading, with controls at the top right and full copy independent of the expanded branches. Keep layout and styling shared unless the user explicitly requests a difference. Editable JSON fields may remain text editors; provide the standard colored viewer for previews and results.

## Help and Documentation UI

- Never add links to workflow files, workflow pages, or workflow directories in the UI, documentation, specifications, or replies. Refer to workflows by name in plain text.

- In «Доки», explain protocols, concepts, and API behavior independently of AI Agents Lab. Use «Помощь» to explain which UI controls perform those operations.
- Whenever documentation introduces an HTTP operation (`GET`, `POST`, `PUT`, `PATCH`, `DELETE`, etc.), follow it immediately with a compact example showing the method and concrete path, plus the body or query parameters where applicable.

- Use the shared `.api-help` spacing between a field caption and its help icon. Do not add local margins or gaps that make this spacing larger or smaller.

- Tooltips and settings popovers must never cover their trigger or the field they describe. Anchor them to the entire field group, including its input, and place them in available space outside that group at desktop and mobile widths.

- In Help explanations, always identify the mode explicitly (for example, «Режим ИИ Агента и вызова LLM определяет…» or «Режим расположения окон определяет…»). Avoid an ambiguous «Режим определяет…».
- Name the kind of UI element explicitly: page «Чат», field «Base URL», button, mode list, or section. End prose sentences with periods, not semicolons.
- Reuse each element's header SVG, stroke style, and icon color (`help-element-icon`, normally `--accent2`). Never inherit the muted green text color onto icons. Treat icon and caption as one name: omit quotation marks, or enclose both together.
- Use `help-ui-name` for muted green documentation names. References to interactive elements use standard link styling plus the matching icon. Clicking a reference only highlights the existing element twice. It must not open panels, navigate, switch transport, or reveal hidden settings.
- Reuse `appWorkspace.highlightHelp` / `highlightField` and `CFG_HELP_HIGHLIGHT_*`: exactly two gentle pulses. Highlight every visible counterpart in the main header and window headers together. Do not create separate animations.
- «Показать режимы» only opens the header dropdown and highlights both its trigger and list twice. Preserve the current panels and layout.
- For links intended to open a panel, explicitly write «Открыть» before the icon-link and add an arrow after its caption. All links opening an adjacent panel (data-open-beside, data-app-beside, lab openBeside) end in → in both languages and use the matching navigation SVG wherever applicable. Keep opening actions distinct from highlight-only references; the arrow is not part of a prompt inserted into chat. Present linked control values in lab preparation on separate lines.
- Links to sections on the same Help page expand the target section and scroll smoothly to it. Keep Help free of Stub descriptions.

- Before deleting any file from the workspace, obtain explicit user confirmation covering that file or a clearly identified set of files.

## Commit & Pull Request Guidelines

### Application version

- For every substantial commit, automatically increase the last numeric segment of `APP_VERSION` by one without asking for separate version approval. This includes new features, behavior changes, significant fixes and substantial updates to Labs, Docs or Help.
- For a purely minor change, such as a typo, formatting or a small wording adjustment, ask whether to bump the version before committing. Keep the current version unless the user approves the bump. If commit approval is also needed, combine both questions.
- Include the version change and matching local CSS and JS cache versions in the same commit. Use `ui-build.cmd` or its equivalent and verify the diff. Use `--no-increment` for repeated builds of the same change to avoid a second bump.


### Commit and deployment reporting

- After every commit and push, always report the repository and branch, previous and new `APP_VERSION`, and a link to the commit. If the version is unchanged, explicitly report the current version and the reason it was retained. Report deployment status only when the user explicitly requests it; never claim deployment without verification.

### Commit approval

Create a Git commit only after the user explicitly approves committing the current changes. Leave changes uncommitted when approval has not been given. A request to implement, fix, or test changes does not authorize a commit.

Recent commits use short imperative summaries such as `add favicon`, `update system prompt`, and focused `Update`/`Refactor` descriptions. Keep each change scoped and describe visible behavior in the commit summary. Do not include generated `.build/` output unless the release workflow requires it.

- Workspace headers keep Back, the current page icon, Swap, Maximize and Close visible. Order the right-hand controls Layout, Swap, Maximize, Close. Use actual header width to hide optional controls one at a time; prioritize Layout and then pages nearest the current page, with Forward lowest priority. Restore original order on expansion. Reuse existing SVGs and disabled states.

- In Chat Completions, keep Reasoning effort, Verbosity, Logprobs and Top logprobs in that order across settings, Docs and Lab 1. Link guided experiments to their theory, offer selective hints to the relevant controls, and retain the standard result and conclusion fields for independent work.

- Keep incompletely configured agents selectable in both chat menus. Use subtle muted text and a setup hint. Highlight the visible compact selector for field links and errors.
- Reuse the same edit and Debug symbols in Chat, Lab 1 and Help. Show the real controls on first mention, explain that editing a field enables Default / Custom, and keep both guides synchronized with the interface.
- Export the selected agent with its unmodified request preview, separate local settings and provider name. Never export provider credentials or chat history. Import as a new agent and show an unresolved provider name on the invalid selector.

## Help, Docs and Labs

- Help is the complete interface reference. Describe every control, icon and field, where to find it, what it does, when to use it and what changes after interaction. Keep examples consistent with the actual UI.
- Docs teaches API concepts, request and response formats, parameters and behavior with examples. Keep site-specific instructions in Help.
- Labs connect the two through practical exercises. Give short UI directions and link to the relevant Docs section for theory. Link to Help for detailed control instructions. Keep independent exercises focused on the task.
- At the first mention of a UI element, including in preparation, show the actual icon or control label and briefly explain where it is, why it is needed and what to do. Reuse shared components. Provide a working link that reveals and highlights the visible control where applicable. Verify the first occurrence in reading order.
- Lab step numbers belong to their headings and inherit the same typeface, size, weight and color in every theme.

## Window terminology and guided instructions

- Use «окно» for a top-level workspace view (Chat, Settings, Help, Docs, Labs, Tools, RAG, MCP); use «панель» only for a nested section inside a window. Apply this distinction in UI text, Help, Labs and replies.
- At every transition explicitly name the destination window and the relevant panel or field. Never leave instructions such as «Отправьте промпт» without identifying the Chat window. Show button references using the existing shared guide-symbol rendering, including the tool continuation button; do not introduce a separate visual style.

- Validate imported artifact type, schema version, identity and compatibility before changing existing data. For lab reports, select the matching lab tab or create a separate tab for an unknown or incompatible lab; confirm replacement of existing answers. Destructive actions must use the existing neutral button surface with red text and the shared visual SVG trash symbol (as in Tools), not solid red fill or emoji. Require confirmation; clearing a lab resets all fields including author and group, and affects only the selected lab.

- Compact secondary action buttons must visibly differ from disabled parameter toggles: use the common action style with normal text, neutral surface and distinct border, accent hover/focus and muted disabled state without hover. Preserve existing button heights, padding and panel density; reuse shared selectors rather than per-button overrides. Keep destructive and primary action semantics distinct.

- Agent tools are either read-only library links (libraryId) or independent editable copies (librarySourceId retains the origin for confirmed restoration). No per-field overrides; migrate legacy overrides to copies to preserve edits. Missing library records retain last saved values with a warning.

- Use ui-build.cmd as the source of truth for versioning. Run ui-build.cmd for increments or ui-build.cmd --no-increment when explicitly approved; on non-Windows environments reproduce the original Node.js commands without changing their logic. Verify APP_VERSION and all top-level ui HTML local asset versions before commit.
- Rendering settings must tolerate incomplete HTTP URLs; validate only when executing or explicitly validating a tool.
