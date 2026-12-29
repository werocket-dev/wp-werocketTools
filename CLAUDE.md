# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

WeRocket Tools is the Werocket agency's modular WordPress plugin, installed on every client site (cloned from the Breakdance template site). Modules: cookie consent (Klaro, Google Consent Mode v2, Google Maps blocking, local Google Fonts), Google reviews, company info (SIRENE lookup, legal pages), login page customization, WooCommerce click & collect and withdrawal form. PHP 8.0+, PSR-4, admin in React + shadcn/ui built with Vite.

**Release:** a push to `main` triggers `.github/workflows/release.yml` (build, version bump, zip, GitHub release) and every client site auto-updates. Never push to `main` without explicit approval.

## Architecture

```
werocket-tools.php            # Entry point, constants, boot on plugins_loaded
includes/
├── Core/Plugin.php           # Singleton: modules + admin
├── Admin/
│   ├── AdminMenu.php         # Menu page, mounts the React app (templates/admin/main.php)
│   ├── ViteAssets.php        # Loads dist/ via the Vite manifest
│   ├── RestApi.php           # REST namespace werocket/v1
│   ├── DashboardStatus.php   # Alerts (severity blocking | todo), shown in the plugin dashboard
│   ├── SiteChecks.php        # Site-level checks (inherited from template, open registration, preview link)
│   └── AdminAlerts.php       # Blocking alerts on the WP dashboard + one-line notice elsewhere
└── Modules/
    ├── ModuleInterface.php / AbstractModule.php / ModuleManager.php
    ├── Cookies/              # CookiesModule, LegalPages (banner legal links), Scanner, GoogleFontsLocalizer
    ├── GoogleReviews/
    ├── CompanyInfo/          # Identity, SIRENE, legal page texts, Breakdance dynamic data, CPT mirror
    ├── LoginPage/            # wp-login.php customization: layouts split | card (card = Werocket look); settings migrated from CompanyInfo once, from ASE Pro's login customizer once (idle while ASE's is on)
    ├── Security/             # Custom login URL (LoginUrl), login attempt limit (LoginLimiter), author slugs (AuthorSlugs), [obfuscate] (EmailShortcode); takes over ASE, abilities for agents
    ├── Content/              # Duplicator (« Dupliquer » link, admin-post), PageOrder (« Ordre » submenu, own Vite entry admin/page-order.tsx)
    ├── Administration/       # Admin menu organizer, plugin notices drawer, list filters, login/logout menu items
    ├── Seo/                  # « Référencement » : Search Console + Bing via the Werocket relay (HubClient), verification tags in wp_head
    ├── ClickCollect/         # WooCommerce
    └── Retractation/         # WooCommerce
src/
├── admin/                    # React admin: App.tsx, pages/*, components/form (shared fields), context/SaveContext
├── frontend/                 # cookies banner, reviews widgets
└── components/ui/            # shadcn/ui
templates/                    # admin mount point, retractation form
assets/                       # front CSS/JS still enqueued by PHP (legal, retractation, click & collect, Klaro)
```

## Key Patterns

### Modules

Extend `AbstractModule`, implement `init()` (runs only when the module is active), `get_default_settings()`, `sanitize_settings()`; `render_settings()` stays empty (the UI is React). Register in `ModuleManager::register_modules()`, then add the page to `src/admin/App.tsx`, the icon to `src/lib/module-icons.tsx` and the category to `src/lib/modules.ts`.

- Settings: option `werocket_{module_id}_settings`; active modules in `werocket_tools_options['active_modules']`.
- `get_settings()` = saved values merged with defaults. Do not compute permalinks there (modules boot on `plugins_loaded`, before rewrite rules): put computed read-only values in `get_admin_settings()`.
- One-time migrations are guarded by an option flag (e.g. `werocket_cookies_migrations`, `werocket_login_page_migrated`).

### REST API (`werocket/v1`, `manage_options` + `X-WP-Nonce`)

`/modules`, `/modules/{id}/toggle`, `/settings/{id}` GET/PUT (body must be `{"settings": {...}}`, missing fields are reset), `/dashboard`, `/site/fix`, `/pages`, plus module routes (cookies scan, company lookup, reviews sync…).

### Admin save flow

Every page uses `useDirtyTracker` + `useRegisterSaveForm` (`src/admin/context/SaveContext.tsx`): unsaved state, leave confirmation, Ctrl/Cmd+S, toasts. After a save, reset the form from the settings returned by the server. Use the shared `Section`, `Field`, `SwitchRow`, `ColorField`, `MediaField` from `src/admin/components/form`.

### wp-admin CSS

wp-admin's `common.css`/`forms.css` are unlayered and beat Tailwind layers; `globals.css` neutralises them on `#werocket-app` with `revert-layer` (including `display` on h1–h6). Admin notices must use `system-notice` without `notice-error` or Admin and Site Enhancements moves them into its drawer.

### Sécurité (module `security`) — replaces Admin and Site Enhancements

- Custom login URL served on `/<slug>/`; wp-login.php, /login, /admin, /dashboard and logged-out /wp-admin/ redirect to `/<redirect_slug>/` (default `not_found`). Kill switch: `define('WEROCKET_DISABLE_LOGIN_URL', true)` in wp-config.php.
- While ASE is active with the same feature on (`ASENHA_VERSION` + `admin_site_enhancements[change_login_url|limit_login_attempts]`), our equivalent stays idle. ASE settings are copied once (`werocket_security_migrated`).
- A slug inherited from the template site (fingerprint in SiteChecks) is replaced by a random 16-char slug on the first admin page load; a notice shows the new URL for 7 days.
- Author slugs: same AES-256 scheme and key as ASE (`asenha_author_slug|` + auth salt) so URLs published by ASE keep working; plain `/author/<login>/` answers a real 404. `[obfuscate email=…]` keeps ASE's shortcode name and attributes. ASE's on/off state for both is copied once (`werocket_security_privacy_migrated`).
- Abilities (WordPress 6.9+, MCP via WeRocket Agent): `werocket-tools/get-login-url`, `werocket-tools/regenerate-login-url` (manage_options). Used by the site-creation automation.

### Contenus (module `content`) — replaces ASE duplication and content order

- Duplicate: draft copy (meta incl. `_breakdance_data` re-slashed, terms), editors and admins only (`edit_others_posts` + `edit_post`); Breakdance CSS caches and edit locks are not copied.
- Order: « Ordre » submenu per chosen post type (default `page`), REST `/content/order` GET/POST (one level = same parent; capability `edit_others_posts` of the type, not manage_options). Admin lists sort by `menu_order title`; new items go last.
- Idle while ASE handles `enable_duplication` / `content_order`; ASE's `content_order_for` copied once (`werocket_content_migrated`).

### Administration (module `administration`) — replaces ASE's admin menu organizer and admin comfort options

- Menu (`MenuOrganizer`): order, names, separators, hidden items, stored by menu slug; unknown menus go last, missing ones keep their setting. Hidden items are removed on `admin_head`, after WordPress access checks: this is tidying, not access control. Agency accounts (`@werocket.fr` or `agency_users`) still see them. `werocket-tools` can never be hidden.
- The settings page reads the menu list from `window.werocketAdminMenu` (it does not exist in REST requests) and previews changes in the real sidebar (`src/lib/admin-menu.ts`).
- `NoticesDrawer`: plugin notices go behind an « Avis » admin bar button; `system-notice`, `settings-error` and `#message` stay in place. Notices are delimited by two empty markers, never by an open wrapper (broken plugin HTML must not hide the page).
- `LoginMenuItems` keeps ASE's `#asenha-login|logout|login-logout` URLs.
- Idle per feature while ASE handles it. The menu is copied once from what ASE displays (`werocket_admin_menu_migrated`), on the first admin page load by an administrator while ASE is active.

### Référencement (module `seo`)

Google and Bing access never lives on client sites: the agency keys sit on the relay « Werocket SEO Hub » (separate repo `we-wp-werocket-seo-hub`, hosted on seo.werocket.fr). The site stores only an encrypted token in `werocket_seo_link` and the two verification tags (printed even when the module is off, removed if the site URL changes). Relay URL: `WEROCKET_SEO_HUB_URL` / filter `werocket_seo_hub_url`. Routes: `/seo/status|connect|callback|verify|sitemap|inspect|unlink` (admin) and `/seo/challenge` (public, answers the relay during linking only).

## Frontend Shortcodes

- `[werocket_manage_cookies]` / `[werocket_cookie_settings]` — reopen the cookie banner
- `[werocket_reviews]`, `[werocket_reviews_badge]` — Google reviews
- `[werocket_legal type="mentions|privacy|cgv"]` — legal page texts from Infos société
- `[company_info field="…"]`, `[company_logo]` — company data
- `[wr_retractation]` — withdrawal form

## Development

```bash
npm run build     # tsc -b && vite build — PHP reads dist/.vite/manifest.json (dist is gitignored)
```

Test zip: copy the repo with `rsync --exclude-from=.distignore` into a `werocket-tools/` folder and zip it (same as the release workflow). Runtime checks: see the `verify` skill (`.claude/skills/verify`).

## UI / Design Rules — IMPÉRATIF

**Toute interface (admin ET front) DOIT utiliser exclusivement le template shadcn/ui installé (preset `b1GwVdBaa` — teal/neutral, Luma style).**

### Règles strictes

1. **Composants shadcn obligatoires** — Toujours utiliser les composants importés depuis `@/components/ui/*` :
   - `Card`, `CardHeader`, `CardTitle`, `CardDescription`, `CardContent`, `CardFooter`, `CardAction`
   - `Button` avec ses `variant` (`default` / `outline` / `ghost` / `secondary` / `destructive` / `link`) et `size`
   - `Dialog`, `DialogContent`, `DialogHeader`, `DialogTitle`, `DialogDescription`, `DialogFooter`
   - `Accordion`, `Input`, `Textarea`, `Select`, `Switch`, `Checkbox`, `Badge`, `Tabs`, `Label`, `Separator`
   - **Jamais** réimplémenter à la main avec `<div className="bg-white rounded-lg shadow ...">`

2. **Aucun style en dur** — Interdit :
   - Couleurs hex / rgb hardcodées dans le code React (`#10b981`, `bg-emerald-600`, `text-teal-500`, etc.)
   - Bordures / shadows / radius custom qui ne viennent pas du composant shadcn (`shadow-lg`, `rounded-lg` à la place du natif `rounded-4xl` du Card)
   - Backgrounds inline qui ignorent les CSS variables

3. **Tokens de thème uniquement** — Pour toute couleur, utiliser exclusivement les tokens du preset :
   - Couleurs : `bg-primary`, `text-foreground`, `text-muted-foreground`, `bg-card`, `bg-muted`, `border-border`, `bg-destructive`, etc.
   - Radius : laisser les composants gérer (sinon `rounded-2xl`, `rounded-3xl`, `rounded-4xl`)
   - Shadow : `shadow-md` / `shadow-xl` ou laisser le composant

4. **Personnalisation du thème** — Si un module doit honorer une palette utilisateur (ex: bandeau cookies custom theme), **override les CSS variables shadcn** (`--primary`, `--background`, `--foreground`, `--border`, `--card`, etc.) sur un wrapper via `style={{}}` — jamais en injectant des couleurs hex sur les éléments individuels.

5. **Dark mode** — Appliquer la classe `dark` sur un wrapper (le `@custom-variant dark` du preset s'occupe du reste).

6. **Ajout d'un composant shadcn manquant** — `npx shadcn@latest add <component>` plutôt que de l'écrire à la main.

### Anti-patterns à éviter

```tsx
// ❌ MAUVAIS — styles en dur, pas de Card shadcn
<div className="bg-white rounded-lg shadow-sm border p-6">
  <h2 className="text-emerald-600 font-bold">Titre</h2>
  <button className="bg-teal-500 text-white px-4 py-2 rounded">Action</button>
</div>

// ✅ BON — composants shadcn + tokens
<Card>
  <CardHeader>
    <CardTitle>Titre</CardTitle>
  </CardHeader>
  <CardFooter>
    <Button>Action</Button>
  </CardFooter>
</Card>
```

```tsx
// ❌ MAUVAIS — couleur hex inline sur le rendu
<div style={{ borderColor: '#10b981', backgroundColor: '#ffffff' }}>

// ✅ BON — override des CSS variables shadcn sur le wrapper
<div style={{ ['--primary' as never]: userPrimaryHex }}>
  <Button>...</Button>  {/* Le bouton utilise var(--primary) automatiquement */}
</div>
```

## Text Domain

Use `werocket-tools` for all translatable strings:
```php
__('Text', 'werocket-tools')
esc_html__('Text', 'werocket-tools')
```
