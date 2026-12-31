# Themes

Matching palettes for the tinkerglass console and DJI's stock UI on the Goggles 3 (firmware
01.00.1600) and the Goggles N3 (01.00.1500).

Choose **More → tinkerglass → Mods → Themes → Theme** (on the Goggles N3 tinkerglass is in the main
menu):

| Theme | Accent | Surfaces |
|---|---|---|
| Tinkerglass | Teal | Blue-green black |
| DJI | Yellow (`#FFCC00`) | The look of DJI's own menus: two dark grey panels, a yellow focus ring, green switches, icons over the tabs |
| Ember | Peach | Warm brown-black |
| Ocean | Blue | Navy |
| Violet | Lavender | Purple-black |
| Joshua | Blue violet (`#8A2BE2`) | Deep plum |
| Neon | Electric green (`#18FF62`) | Forest-black |
| Windows 98 | Navy | Silver grey, raised edges, square corners |
| XP Classic | Dark blue | Warm grey, raised edges, square corners |
| Windows XP | Blue | Cream with a blue frame |
| Windows 7 | Blue | Translucent glass |
| TempleOS | Yellow | The 16 VGA colors: blue and black, square corners |
| Hannah Montana Linux | Pink | Purple-black, pink and purple title band |
| Bebian | Purple | Dark grey, purple title band |
| Ubuntu | Orange (`#E95420`) | Aubergine |
| Custom | Configurable | Configurable |

The Windows looks and TempleOS also change the console's shapes: a title band behind headings, check
boxes for switches and trackbars for sliders. Hannah Montana Linux and Bebian have the title band only. Windows 98 and XP Classic have bevelled edges.
The card of Windows 7 is translucent, so the goggles' own UI shows through the console.
DJI's menus get the colors of a look, not its shapes.

DJI's menus stay as they are under **DJI**. Its colors and sizes are read off screenshots of them; nothing of
DJI's firmware is in it.

**Color DJI's menus** (on by default) is for every theme but DJI. Off, DJI's menus keep their own colors
and only the console follows the theme. With Tinkerglass in Dark mode that leaves both UIs as they are,
because the console's own colors are Tinkerglass'.

Up to 0.5.0 there was a theme for that, **Original**. Whoever has it saved gets the same screen from 0.5.1 on:
Tinkerglass, with Color DJI's menus off and Dark mode on (Original ignored Dark mode). The mod stores the two
switches once, when it first starts with such a settings file, and leaves them alone once they are stored. The
saved theme line stays, so an older version installed again still shows Original. A theme picked in that older
version afterwards comes with Color DJI's menus off when 0.5.1 is installed again: the switch was stored.

**Dark mode** (on by default) is for every theme but DJI and Custom. Off, the console uses
the theme's light variant; for a Windows look or TempleOS that is its original light appearance. DJI's
menus, when colored, keep the dark palette in both modes, because their text stays white.

The web panel previews the active palette, switches themes, Dark mode and Color DJI's menus, and exposes color
pickers for all 16 palette roles when **Custom** is chosen (stored in
`data/themes/custom.conf`). Changes apply live without restarting the goggles UI.
From the host CLI: `tg config themes palette=Ember dark=0 dji_menus=0`. Removing the mod restores stock
colors cleanly.

Each line in `custom.conf` has the form `role=#RRGGBB`. Missing roles fall back to
the Tinkerglass palette; RGB changes preserve each role's existing opacity
(including translucent dividers). Diagnostic rows and error details retain
protected readable surfaces and inks.

## Add a theme

1. Add its name to `theme.names` in [contract.json](contract.json) and to `palette.options` and
   `dark.when` and `dji_menus.when` in [mod.json](mod.json). A setting holds at most 24 choices; 16 are taken.
2. Add its 16 colors to `theme` (opaque but for `line`: DJI's menus use them too; a translucent
   console palette goes into `theme_console`) and its light variant to `theme_light`, under the name in lower
   case with `_` for other characters. Values are `0xAARRGGBB` as decimal numbers, in `roles` order.
3. For other shapes, add a `tg_style` to `theme_style` and `theme_light_style`, in
   `style_fields` order (`device/sdk/tg_palette.h` describes the fields).
4. Add the name to `THEMES` in [palette.h](palette.h), and the style to its two tables.
5. Run `./tg dev build` and the tests: they check the contrast of text on every surface.

## Rendering

The 16 core palette roles and stock color matches live in [contract.json](contract.json).
The mod publishes a `tg_palette_file`
snapshot (a `tg_style_file` when the theme has shapes) to `<run>/ui/palette` for the console and, with
Color DJI's menus on, recolors DJI's stock Embedded
Wizard primitives/bitmaps in memory on the UI thread. Tinkerglass in Dark mode with Color DJI's menus off leaves
both UIs untouched and removes `<run>/ui/palette`.
