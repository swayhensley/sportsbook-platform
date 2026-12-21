**SPORTSBOOK PLATFORM**

*Frontend Design System & UI Production Guide*

Reference document for all page and component creation.

Every new page, section, and component must conform to this spec.

FOUR (four.africa) • Version 1.0 • June 2026

**1. Purpose & How to Use This Document**

This document is the single source of truth for all Sportsbook Platform frontend
work. Every page, component, and UI element must conform to the
specifications here. Before creating any new page or component, read the
relevant section. Do not deviate without updating this document first.

The UI overhaul goal is: make Sportsbook Platform feel like VirginBet.com --- clean,
structured, professional, trusted --- adapted for the Kenyan and African
market with Sportsbook Platform\'s own brand identity (blue-primary, not
gold-primary).

  --------------------- -------------------------------------------------
  **Inspiration ref**   virginbet.com --- clean header, structured
                        sidebar, card-based content, bet slip panel

  **Brand identity**    SPORTSBOOK PLATFORM --- geometric blue logo, dark luxury,
                        professional sportsbook feel

  **Primary market**    Kenya, East Africa --- M-Pesa first, KPL
                        prominent, Kiswahili secondary locale

  **Stack**             Next.js 15 (App Router) + Tailwind v4 + DM Sans +
                        Sora + JetBrains Mono

  **Live reference**    sportsbook.example (current) --- overhaul in progress
  --------------------- -------------------------------------------------

**2. Colour System**

**2.1 Brand Palette**

Brand Blue is the primary structural brand color. Brand Orange (#F36B21) drives key active states, primary CTA buttons (Sign Up, Place Bet, Claim/Fly Now), active sidebar left indicators, and selected odds buttons. Gold is reserved exclusively for reward/win contexts.

+-------------+-------------+-------------+-------------+-------------+
|             |             |             |             |             |
+-------------+-------------+-------------+-------------+-------------+
| **Brand     | **Blue      | **Brand     | **Gold      | **Live      | **Error     |
| Blue**      | Dark**      | Orange**    | (reward)**  | Green**     | Red**       |
|             |             |             |             |             |
| #2E3192     | #1F2169     | #F36B21     | #D4A843     | #22C55E     | #DC2626     |
+-------------+-------------+-------------+-------------+-------------+

**2.2 Surface Palette**

+-------------+-------------+-------------+-------------+-------------+
|             |             |             |             |             |
+-------------+-------------+-------------+-------------+-------------+
| **Page BG** | **Sidebar   | **Card      | *           | **          |
|             | BG**        | Surface**   | *Elevated** | Input/Row** |
| #0C0E14     |             |             |             |             |
|             | #0F1219     | #131720     | #1A1F2E     | #252D3D     |
+-------------+-------------+-------------+-------------+-------------+

**2.3 Text Palette**

+-------------+-------------+-------------+-------------+-------------+
|             |             |             |             |             |
+-------------+-------------+-------------+-------------+-------------+
| **Primary** | **Body**    | **          | **Muted**   | *           |
|             |             | Secondary** |             | *Disabled** |
| #FFFFFF     | #E8EAF0     |             | #64748B     |             |
|             |             | #94A3B8     |             | #334155     |
+-------------+-------------+-------------+-------------+-------------+

**2.4 Colour Usage Rules**

-   Brand Blue (#2E3192): structural branding, links, focus rings, and card borders

-   Brand Orange (#F36B21): active sidebar left indicators, selected odds buttons, primary CTA buttons (Sign Up, Place Bet, Claim/Fly Now)

-   Gold (#D4A843): winnings display, jackpot amounts, VIP badges, bonus
    labels, reward icons ONLY

-   Green (#22C55E): live match indicators (pulsing dot + LIVE text),
    positive price movement, successful transaction

-   Red (#DC2626): error states, negative price movement, suspended
    markets, declined transactions

-   Border default: rgba(46,49,146,0.15) --- a barely-there navy/blue tint.
    Never gold borders on structural elements

> *⚠ Never apply gold to: navigation borders, section headers, primary
> action buttons, or structural dividers. Gold only appears when money
> or rewards are the literal subject.*

**3. Typography System**

**3.1 Font Stack**

  --------------------- -------------------------------------------------
  **Sora**              Headings, hero text, section titles --- weight
                        600/700, wide tracking

  **DM Sans**           All UI labels, body copy, navigation, table
                        content --- weight 400/500

  **JetBrains Mono**    ALL numbers: odds, prices, wallet balance,
                        amounts, times --- weight 500

  **System fallback**   -apple-system, BlinkMacSystemFont, \"Segoe UI\",
                        sans-serif
  --------------------- -------------------------------------------------

**3.2 Type Scale**

  ------------ ---------- ------------ ------------- --------------------------------
  **Token**    **Size**   **Weight**   **Font**      **Usage**

  display      32px       700          Sora          Hero bonus amounts, jackpot
                                                     totals

  heading-lg   24px       600          Sora          Page titles, modal headers

  heading-md   18px       600          Sora          Section headers (Popular Games,
                                                     Top Matches)

  heading-sm   15px       600          DM Sans       Card group labels, sidebar
                                                     section labels

  body-lg      15px       400          DM Sans       Primary body, match names

  body-md      14px       400          DM Sans       Standard UI text, team names

  body-sm      13px       400          DM Sans       Secondary labels, provider
                                                     badges, timestamps

  caption      11px       500          DM Sans       Column headers (uppercase), live
                                                     badge, meta

  mono-lg      16px       500          JetBrains     Large odds display
                                       Mono          

  mono-md      13px       500          JetBrains     Standard odds buttons, wallet
                                       Mono          balance

  mono-sm      11px       500          JetBrains     Compact odds, price change
                                       Mono          
  ------------ ---------- ------------ ------------- --------------------------------

**3.3 Typography Rules**

-   All monetary amounts, odds, and counts must use JetBrains Mono. No
    exceptions.

-   font-variant-numeric: tabular-nums on all odds and balance displays
    --- prevents layout shift when numbers change.

-   Section headers (e.g. \"Top Matches\", \"Popular Games\") are
    heading-md (18px, weight 600, #E8EAF0) --- intentionally NOT white
    to let content be louder.

-   Column headers in tables/grids: 10px, uppercase, weight 500,
    letter-spacing 0.08em, 28% white opacity (rgba(255,255,255,0.28)).

-   League/competition labels: 10px, uppercase, weight 500,
    letter-spacing 0.06em, 35% white opacity.

-   Never set odds in non-monospaced fonts. Numbers in proportional
    fonts jump width on updates and cause layout jank.

**4. Layout System**

**4.1 Page Shell**

The Sportsbook Platform layout follows the VirginBet pattern: fixed left sidebar,
fixed top bar, scrollable main content, fixed right bet slip panel. All
four elements are always present on desktop.

> ┌─────────────────────────────────────────────────────────────┐
>
> │ TOP BAR (56px fixed) │
>
> ├──────────────┬──────────────────────────────┬──────────────┤
>
> │ │ │ │
>
> │ SIDEBAR │ MAIN CONTENT │ BET SLIP │
>
> │ (220px) │ (flex-1, scrollable) │ (280px) │
>
> │ fixed │ │ fixed │
>
> │ │ │ │
>
> └──────────────┴──────────────────────────────┴──────────────┘

  --------------------- -------------------------------------------------
  **Top bar height**    56px fixed, full width, z-index 50

  **Sidebar width**     220px fixed left, full height minus top bar,
                        z-index 40

  **Main content**      flex-1, padding 20px, overflow-y auto, min-height
                        calc(100vh - 56px)

  **Bet slip width**    280px fixed right, full height minus top bar,
                        z-index 40

  **Main max-width**    No max-width --- fills available space between
                        sidebar and bet slip

  **Content padding**   20px all sides. Section gap: 32px between
                        sections.

  **Mobile**            Sidebar hidden (bottom tab bar instead). Bet
                        slip: bottom sheet on mobile.
  --------------------- -------------------------------------------------

**4.2 Top Bar**

The top bar is minimal. It does not duplicate sidebar navigation.

-   Left: Sportsbook Platform logo (SVG, links to home)

-   Center: Sport filter tabs on sports pages --- Home, In-Play,
    Football, Horse Racing etc. (only on relevant pages, not global)

-   Right: Search icon → Wallet balance (JetBrains Mono, gold colour) →
    Login button (ghost/outlined, white) → Join/Sign Up button (solid
    blue, rounded-full)

-   Background: #0F1219 with a 1px bottom border rgba(255,255,255,0.06)

> *↳ Login = ghost button, outlined, white text. Sign Up = solid
> #F36B21 (Brand Orange), white text, rounded-full. Never gold on primary CTA.*

**4.3 Sidebar**

The sidebar is the primary navigation. It replaces any top-level
navigation tabs that duplicate it.

-   Background: #0F1219

-   Width: 220px, fixed, no scroll unless items overflow viewport

-   Active item: 2.5px solid #F36B21 left border, #2E3192 text + icon,
    100% opacity, rgba(46,49,146,0.08) background

-   Inactive items: 55% opacity, no border, transparent background

-   Hover state: 80% opacity, transparent background, no border change

-   Section labels (CASINO, SPORTS, FEATURED): 10px, uppercase,
    letter-spacing 0.08em, 35% white opacity, 16px padding-top

-   Icons: 18px, same colour as label. Use Lucide React icons
    throughout.

-   Item padding: 10px 16px. Gap between icon and label: 10px.

-   Collapsible sections: chevron right/down indicator at 40% opacity

-   Bottom items: Live Support, Refer & Earn, VIP Club, Terms ---
    smaller (13px), same opacity rules

-   Language switcher: very bottom, flag icon + language name + chevron

**4.4 Bet Slip Panel**

-   Background: #0F1219, border-left 1px rgba(255,255,255,0.06)

-   Header: \"Bet Slip\" in 14px weight 600. Tabs: Single \| Acca \|
    Multiples --- 12px, active tab has blue underline

-   Empty state: receipt icon (muted) + \"Your bet slip is empty\" in
    secondary text

-   Selection rows: team/market name + odds value (monospaced). Remove
    icon right-aligned.

-   Stake input: full width, #252D3D background, white text, monospaced
    font, KES prefix

-   Returns row: \"To return\" label + calculated amount (gold,
    monospaced, weight 600)

-   Place Bet button: full width, solid Brand Orange (#F36B21), white text, 44px height,
    rounded-lg

-   Disabled Place Bet: opacity 0.4, not clickable

**5. Component Specifications**

**5.1 Hero / Promo Banner**

Full-width rotating carousel. VirginBet style --- large imagery, bold
text overlay, clear CTA.

-   Height: 240px desktop, 180px mobile

-   Full-bleed background image with a linear-gradient overlay: from
    rgba(12,14,20,0.6) to rgba(12,14,20,0.2) left to right

-   Content left-aligned, padded 32px from left

-   Category label: 11px uppercase, weight 600, brand orange, with small
    icon

-   Headline: 26px, weight 700, Sora, white, max-width 400px

-   Sub-label: 13px, secondary text colour

-   CTA button: solid brand orange, rounded-full, 14px, weight 600, 40px height

-   Carousel dots: bottom-centre, 6px circles, active = orange, inactive =
    30% white

-   Prev/Next arrows: 32px circle, rgba(0,0,0,0.5) background, white
    chevron, hover darkens

> *↳ Multiple promos run in a split layout (2 panels) like VirginBet.
> Left panel = main bonus. Right panel = secondary promo. Both full
> height, clickable.*

**5.2 Game Cards (Casino)**

-   Aspect ratio: 3:4 (portrait). Rounded-xl (12px). overflow-hidden.

-   Full-bleed game artwork. If image loading: gradient fallback per
    category (see below).

-   Provider badge: top-right, 10px uppercase, rgba(0,0,0,0.6) pill
    background, white text

-   Game title: bottom-left, 13px, weight 600, white --- rendered over a
    gradient bottom overlay (transparent to rgba(0,0,0,0.75))

-   Hover: scale(1.03) transform, 150ms ease-out. No border change. No
    glow.

-   Grid: 6 columns desktop, 4 tablet, 2 mobile. Gap: 12px.

  -------------- ------------------------- -------------------------------
  **Category**   **Gradient Fallback**     **Usage**

  Crash Games    #3D0A0A → #0C0E14 (deep   Aviator, JetX, Comet Crash
                 red to dark)              

  Slots          #1A0A3D → #0C0E14 (deep   All slot games
                 purple to dark)           

  Live Casino    #0A2A2A → #0C0E14 (deep   Roulette, Blackjack, Baccarat
                 teal to dark)             

  Virtuals       #0A1A3D → #0C0E14 (deep   Virtual football, horses, dogs
                 navy to dark)             

  Game Shows     #2A1A0A → #0C0E14 (deep   Wheel of Fortune, Deal or No
                 amber to dark)            Deal
  -------------- ------------------------- -------------------------------

**5.3 Top Matches / Odds Table**

CSS grid layout. Never use HTML table elements. Always 6 columns: Match
\| Time \| 1 \| X \| 2 \| Mkts.

-   grid-template-columns: 1fr 90px 52px 52px 52px 54px

-   Row padding: 0 20px. Row hover: rgba(46,49,146,0.05) --- barely
    perceptible.

-   Between rows: 1px divider rgba(255,255,255,0.04), inset 20px each
    side.

-   Column headers: 10px, uppercase, weight 500, letter-spacing 0.08em,
    rgba(255,255,255,0.28).

-   Live rows: 2px solid #22C55E left border. Upcoming: 2px transparent
    (keeps layout stable).

-   League label: 10px uppercase, rgba(255,255,255,0.35). Pulsing 5px
    green dot before label on live rows (CSS animation, 1.8s infinite).

-   Team names: 14px, weight 500, #E8EAF0, stacked 3px gap.

-   Time cell --- Live: \"LIVE\" text only, 11px, weight 600, #22C55E.
    Upcoming: \"Today\" + time on two lines at 38% and 22% opacity.

-   Odds buttons: 44×32px, border-radius 6px, rgba(255,255,255,0.06) bg,
    no border, JetBrains Mono 13px. Hover: #4A4EC7 bg. Selected: #F36B21
    bg persists.

-   Odds flash on change: background flashes rgba(212,168,67,0.4) for
    200ms then returns --- gold flash signals price movement.

-   Markets column: \"+88\" format only. 11px, #2E3192, opacity 0.8. No
    pill, no border.

**5.4 Match Row (Sports Page --- Detailed)**

Used on individual sport pages (Football, Basketball, etc.) --- more
detailed than the home page summary.

-   Shows: league flag + name, match time, home team + logo, score/odds,
    away team + logo

-   In-Play indicator: pulsing green dot + minute elapsed (e.g. 63 min)

-   Stat bar below teams on in-play matches: goals, corners, cards in
    small pill badges

-   Expand row on click to show all markets inline (accordion pattern)

-   Bookmarked/favourite: star icon right-aligned, toggles gold fill on
    click

**5.5 Bonus / Price Boost Cards**

Styled like VirginBet\'s boost cards --- outlined, not filled. Feels
editorial.

-   Border: 1.5px solid rgba(46,49,146,0.25). Border-radius 12px.
    Background: #131720.

-   Boost badge: top-left, blue outlined pill --- \"ROCKET BOOST\" or
    \"PRICE BOOST\"

-   Bet count: top-right, secondary text, small monospaced

-   Match/selection name: 15px, weight 600, white

-   Market description: 13px, secondary colour

-   Original odds (struck-through) + new odds: monospaced, new odds in
    gold weight 700

-   Max stake label: 12px, muted colour

> *↳ Gold is appropriate here --- it is literally showing a better price
> / financial reward. This is the exception to the gold rule.*

**5.6 Section Headers**

-   Font: 16px, weight 600, #E8EAF0 --- NOT white. Letting the section
    content be louder.

-   Left: emoji icon + section name (e.g. \"⚡ Top Matches\", \"⭐
    Popular Games\")

-   Right: \"All sports →\" or \"All →\" link --- 12px, #2E3192, no
    underline, hover opacity 1

-   Spacing: 32px margin-top above section header. 16px margin-bottom
    below header.

-   Never add a background, border, or divider line directly on section
    header rows.

**5.7 Sport Category Filter Tabs**

Horizontal scrollable pill tabs below the hero on sports pages.

-   Pills: 13px, weight 500, DM Sans, 32px height, 14px horizontal
    padding

-   Background inactive: rgba(255,255,255,0.06). Text: secondary colour.

-   Active: #F36B21 background, white text

-   Hover: rgba(46,49,146,0.15) background

-   No border on any state. Border-radius: 999px (fully rounded).

-   Scroll container: no scrollbar visible (overflow-x: auto,
    scrollbar-width: none)

-   Gap between pills: 8px

**5.8 Navigation Items (Sidebar)**

> // Active state CSS
>
> border-left: 2.5px solid #F36B21;
>
> color: #2E3192;
>
> background: rgba(46,49,146,0.08);
>
> opacity: 1;
>
> // Inactive state CSS
>
> border-left: 2.5px solid transparent;
>
> opacity: 0.55;
>
> background: transparent;
>
> // Hover state CSS
>
> opacity: 0.8;
>
> background: rgba(255,255,255,0.04);
>
> *↳ The border-left is always present (transparent when inactive). This
> prevents layout shift when activating an item.*

**6. Mobile Specifications**

**6.1 Mobile Layout Shell**

On mobile (\< 768px), the layout changes completely. No sidebar. No
fixed bet slip.

  --------------------- -------------------------------------------------
  **Top bar**           Logo left, search + notification icons right. No
                        auth buttons (moved to bottom tab).

  **Bottom tab bar**    5 tabs: Home \| Sports \| Casino \| Virtuals \|
                        Account. 56px height. #0F1219 background.

  **Active tab**        Blue icon + label. Inactive: 45% opacity.

  **Bet slip**          Bottom sheet --- slides up from bottom, 85%
                        viewport height, draggable handle at top.

  **Content**           Full width, 12px padding each side. No side
                        panels.
  --------------------- -------------------------------------------------

**6.2 Mobile Component Adjustments**

-   Game card grid: 2 columns. Gap: 8px. Slightly shorter aspect ratio
    (3:3.5).

-   Odds table: Stack team names more compact. Hide the \"X\" (draw)
    odds column on very small screens to maintain readability.

-   Hero banner: 160px height. Single panel (no split). Smaller text.

-   Section headers: 15px heading, same emoji prefix. \"All →\" link
    right-aligned.

-   Odds buttons: 40×28px on mobile. Same visual rules, smaller touch
    target (min 44px with padding).

-   Navigation pills: Horizontal scroll, all pills same size, no
    fixed-width container.

-   Match rows: Full width. Remove column headers on very compact views,
    rely on visual position.

**6.3 VirginBet Mobile Reference Patterns**

The VirginBet mobile screenshot shows specific patterns worth adopting:

-   Promotions bar at top (slim, dismissible) above the main nav

-   \"In-play\" count badge on the Live tab --- pulsing number in green
    pill

-   Match list on mobile: team flag, team name, odds in compact row with
    no wasted space

-   Vertical scrolling as the primary navigation pattern --- tabs
    filter, not navigate

-   FAB (Floating Action Button) for bet slip: bottom-right, orange circle
    with slip count badge

**7. Interaction & Animation Patterns**

  ------------------ ------------------------ -------------- --------------------
  **Interaction**    **Animation**            **Duration**   **Notes**

  Odds button hover  Background → #4A4EC7     120ms ease-out No border change

  Odds button select Background → #F36B21,    120ms ease-out Deselect removes bet
                     stays selected                          from slip

  Odds price up      Flash                    200ms          Gold = price
                     rgba(212,168,67,0.4)                    increased
                     then return                             

  Odds price down    Flash                    200ms          Red = price
                     rgba(220,38,38,0.25)                    decreased
                     then return                             

  Live dot           Opacity 1→0.35→1         1.8s           On all live match
                     infinite                 ease-in-out    indicators

  Game card hover    scale(1.03)              150ms ease-out No glow, no border

  Sidebar item hover Opacity 0.55→0.80, bg    100ms          No border change on
                     rgba(255,255,255,0.04)                  hover

  Bet slip slide-up  Bottom sheet slide from  280ms spring   Mobile only
                     y:100% to y:0                           

  Skeleton loading   Shimmer from left to     1.5s infinite  #131720 base,
                     right                                   #1A1F2E shimmer

  Accordion expand   height: auto with        200ms ease-out Market groups in
                     overflow hidden                         match detail
                     transition                              

  Notification badge Scale 0→1 pop on first   200ms spring   In-play count, bet
                     appearance                              slip count

  Page transition    Fade in opacity 0→1      150ms          Between route
                                                             changes
  ------------------ ------------------------ -------------- --------------------

> *⚠ No parallax effects. No full-page loading animations. No blocking
> transitions. Speed is a feature --- Kenyan mobile networks are
> variable. Every animation must be \< 300ms and GPU-accelerated
> (transform, opacity only).*

**8. Page-by-Page Specifications**

**8.1 Home Page**

-   Hero carousel (2-panel split): left = main bonus CTA, right =
    sports/feature promo

-   Payment logos strip (slim, horizontal scroll): M-Pesa, Airtel Money,
    Visa, Mastercard, Crypto

-   Price Boost Cards (2 visible): horizontal row with horizontal scroll

-   Popular Games grid: 6 columns, game cards with provider badge

-   Sportsbook Platform Originals grid: same grid, branded section

-   Top Matches table: live first, then upcoming. \"All sports →\" link.

-   Featured sport section (e.g. World Cup 2026): full-width event strip
    with filter tabs

-   Sub Payout / Sub promo banner (full-width, branded colour)

**8.2 Sports Page (e.g. Football)**

-   Filter tabs: All \| Live \| Today \| Tomorrow \| Competitions ---
    horizontal pill tabs

-   Competition groups: accordion-grouped by league. Flag + competition
    name as group header.

-   Match rows: detailed version (team logos, flags, stats on live
    matches)

-   Sidebar highlights: top events in selected sport (right panel on
    desktop, hidden on mobile)

-   Live now strip: horizontal scroll of live matches at top of page if
    any are in-play

**8.3 Casino Page**

-   Category filter tabs: All \| Popular \| Crash Games \| Live Casino
    \| Slots \| Game Shows \| Jackpots

-   Hero banner: casino-specific promo

-   Featured/Popular grid: 6-col game cards

-   Provider filter: horizontal scroll of provider logos below tabs

-   Search: sticky search bar within the casino page to filter games by
    name

-   All Games grid: infinite scroll or \"Load more\" button

**8.4 Live Casino Page**

-   Separate page from main Casino. Prominently flagged as LIVE with
    green indicator.

-   Table type filters: Roulette \| Blackjack \| Baccarat \| Game Shows
    \| Other

-   Live table cards: slightly larger than game cards. Shows: table
    name, current players, min/max bet, live video thumbnail

-   Open/Closed indicator on each table card

**8.5 Account / My Bets Page**

-   Tabs: Open Bets \| Settled Bets \| Transactions

-   Bet history rows: match name, selection, odds (monospaced), stake,
    return --- compact table

-   Settled row colours: green tint for won, red tint for lost, muted
    for void

-   Cashout button on eligible open bets: gold outlined button with
    current cashout value

-   Transaction rows: type icon, description, amount (green = credit,
    red = debit), date

**8.6 Promotions Page**

-   Card grid: 2 columns desktop, 1 column mobile

-   Promo card: banner image, title, short description, T&Cs link, CTA
    button

-   Filter tabs: All \| Sports \| Casino \| Loyalty

-   Active/expired indicator on each card

**9. Anti-Patterns --- What Not to Do**

These are the specific patterns that make a UI feel AI-generated or
template-built. Reject them in every code review.

  ------------------- ----------------------- ---------------------------
  **Anti-Pattern**    **Why It\'s Wrong**     **Do This Instead**

  Pill-shaped odds    Looks like a generic UI 44×32px flat button,
  buttons with border library component, not  border-radius 6px, no
                      a sportsbook            border

  Gold on primary     Reads as \"casino       Solid Brand Orange (#F36B21) CTAs
  CTAs                bonus\" not \"trusted   for all primary actions
                      sportsbook\"            

  Duplicate nav (top  Doubles cognitive load, Sidebar only. Top bar =
  bar + sidebar)      AI default pattern      logo + wallet + auth.

  Static green dot    Immediately reads as    Pulsing animation, 1.8s
  for LIVE            template/AI output      infinite, opacity
                                              oscillation

  Grey placeholder    Signals the site is     Gradient fallback per game
  icon in game cards  incomplete / not real   category, always

  Equal visual weight No hierarchy = no       3 tiers: one loud, a few
  everywhere          designed product        speaking, everything else
                                              quiet

  Hardcoded English   Breaks i18n, not        All strings via next-intl
  strings in JSX      production-ready        translation keys

  Odds in             Numbers jump width on   JetBrains Mono,
  proportional font   update = layout jank    font-variant-numeric:
                                              tabular-nums, always

  Collapsing time to  \"Today\" and time are  Two separate elements,
  one string          different data types    different opacities
  \"Today,03:11\"                             

  Heavy hover         Competes with content   rgba(46,49,146,0.05) max
  background on rows  instead of supporting   --- barely perceptible
                      it                      

  \"All Sports\"      Wastes space, amateur   \"+88\" not \"+88
  written in full on  layout decision         Markets\". Brevity =
  compact badge                               confidence.

  Gold borders on     Gold only belongs on    rgba(46,49,146,0.15) for
  structural elements reward/financial        structural borders
                      contexts                
  ------------------- ----------------------- ---------------------------

**10. Production AI Prompt Template**

Use this as the base prompt when generating or rebuilding any page or
component. Replace \[PAGE_NAME\] and \[SECTION_DESCRIPTION\] with
specifics. The constraints below must appear verbatim --- do not
paraphrase them.

**Base Prompt (copy verbatim, fill in placeholders)**

> **Build the \[PAGE_NAME\] for Sportsbook Platform.**
>
> BRAND IDENTITY:
>
> Sportsbook Platform --- geometric blue/orange logo. Primary colour: #2E3192.
>
> Brand orange (#F36B21) drives all active states, CTAs, and interactive selections.
>
> Gold (#D4A843) is for rewards and winnings only --- not borders, not
> buttons.
>
> SURFACES:
>
> Page: #0C0E14 \| Sidebar: #0F1219 \| Cards: #131720 \| Elevated:
> #1A1F2E
>
> Borders: rgba(46,49,146,0.15). Dividers: rgba(255,255,255,0.05).
>
> TYPOGRAPHY:
>
> Headings: Sora 600. UI/Body: DM Sans 400/500.
>
> ALL numbers (odds, balance, amounts, times): JetBrains Mono 500.
>
> font-variant-numeric: tabular-nums on every number element.
>
> LAYOUT:
>
> Fixed sidebar 220px. Fixed top bar 56px. Fixed bet slip 280px.
>
> Top bar: logo + wallet balance (mono, gold) + Login (ghost) + Sign Up
> (solid Brand Orange).
>
> No top-level navigation tabs that duplicate the sidebar.
>
> SECTION: \[SECTION_DESCRIPTION\]
>
> COMPONENT RULES:
>
> Odds buttons: 44×32px, border-radius 6px, rgba(255,255,255,0.06) bg,
> no border.
>
> Hover: #4A4EC7 fill. Selected: #F36B21 fill, persists. JetBrains Mono
> 13px.
>
> Live indicator: 5px circle, #22C55E, CSS opacity animation 1→0.35→1,
> 1.8s infinite.
>
> Game cards: full-bleed artwork, 3:4 ratio, rounded-xl, gradient
> fallback per category.
>
> Card hover: scale(1.03) only. No glow, no border change.
>
> Match rows: CSS grid, never HTML table. Live rows: 2px solid #22C55E
> left border.
>
> Row hover: rgba(46,49,146,0.05) max. Never heavy backgrounds on table
> rows.
>
> Markets count: \"+88\" format, never \"+88 Markets\". 11px, #2E3192,
> no pill.
>
> Section headers: 16px, weight 600, #E8EAF0, 32px above, 16px below.
>
> \"See all\" links: 12px, #2E3192, no underline, no arrow icon, \"All
> sports →\" format.
>
> WHAT NOT TO DO:
>
> Do not use pill-shaped odds buttons with visible borders.
>
> Do not use gold on any CTA button or primary action.
>
> Do not use static (non-animated) live indicators.
>
> Do not put grey placeholder icons in game cards.
>
> Do not collapse \"Today\" and time into one string.
>
> Do not duplicate navigation between top bar and sidebar.
>
> Do not use heavy (\>0.1 opacity) row hover backgrounds.
>
> Do not use proportional fonts for any numeric display.
>
> Do not use gold borders on structural layout elements.
>
> Do not make every element equal visual weight.

**11. Tailwind Config Token Reference**

These are the custom tokens to add to tailwind.config.ts. Use these
class names in all components --- never raw hex values in className
strings.

> // tailwind.config.ts --- Sportsbook Platform design tokens
>
> colors: {
>
> brand: {
>
> blue: \"#2E3192\", // Primary brand blue
>
> orange: \"#F36B21\", // Accent brand orange
>
> gold: \"#D4A843\", // Rewards/winnings only
>
> green: \"#22C55E\", // Live/positive
>
> red: \"#DC2626\", // Error/negative
>
> },
>
> surface: {
>
> page: \"#0C0E14\",
>
> sidebar: \"#0F1219\",
>
> card: \"#131720\",
>
> elevated: \"#1A1F2E\",
>
> input: \"#252D3D\",
>
> },
>
> text: {
>
> primary: \"#FFFFFF\",
>
> body: \"#E8EAF0\",
>
> secondary: \"#94A3B8\",
>
> muted: \"#64748B\",
>
> disabled: \"#334155\",
>
> },
>
> },
>
> fontFamily: {
>
> sans: \[\"DM Sans\", \"system-ui\", \"sans-serif\"\],
>
> display: \[\"Sora\", \"sans-serif\"\],
>
> mono: \[\"JetBrains Mono\", \"Menlo\", \"monospace\"\],
>
> },

*FOUR (four.africa) • Sportsbook Platform Design System • Version 1.0 • June 2026*

This document is the living spec. Update it when the design evolves.
